// Pausa automática para quien ataca.
//
// Solo cuentan los ataques que vienen en la dirección (inyecciones, buscar .env, WordPress…): ninguna persona que
// use el sitio pide eso. Las claves mal escritas y los pedidos muy seguidos no pausan a nadie.
// La pausa es para esa IP con ese navegador. En la universidad y en los datos móviles muchos salen por la misma
// IP, y los demás siguen entrando.
import { waitUntil } from 'cloudflare:workers';
import type { Pause } from '../shared/metrics';
import { describeDevice } from './device';
import { DAY, HOUR, MINUTE, ipGroup, ipOf, type Env } from './http';

const TRIES = 5;
const WINDOW = 10 * MINUTE;
const FIRST = HOUR;
const AGAIN = DAY; // si vuelve a hacerlo dentro del mes
const KEEP = 31 * DAY;
const MAX_WATCHED = 500;
const MAX_SAVES = 300; // por si alguien cambia de navegador en cada pedido: no gastar escrituras

const TABLE = `CREATE TABLE IF NOT EXISTS auto_pauses (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, agent TEXT NOT NULL, place TEXT NOT NULL, until INTEGER NOT NULL, at INTEGER NOT NULL, times INTEGER NOT NULL, reason TEXT NOT NULL, UNIQUE (ip, agent))`;

const watched = new Map<string, { n: number; since: number }>();
let paused = new Map<string, number>();
let readAt = 0;
let saves = 0;

const who = (request: Request) => ({ ip: ipGroup(ipOf(request)), agent: (request.headers.get('User-Agent') ?? '').slice(0, 300) });
const keyOf = ({ ip, agent }: { ip: string; agent: string }) => `${ip}|${agent}`;

// Anota un ataque. Al quinto en diez minutos, pausa.
export function strike(request: Request, env: Env, reason: string) {
  const from = who(request);
  const key = keyOf(from);
  const now = Date.now();
  if ((paused.get(key) ?? 0) > now) return;
  let row = watched.get(key);
  if (!row || now - row.since > WINDOW) {
    if (watched.size >= MAX_WATCHED) watched.clear();
    row = { n: 0, since: now };
    watched.set(key, row);
  }
  if (++row.n < TRIES) return;
  watched.delete(key);
  if (paused.size < MAX_WATCHED) paused.set(key, now + FIRST);
  if (saves++ < MAX_SAVES) waitUntil(save(env, from, key, reason, request).catch(error => console.error('pausa', error)));
}

async function save(env: Env, { ip, agent }: ReturnType<typeof who>, key: string, reason: string, request: Request) {
  const now = Date.now();
  const cf = (request.cf ?? {}) as { country?: string; city?: string };
  const [, , row] = await env.DB.batch([
    env.DB.prepare(TABLE),
    env.DB.prepare(`DELETE FROM auto_pauses WHERE at < ?`).bind(now - KEEP),
    env.DB.prepare(
      `INSERT INTO auto_pauses (ip, agent, place, until, at, times, reason) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)
       ON CONFLICT (ip, agent) DO UPDATE SET until = ?7, at = ?5, times = times + 1, reason = ?6, place = ?3 RETURNING until`,
    ).bind(ip, agent, `${cf.country ?? 'XX'}|${(cf.city ?? '').slice(0, 60)}`, now + FIRST, now, reason, now + AGAIN),
  ]);
  paused.set(key, (row.results[0] as { until: number }).until);
}

// La lista se recuerda un minuto, igual que la de IP bloqueadas.
export async function isPaused(request: Request, env: Env) {
  const now = Date.now();
  if (now - readAt > MINUTE) {
    readAt = now;
    try {
      const { results } = await env.DB.prepare(`SELECT ip, agent, until FROM auto_pauses WHERE until > ?`)
        .bind(now)
        .all<{ ip: string; agent: string; until: number }>();
      paused = new Map(results.map(r => [keyOf(r), r.until]));
    } catch {
      // Sin base de datos, o si todavía nadie ha atacado y no hay tabla, vale lo que se tenga en memoria.
    }
  }
  return paused.size > 0 && (paused.get(keyOf(who(request))) ?? 0) > now;
}

export async function listPauses(env: Env): Promise<Pause[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, ip, agent, place, until, at, times, reason FROM auto_pauses WHERE until > ? ORDER BY at DESC LIMIT 50`,
    )
      .bind(Date.now())
      .all<Omit<Pause, 'device'> & { agent: string }>();
    return results.map(({ agent, ...r }) => ({ ...r, device: describeDevice(agent) }));
  } catch (error) {
    if (String(error).includes('no such table')) return [];
    throw error;
  }
}

export async function endPause(env: Env, id: number) {
  const row = await env.DB.prepare(`UPDATE auto_pauses SET until = 0 WHERE id = ? RETURNING ip`).bind(id).first<{ ip: string }>();
  readAt = 0;
  return row?.ip ?? null;
}
