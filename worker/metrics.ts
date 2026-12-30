// Métricas del sitio y bloqueo de IP.
//
// Cada pedido y cada visita se suman en memoria y se escriben juntos unos segundos después de responder, así
// nadie espera por esto y la base recibe pocas escrituras. Si algo falla aquí, el sitio sigue igual.
//
// Tablas:
//   metric_time    totales por minuto
//   metric_count   conteos por nombre (sección, botón, país, IP…) cada 10 minutos
//   metric_visits  una fila por visita, con lo que hizo
//   metric_ips     de dónde viene cada IP
//   metric_attacks intentos de ataque, uno por fila
//   metric_use     lo que gasta cada día: filas escritas, filas leídas, envíos de visitas y pedidos en total
//   blocked_ips    IP bloqueadas desde el panel
// A los dos días los minutos se juntan por hora, y a los 31 días todo se borra.
import { waitUntil } from 'cloudflare:workers';
import {
  METRICS_DAYS,
  RANGES,
  type Attack,
  type BlockedIp,
  type Count,
  type CountKind,
  type IpInfo,
  type MetricsAnswer,
  type PageLoad,
  type RangeId,
  type Totals,
  type VisitDetail,
  type VisitEvent,
  type VisitRow,
} from '../shared/metrics';
import { describeDevice, readAgent } from './device';
import { endPause, listPauses } from './mitigation';
import { DAY, HOUR, MINUTE, fail, ipGroup, ipOf, json, readJson, sameOrigin, type Env } from './http';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS metric_time (at INTEGER PRIMARY KEY, visits INTEGER NOT NULL, loads INTEGER NOT NULL, load_ms INTEGER NOT NULL, views INTEGER NOT NULL, clicks INTEGER NOT NULL, click_ms INTEGER NOT NULL, requests INTEGER NOT NULL, request_ms INTEGER NOT NULL, errors INTEGER NOT NULL, cut INTEGER NOT NULL, attacks INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS metric_count (at INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, ms INTEGER NOT NULL, top INTEGER NOT NULL, PRIMARY KEY (at, kind, name)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS metric_visits (id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, last_at INTEGER NOT NULL, ip TEXT NOT NULL, country TEXT NOT NULL, city TEXT NOT NULL, isp TEXT NOT NULL, agent TEXT NOT NULL, screen TEXT NOT NULL, source TEXT NOT NULL, load_ms INTEGER NOT NULL, views INTEGER NOT NULL, clicks INTEGER NOT NULL, trail TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS idx_metric_visits_time ON metric_visits(started_at)`,
  `CREATE TABLE IF NOT EXISTS metric_ips (ip TEXT PRIMARY KEY, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, country TEXT NOT NULL, city TEXT NOT NULL, isp TEXT NOT NULL, agent TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS metric_attacks (at INTEGER NOT NULL, ip TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (at, ip, kind)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS metric_use (day TEXT PRIMARY KEY, written INTEGER NOT NULL, looked INTEGER NOT NULL, sent INTEGER NOT NULL, asked INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS blocked_ips (ip TEXT PRIMARY KEY, until INTEGER, created_at INTEGER NOT NULL, created_by TEXT NOT NULL, reason TEXT NOT NULL) WITHOUT ROWID`,
];

const SLOT = 10 * MINUTE;
const FLUSH_AFTER = 12_000;
// El plan gratuito da al día 100.000 pedidos, 100.000 filas escritas y 5 millones de filas leídas.
// Las métricas solo pueden usar una parte. Al llegar a un tope dejan de registrar hasta el día siguiente
// (las 8:00 p. m. de Venezuela) y todo lo demás sigue igual.
const DAILY_ROWS = 30_000;
const DAILY_REPORTS = 15_000;
const DAILY_REQUESTS = 60_000; // si el sitio ya gastó esto, lo que queda es para el sitio
const DAILY_READS = 1_500_000; // de aquí en adelante el panel se refresca cada media hora
// Nombres distintos que se guardan juntos. Lo que pase de ahí va a "Otros".
const MAX_NAMES = 400;
const MAX_IPS = 300;
const MAX_VISITS = 300;
const TRAIL_MAX = 14_000;
const MAX_ATTACKS = 20; // con detalle en cada escritura; los demás solo se suman

let schemaReady = false;
async function ensureSchema(env: Env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  schemaReady = true;
}

// Al leer solo se crean las tablas si faltan.
async function withSchema<T>(env: Env, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (schemaReady || !String(error).includes('no such table')) throw error;
    await ensureSchema(env);
    return read();
  }
}

// Lo pendiente por escribir

const TOTAL_KEYS = [
  'visits',
  'loads',
  'loadMs',
  'views',
  'clicks',
  'clickMs',
  'requests',
  'requestMs',
  'errors',
  'cut',
  'attacks',
] as const;
const noTotals = (): Totals => ({
  visits: 0,
  loads: 0,
  loadMs: 0,
  views: 0,
  clicks: 0,
  clickMs: 0,
  requests: 0,
  requestMs: 0,
  errors: 0,
  cut: 0,
  attacks: 0,
});

interface PendingVisit {
  id: string;
  at: number;
  last: number;
  ip: string;
  country: string;
  city: string;
  isp: string;
  agent: string;
  screen: string;
  from: string;
  load: number;
  views: number;
  clicks: number;
  trail: VisitEvent[];
}

const nothing = () => ({
  time: new Map<number, Totals>(),
  counts: new Map<string, { at: number; kind: CountKind; name: string; n: number; ms: number; max: number }>(),
  ips: new Map<string, { ip: string; at: number; country: string; city: string; isp: string; agent: string }>(),
  visits: new Map<string, PendingVisit>(),
  attacks: [] as Attack[],
});

let pending = nothing();
let sent = 0;
let asked = 0;
let flushing = false;
let fullDay = ''; // día en que se llegó al tope

const today = () => new Date().toISOString().slice(0, 10);

function add(changes: Partial<Totals>) {
  const at = Date.now() - (Date.now() % MINUTE);
  const row = pending.time.get(at) ?? noTotals();
  for (const [key, n] of Object.entries(changes)) row[key as keyof Totals] += n;
  pending.time.set(at, row);
}

function count(kind: CountKind, name: string, n = 1, ms = 0, slot = SLOT) {
  const at = Date.now() - (Date.now() % slot);
  let label = name;
  let key = `${at}|${kind}|${label}`;
  if (!pending.counts.has(key) && pending.counts.size >= MAX_NAMES) {
    label = 'Otros';
    key = `${at}|${kind}|${label}`;
  }
  const row = pending.counts.get(key) ?? { at, kind, name: label, n: 0, ms: 0, max: 0 };
  row.n += n;
  row.ms += ms;
  row.max = Math.max(row.max, ms);
  pending.counts.set(key, row);
}

const short = (text: unknown, max: number) =>
  typeof text === 'string'
    ? text
        .replace(/[\u0000-\u001f\u007f|]+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

export function whereFrom(request: Request) {
  const cf = (request.cf ?? {}) as { country?: string; city?: string; asOrganization?: string; latitude?: string; longitude?: string };
  return {
    ip: ipGroup(ipOf(request)),
    country: short(cf.country, 2) || 'XX',
    city: short(cf.city, 60),
    isp: short(cf.asOrganization, 60),
    lat: Number(cf.latitude) || 0,
    lon: Number(cf.longitude) || 0,
    agent: (request.headers.get('User-Agent') ?? '').slice(0, 300),
  };
}

// Direcciones agrupadas: una foto o un comentario distinto no cuenta como otra dirección.
function routeOf(pathname: string) {
  if (pathname.startsWith('/api/admin/')) return 'Panel de administración';
  if (pathname === '/admin') return 'Entrada al panel';
  if (pathname === '/api/content') return 'Contenido del sitio';
  if (/^\/api\/(news\/)?media\//.test(pathname)) return 'Fotos';
  if (pathname.startsWith('/api/archivos/')) return 'Listas de notas';
  if (pathname === '/api/news' || pathname.startsWith('/api/news/')) return 'Novedades';
  if (pathname === '/api/comments' || pathname.startsWith('/api/comments/')) return 'Comentarios';
  return 'Dirección que no existe';
}

// Anota un pedido al servidor. `cut` dice por qué lo frenó el cortafuegos.
export function recordRequest(request: Request, env: Env, status: number, ms: number, cut?: string) {
  try {
    if (fullDay === today()) return;
    const { pathname } = new URL(request.url);
    asked++;
    // Aparte y una sola fila por día, para no confundirlo con lo que gastan las visitas.
    if (pathname.startsWith('/api/admin/') && status < 400) count('panel', 'panel', 1, 0, DAY);
    // Los envíos de métricas y el propio panel de métricas no se cuentan: subirían solos.
    if (pathname === '/api/metrics' && !cut) return;
    if (pathname.startsWith('/api/admin/metrics')) return;
    const agent = request.headers.get('User-Agent') ?? '';
    if (agent.startsWith('PortalEstudiantilRespaldo')) return; // la copia que se hace al publicar

    const from = whereFrom(request);
    add({ requests: 1, requestMs: ms, errors: status >= 500 ? 1 : 0, cut: cut ? 1 : 0 });
    const route = pathname === '/api/metrics' ? 'Registro de visitas' : routeOf(pathname);
    count('ruta', route, 1, ms);
    count('estado', String(status));
    count('ip', from.ip, 1, ms);
    if (cut) {
      count('corte', cut);
      count('cortada', from.ip);
    }
    if (route === 'Dirección que no existe') count('perdida', short(pathname, 60));
    seenIp(from);
    schedule(env);
  } catch (error) {
    console.error('métricas', error);
  }
}

// Anota un intento de ataque. `stop` dice qué lo frenó cuando no fue el cortafuegos (ese ya lo anota con el pedido).
// Nunca se guarda lo que escribieron como usuario o contraseña.
export function recordAttack(request: Request, env: Env, kind: string, stop?: string) {
  try {
    if (fullDay === today()) return;
    const from = whereFrom(request);
    add({ attacks: 1 });
    count('ataque', kind);
    count('atacante', from.ip);
    if (stop) {
      add({ cut: 1 });
      count('corte', stop);
      count('cortada', from.ip);
    }
    if (pending.attacks.length < MAX_ATTACKS)
      pending.attacks.push({ at: Date.now(), ip: from.ip, kind, target: short(new URL(request.url).pathname, 80) });
    seenIp(from);
    schedule(env);
  } catch (error) {
    console.error('métricas', error);
  }
}

function seenIp({ ip, country, city, isp, agent }: ReturnType<typeof whereFrom>) {
  if (pending.ips.size < MAX_IPS || pending.ips.has(ip)) pending.ips.set(ip, { ip, at: Date.now(), country, city, isp, agent });
}

function schedule(env: Env) {
  if (flushing) return;
  flushing = true;
  waitUntil(
    new Promise<void>(done => setTimeout(done, FLUSH_AFTER))
      .then(() => flush(env))
      .catch(error => console.error('métricas', error))
      .finally(() => {
        flushing = false;
      }),
  );
}

const ADD_TIME = `visits = visits + excluded.visits, loads = loads + excluded.loads, load_ms = load_ms + excluded.load_ms, views = views + excluded.views, clicks = clicks + excluded.clicks, click_ms = click_ms + excluded.click_ms, requests = requests + excluded.requests, request_ms = request_ms + excluded.request_ms, errors = errors + excluded.errors, cut = cut + excluded.cut, attacks = attacks + excluded.attacks`;
const ADD_COUNT = `n = n + excluded.n, ms = ms + excluded.ms, top = MAX(top, excluded.top)`;
const values = (n: number) => Array.from({ length: n }, (_, i) => `value ->> ${i}`).join(', ');

interface Spent {
  written: number;
  looked: number;
  sent: number;
  asked: number;
}

const isFull = (spent: Spent | null | undefined) =>
  Boolean(spent && (spent.written > DAILY_ROWS || spent.sent > DAILY_REPORTS || spent.asked > DAILY_REQUESTS));

async function flush(env: Env) {
  const batch = pending;
  const use = { sent, asked };
  pending = nothing();
  sent = asked = 0;
  if (batch.time.size === 0 && batch.counts.size === 0 && batch.visits.size === 0) return;
  await ensureSchema(env);

  const time = [...batch.time].map(([at, t]) => [at, ...TOTAL_KEYS.map(k => Math.round(t[k]))]);
  const counts = [...batch.counts.values()].map(c => [c.at, c.kind, c.name, c.n, Math.round(c.ms), Math.round(c.max)]);
  const ips = [...batch.ips.values()].map(i => [i.ip, i.at, i.at, i.country, i.city, i.isp, i.agent]);
  const visits = [...batch.visits.values()].map(v => [
    v.id,
    v.at,
    v.last,
    v.ip,
    v.country,
    v.city,
    v.isp,
    v.agent,
    v.screen,
    v.from,
    Math.round(v.load),
    v.views,
    v.clicks,
    JSON.stringify(v.trail).slice(1, -1),
  ]);

  // Cada tabla se escribe con una sola consulta, sin importar cuántas filas sean.
  const insert = (table: string, columns: number, rows: unknown[], conflict: string) =>
    env.DB.prepare(`INSERT INTO ${table} SELECT ${values(columns)} FROM json_each(?) WHERE true ON CONFLICT ${conflict}`).bind(
      JSON.stringify(rows),
    );
  const work = [
    time.length && insert('metric_time', 12, time, `(at) DO UPDATE SET ${ADD_TIME}`),
    counts.length && insert('metric_count', 6, counts, `(at, kind, name) DO UPDATE SET ${ADD_COUNT}`),
    ips.length &&
      insert(
        'metric_ips',
        7,
        ips,
        `(ip) DO UPDATE SET last_at = excluded.last_at, country = excluded.country, city = excluded.city, isp = excluded.isp, agent = excluded.agent`,
      ),
    visits.length &&
      insert(
        'metric_visits',
        14,
        visits,
        `(id) DO UPDATE SET last_at = excluded.last_at, ip = excluded.ip, load_ms = MAX(load_ms, excluded.load_ms), views = views + excluded.views, clicks = clicks + excluded.clicks, trail = CASE WHEN excluded.trail = '' OR length(trail) > ${TRAIL_MAX} THEN trail WHEN trail = '' THEN excluded.trail ELSE trail || ',' || excluded.trail END`,
      ),
    batch.attacks.length &&
      insert(
        'metric_attacks',
        4,
        batch.attacks.map(a => [a.at, a.ip, a.kind, a.target]),
        `(at, ip, kind) DO NOTHING`,
      ),
  ].filter(s => typeof s === 'object');
  const results = await env.DB.batch(work);

  const written = results.reduce((sum, r) => sum + (r.meta.rows_written ?? 0), 1);
  const day = today();
  const spent = await env.DB.prepare(
    `INSERT INTO metric_use VALUES (?, ?, 0, ?, ?) ON CONFLICT (day) DO UPDATE SET written = written + excluded.written, sent = sent + excluded.sent, asked = asked + excluded.asked RETURNING *`,
  )
    .bind(day, written, use.sent, use.asked)
    .first<Spent>();
  if (isFull(spent)) fullDay = day;
  // El primero que escribe en el día hace la limpieza.
  if (spent?.written === written) await tidy(env);
}

// Junta por hora lo que tiene más de dos días y borra lo que pasó del mes.
async function tidy(env: Env) {
  const now = Date.now();
  const cut = now - (now % HOUR) - 2 * DAY;
  const floor = cut - 4 * DAY; // lo anterior ya quedó por hora
  const old = now - METRICS_DAYS * DAY;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO metric_time SELECT at - at % ${HOUR}, SUM(visits), SUM(loads), SUM(load_ms), SUM(views), SUM(clicks), SUM(click_ms), SUM(requests), SUM(request_ms), SUM(errors), SUM(cut), SUM(attacks) FROM metric_time WHERE at >= ?1 AND at < ?2 AND at % ${HOUR} != 0 GROUP BY 1 ON CONFLICT (at) DO UPDATE SET ${ADD_TIME}`,
    ).bind(floor, cut),
    env.DB.prepare(`DELETE FROM metric_time WHERE at >= ?1 AND at < ?2 AND at % ${HOUR} != 0`).bind(floor, cut),
    env.DB.prepare(
      `INSERT INTO metric_count SELECT at - at % ${HOUR}, kind, name, SUM(n), SUM(ms), MAX(top) FROM metric_count WHERE at >= ?1 AND at < ?2 AND at % ${HOUR} != 0 GROUP BY 1, 2, 3 ON CONFLICT (at, kind, name) DO UPDATE SET ${ADD_COUNT}`,
    ).bind(floor, cut),
    env.DB.prepare(`DELETE FROM metric_count WHERE at >= ?1 AND at < ?2 AND at % ${HOUR} != 0`).bind(floor, cut),
    env.DB.prepare(`DELETE FROM metric_time WHERE at < ?`).bind(old),
    env.DB.prepare(`DELETE FROM metric_count WHERE at < ?`).bind(old),
    env.DB.prepare(`DELETE FROM metric_attacks WHERE at < ?`).bind(old),
    env.DB.prepare(`DELETE FROM metric_visits WHERE started_at < ?`).bind(old),
    env.DB.prepare(`DELETE FROM metric_ips WHERE last_at < ?`).bind(old),
    env.DB.prepare(`DELETE FROM metric_use WHERE day < ?`).bind(new Date(old).toISOString().slice(0, 10)),
    env.DB.prepare(`DELETE FROM blocked_ips WHERE until IS NOT NULL AND until < ?`).bind(now),
  ]);
}

// Lo que manda el navegador: POST /api/metrics

const ms = (value: unknown, max = 120_000) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

function readLoad(value: unknown): PageLoad | null {
  if (!value || typeof value !== 'object') return null;
  const load = value as Record<string, unknown>;
  return { server: ms(load.server), seen: ms(load.seen), full: ms(load.full), kb: ms(load.kb, 200_000) };
}

const speedOf = (n: number) => (n < 1000 ? 'Menos de 1 s' : n < 2500 ? '1 a 2,5 s' : n < 4000 ? '2,5 a 4 s' : 'Más de 4 s');

export async function handleReport(request: Request, env: Env) {
  if (request.method !== 'POST') return fail('Método no permitido.', 405);
  if (!sameOrigin(request)) return fail('Origen no permitido.', 403);
  const data = await readJson(request, 16_000);
  const id = short(data?.id, 40);
  if (!data || !/^[0-9a-f-]{36}$/.test(id) || !Array.isArray(data.events)) return fail('Datos no válidos.');
  // El navegador que recibe `pause` no vuelve a mandar nada hasta el día siguiente.
  if (fullDay === today()) return json({ ok: true, pause: true });
  sent++;

  const now = Date.now();
  const from = whereFrom(request);
  const device = readAgent(from.agent);
  const load = readLoad(data.load);
  const screen = short(data.screen, 12);
  const source = short(data.from, 60);
  const visit: PendingVisit = pending.visits.get(id) ?? {
    ...from,
    id,
    at: now - Math.min(ms(data.age, 86_400) * 1000, DAY),
    last: now,
    screen,
    from: source,
    load: 0,
    views: 0,
    clicks: 0,
    trail: [],
  };
  visit.last = now;
  visit.ip = from.ip;

  if (data.first === true) {
    add({ visits: 1 });
    count('pais', from.country);
    count('ciudad', [from.country, from.city, from.lat.toFixed(2), from.lon.toFixed(2)].join('|'));
    count('equipo', device.kind);
    count('sistema', device.os);
    count('navegador', device.browser);
    count('red', from.isp || 'Sin datos');
    count('origen', source || 'Directo');
    if (/^\d{2,5}x\d{2,5}$/.test(screen)) count('pantalla', screen.replace('x', ' × '));
  }
  if (load) {
    const total = load.seen || load.full;
    if (total) {
      add({ loads: 1, loadMs: total });
      count('rapidez', speedOf(total), 1, total);
      visit.load = Math.max(visit.load, total);
    }
    if (load.server) count('carga', 'Respuesta del servidor', 1, load.server);
    if (load.seen) count('carga', 'Contenido a la vista', 1, load.seen);
    if (load.full) count('carga', 'Página completa', 1, load.full);
    if (load.kb) count('carga', 'KB descargados', 1, load.kb);
  }
  for (const raw of data.events.slice(0, 80) as unknown[]) {
    if (!Array.isArray(raw)) continue;
    const kind = raw[1] as VisitEvent[1];
    const name = short(raw[2], 70);
    const took = ms(raw[3], kind === 'd' ? 6 * HOUR : 120_000);
    const section = short(raw[4], 60);
    if (!name) continue;
    if (kind === 's') {
      visit.views++;
      add({ views: 1 });
      count('seccion', name);
    } else if (kind === 'd') count('tiempo', name, 1, took);
    else if (kind === 'b') {
      visit.clicks++;
      add({ clicks: 1, clickMs: took });
      count('boton', `${section}|${name}`, 1, took);
    } else if (kind === 'u') count('uso', name);
    else if (kind === 'x') {
      add({ errors: 1 });
      count('error', name);
    } else continue;
    visit.trail.push([ms(raw[0], 86_400), kind, name, took, section]);
  }
  if (pending.visits.size < MAX_VISITS || pending.visits.has(id)) pending.visits.set(id, visit);
  seenIp(from);
  schedule(env);
  return json({ ok: true });
}

// Bloqueo de IP

// La lista se recuerda un minuto: un bloqueo tarda como mucho eso en aplicarse en todas partes.
let blockList: { at: number; until: Map<string, number | null> } | null = null;

export async function isBlocked(request: Request, env: Env) {
  if (!blockList || Date.now() - blockList.at > MINUTE) {
    try {
      const { results } = await env.DB.prepare(`SELECT ip, until FROM blocked_ips`).all<{ ip: string; until: number | null }>();
      blockList = { at: Date.now(), until: new Map(results.map(r => [r.ip, r.until])) };
    } catch {
      // Sin base de datos (o antes de crear la tabla) se usa la última lista conocida.
      blockList = { at: Date.now(), until: blockList?.until ?? new Map() };
    }
  }
  if (blockList.until.size === 0) return false;
  const until = blockList.until.get(ipGroup(ipOf(request)));
  return until === null || (until !== undefined && until > Date.now());
}

const blockedIps = async (env: Env): Promise<BlockedIp[]> => {
  const { results } = await env.DB.prepare(
    `SELECT ip, until, created_at, created_by, reason FROM blocked_ips WHERE until IS NULL OR until > ? ORDER BY created_at DESC`,
  )
    .bind(Date.now())
    .all<{ ip: string; until: number | null; created_at: number; created_by: string; reason: string }>();
  return results.map(r => ({ ip: r.ip, until: r.until, at: r.created_at, by: r.created_by, reason: r.reason }));
};

const BLOCK_DAYS = [0, 1, 7, 30]; // 0 es para siempre

// Panel: /api/admin/metrics

export interface PanelTools {
  who: string;
  log: (action: string, detail: string) => Promise<unknown>;
  adminsOnline: () => Promise<number>;
  usedByAdmin: (ip: string) => Promise<boolean>; // hay un administrador conectado desde esa IP
}

export async function adminMetrics(
  request: Request,
  url: URL,
  env: Env,
  id: string | undefined,
  sub: string | undefined,
  tools: PanelTools,
) {
  if (request.method === 'GET') {
    const range = RANGES.find(r => r.id === url.searchParams.get('rango'))?.id ?? '24h';
    if (!id) {
      const [data, adminsOnline, paused] = await Promise.all([
        withSchema(env, () => overview(env, range)),
        tools.adminsOnline(),
        listPauses(env),
      ]);
      return json({ ...data, adminsOnline, paused, you: ipGroup(ipOf(request)) } satisfies MetricsAnswer);
    }
    if (id === 'visits' && !sub) return json(await withSchema(env, () => listVisits(url, env, range)));
    if (id === 'visits' && sub && /^[0-9a-f-]{36}$/.test(sub)) {
      const row = await env.DB.prepare(`SELECT trail FROM metric_visits WHERE id = ?`).bind(sub).first<{ trail: string }>();
      if (!row) return fail('No encontrada.', 404);
      return json({ events: JSON.parse(`[${row.trail}]`) } satisfies VisitDetail);
    }
    return fail('No encontrado.', 404);
  }

  if (request.method === 'POST' && id === 'unpause' && !sub) {
    const ip = await endPause(env, Number((await readJson(request))?.id) || 0);
    if (!ip) return fail('Esa pausa ya no existe.', 404);
    await tools.log('Quitó una pausa automática', ip);
    return json({ paused: await listPauses(env) });
  }

  if (request.method === 'POST' && (id === 'block' || id === 'unblock') && !sub) {
    const data = await readJson(request);
    const ip = ipGroup(short(data?.ip, 45).toLowerCase());
    if (!/^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:]{3,45})$/.test(ip)) return fail('Esa IP no es válida.');
    await ensureSchema(env);
    if (id === 'unblock') {
      await env.DB.prepare(`DELETE FROM blocked_ips WHERE ip = ?`).bind(ip).run();
      await tools.log('Desbloqueó una IP', ip);
    } else {
      const days = Number(data?.days);
      if (!BLOCK_DAYS.includes(days)) return fail('Elige por cuánto tiempo.');
      if (ip === ipGroup(ipOf(request))) return fail('Esa es tu propia IP. Si la bloqueas, te quedas sin el sitio.');
      if (await tools.usedByAdmin(ip)) return fail('Hay un administrador conectado desde esa IP.');
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO blocked_ips VALUES (?, ?, ?, ?, ?) ON CONFLICT (ip) DO UPDATE SET until = excluded.until, created_at = excluded.created_at, created_by = excluded.created_by, reason = excluded.reason`,
      )
        .bind(ip, days ? now + days * DAY : null, now, tools.who, short(data?.reason, 120))
        .run();
      await tools.log('Bloqueó una IP', `${ip}, ${days ? `${days} ${days === 1 ? 'día' : 'días'}` : 'para siempre'}`);
    }
    blockList = null;
    answers.clear();
    return json({ blocked: await blockedIps(env) });
  }
  return fail('No encontrado.', 404);
}

// La misma respuesta sirve unos segundos: dos administradores mirando a la vez no leen la base dos veces.
type Answer = Omit<MetricsAnswer, 'you' | 'adminsOnline' | 'paused'>;
const answers = new Map<RangeId, { at: number; data: Answer }>();

interface TimeRow {
  at: number;
  visits: number;
  loads: number;
  load_ms: number;
  views: number;
  clicks: number;
  click_ms: number;
  requests: number;
  request_ms: number;
  errors: number;
  cut: number;
  attacks: number;
}

const toTotals = (r: TimeRow | undefined): Totals => ({
  visits: r?.visits ?? 0,
  loads: r?.loads ?? 0,
  loadMs: r?.load_ms ?? 0,
  views: r?.views ?? 0,
  clicks: r?.clicks ?? 0,
  clickMs: r?.click_ms ?? 0,
  requests: r?.requests ?? 0,
  requestMs: r?.request_ms ?? 0,
  errors: r?.errors ?? 0,
  cut: r?.cut ?? 0,
  attacks: r?.attacks ?? 0,
});

const SUMS = `SUM(visits) AS visits, SUM(loads) AS loads, SUM(load_ms) AS load_ms, SUM(views) AS views, SUM(clicks) AS clicks, SUM(click_ms) AS click_ms, SUM(requests) AS requests, SUM(request_ms) AS request_ms, SUM(errors) AS errors, SUM(cut) AS cut, SUM(attacks) AS attacks`;
const CARACAS = 4 * HOUR; // los puntos de varias horas empiezan a la medianoche de Venezuela

async function overview(env: Env, id: RangeId): Promise<Answer> {
  const { span, step, every } = RANGES.find(r => r.id === id)!;
  const now = Date.now();
  const saved = answers.get(id);
  if (saved && now - saved.at < (saved.data.slow ? 30 * MINUTE : every * 0.6)) return saved.data;

  const slot = (at: number) => Math.floor((at - CARACAS) / step) * step + CARACAS;
  const since = slot(now - span) + step;
  const canCompare = span <= 15 * DAY;
  const [series, before, counts, online, first, use, attacks, day] = await env.DB.batch([
    env.DB.prepare(
      `SELECT ((at - ${CARACAS}) / ${step}) * ${step} + ${CARACAS} AS at, ${SUMS} FROM metric_time WHERE at >= ? GROUP BY 1 ORDER BY 1`,
    ).bind(since),
    env.DB.prepare(`SELECT 0 AS at, ${SUMS} FROM metric_time WHERE at >= ? AND at < ?`).bind(canCompare ? since - span : now, since),
    env.DB.prepare(
      `SELECT * FROM (
         SELECT kind, name, SUM(n) AS n, SUM(ms) AS ms, MAX(top) AS top, COUNT(*) OVER (PARTITION BY kind) AS names,
                ROW_NUMBER() OVER (PARTITION BY kind ORDER BY SUM(n) DESC, name) AS place
         FROM metric_count WHERE at >= ? GROUP BY kind, name
       ) WHERE place <= CASE kind WHEN 'ciudad' THEN 150 WHEN 'boton' THEN 200 WHEN 'pais' THEN 100 ELSE 50 END ORDER BY kind, place`,
    ).bind(since - (since % SLOT)),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM metric_visits WHERE started_at > ? AND last_at > ?`).bind(now - 8 * HOUR, now - 4 * MINUTE),
    env.DB.prepare(`SELECT MIN(at) AS at FROM metric_time`),
    env.DB.prepare(`SELECT * FROM metric_use WHERE day = ?`).bind(today()),
    env.DB.prepare(`SELECT at, ip, kind, target FROM metric_attacks WHERE at >= ? ORDER BY at DESC LIMIT 60`).bind(since),
    env.DB.prepare(
      `SELECT SUM(visits) AS visits, SUM(cut) AS cut, (SELECT n FROM metric_count WHERE at = ?1 AND kind = 'panel' AND name = 'panel') AS panel FROM metric_time WHERE at >= ?1`,
    ).bind(now - (now % DAY)),
  ]);

  const rows = new Map((series.results as TimeRow[]).map(r => [r.at, toTotals(r)]));
  const points: MetricsAnswer['series'] = [];
  for (let at = since; at <= now; at += step) points.push({ at, ...(rows.get(at) ?? noTotals()) });
  const totals = noTotals();
  for (const p of points) for (const k of TOTAL_KEYS) totals[k] += p[k];

  const grouped: MetricsAnswer['counts'] = {};
  for (const r of counts.results as { kind: CountKind; name: string; n: number; ms: number; top: number; names: number }[]) {
    const group = (grouped[r.kind] ??= { distinct: r.names, top: [] });
    group.top.push({ name: r.name, n: r.n, ms: r.ms, max: r.top } satisfies Count);
  }

  const wanted = [
    ...new Set([...(grouped.ip?.top ?? []), ...(grouped.cortada?.top ?? []), ...(grouped.atacante?.top ?? [])].map(c => c.name)),
  ];
  const known = wanted.length
    ? (
        await env.DB.prepare(`SELECT * FROM metric_ips WHERE ip IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(wanted)).all<{
          ip: string;
          first_at: number;
          last_at: number;
          country: string;
          city: string;
          isp: string;
          agent: string;
        }>()
      ).results
    : [];
  const ips: Record<string, IpInfo> = {};
  for (const r of known) {
    const { kind } = readAgent(r.agent);
    ips[r.ip] = {
      ip: r.ip,
      firstAt: r.first_at,
      lastAt: r.last_at,
      country: r.country,
      city: r.city,
      isp: r.isp,
      device: kind === 'Robot' ? `Robot: ${short(r.agent, 80)}` : `${kind}, ${describeDevice(r.agent)}`,
    };
  }

  const spent = use.results[0] as Spent | undefined;
  const ofDay = day.results[0] as { visits: number | null; cut: number | null; panel: number | null } | undefined;
  const looked = [series, before, counts, online, first, attacks, day].reduce((sum, r) => sum + (r.meta.rows_read ?? 0), known.length);
  waitUntil(
    env.DB.prepare(`INSERT INTO metric_use VALUES (?, 0, ?, 0, 0) ON CONFLICT (day) DO UPDATE SET looked = looked + excluded.looked`)
      .bind(today(), looked)
      .run()
      .catch(error => console.error('métricas', error)),
  );

  const startedAt = (first.results[0] as { at: number | null } | undefined)?.at ?? null;
  const data: Answer = {
    now,
    range: id,
    since,
    startedAt,
    totals,
    // Solo se compara si el periodo anterior está completo.
    before: canCompare && startedAt !== null && startedAt <= since - span ? toTotals(before.results[0] as TimeRow) : null,
    series: points,
    counts: grouped,
    ips,
    online: (online.results[0] as { n: number }).n,
    blocked: await blockedIps(env),
    attacks: attacks.results as unknown as Attack[],
    today: {
      requests: spent?.asked ?? 0,
      panel: ofDay?.panel ?? 0,
      cut: ofDay?.cut ?? 0,
      reports: spent?.sent ?? 0,
      written: spent?.written ?? 0,
      visits: ofDay?.visits ?? 0,
    },
    full: isFull(spent),
    slow: (spent?.looked ?? 0) + looked > DAILY_READS,
  };
  answers.set(id, { at: now, data });
  return data;
}

const PAGE = 25;

async function listVisits(url: URL, env: Env, range: RangeId): Promise<{ visits: VisitRow[]; next: number | null }> {
  const since = Date.now() - RANGES.find(r => r.id === range)!.span;
  const before = Number(url.searchParams.get('antes')) || Date.now() + MINUTE;
  const ip = short(url.searchParams.get('ip'), 45);
  const { results } = await env.DB.prepare(
    `SELECT id, started_at, last_at, ip, country, city, isp, agent, screen, source, load_ms, views, clicks FROM metric_visits
     WHERE started_at >= ?1 AND started_at < ?2 ${ip ? 'AND ip = ?4' : ''} ORDER BY started_at DESC LIMIT ?3`,
  )
    .bind(...[since, before, PAGE + 1, ...(ip ? [ip] : [])])
    .all<{
      id: string;
      started_at: number;
      last_at: number;
      ip: string;
      country: string;
      city: string;
      isp: string;
      agent: string;
      screen: string;
      source: string;
      load_ms: number;
      views: number;
      clicks: number;
    }>();
  const visits = results.slice(0, PAGE).map(r => ({
    id: r.id,
    at: r.started_at,
    lastAt: r.last_at,
    ip: r.ip,
    country: r.country,
    city: r.city,
    isp: r.isp,
    device: `${readAgent(r.agent).kind}, ${describeDevice(r.agent)}`,
    screen: r.screen,
    from: r.source,
    loadMs: r.load_ms,
    views: r.views,
    clicks: r.clicks,
  }));
  return { visits, next: results.length > PAGE ? visits.at(-1)!.at : null };
}
