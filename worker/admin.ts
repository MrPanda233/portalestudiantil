// Panel de administración: /api/admin/*.
//
// Seguridad:
// - Contraseñas con PBKDF2-SHA256 (100.000 vueltas) y sal propia. Nunca se guardan en claro.
// - Sesión en cookie HttpOnly, Secure y SameSite=Strict, limitada a /api/admin. En la base solo
//   queda el resumen SHA-256 del token: aunque alguien leyera la base, no podría entrar.
// - La sesión dura 8 horas y se cierra sola tras 30 minutos sin uso. Hasta 6 a la vez por cuenta.
// - 5 intentos fallidos por IP cada 15 minutos, y un tope global por hora contra ataques repartidos.
// - Todo cambio exige el mismo origen y JSON (sin formularios de otros sitios).
// - El primer administrador se crea con ADMIN_SETUP_CODE, un secreto guardado en Cloudflare.
// - Puerta: sin la cookie que deja el enlace /admin?llave=ADMIN_DOOR_KEY, toda la API del panel responde
//   "no encontrado". Un extraño que escribe /admin no ve ni siquiera la pantalla de entrada.
import {
  PASSWORD_MIN,
  USERNAME_RE,
  type AdminAccount,
  type AdminComment,
  type AdminCommentsPage,
  type AdminMe,
  type AdminStats,
  type AdminUser,
  type CommentFilter,
  type HistoryEntry,
  type LogEntry,
  type OtherSession,
  type SessionInfo,
} from '../shared/admin';
import { waitUntil } from 'cloudflare:workers';
import { DEFAULT_CONTENT } from '../shared/default-content';
import { ContentError, validateContent, withResults, type SiteContent } from '../shared/content';
import { createChallenge, readToken, sameText, sign } from './captcha';
import { loadContent, saveContent } from './content';
import { describeDevice } from './device';
import { addPart, serveFile, startFile } from './files';
import { uploadMedia } from './media';
import { adminMetrics, recordAttack, whereFrom } from './metrics';
import { adminNews } from './news';
import {
  DAY,
  HOUR,
  MINUTE,
  countSince,
  fail,
  ipGroup,
  ipHashOf,
  ipOf,
  isHttps,
  json,
  readJson,
  readSettings,
  sameOrigin,
  sitePage,
  writeSettings,
  type Env,
} from './http';

const ITERATIONS = 100_000; // el máximo que permite Cloudflare Workers
// Sesión: vence a las 8 h aunque se use, y a los 30 min sin uso.
const SESSION_TTL = 8 * HOUR;
const SESSION_IDLE = 30 * MINUTE;
// Varias sesiones a la vez por cuenta (computadora, teléfono...). Pasado el tope se cierra la más vieja.
const SESSION_MAX = 6;
const COOKIE = 'adm';
const DOOR_COOKIE = 'puerta';
const DOOR_DAYS = 400;
const MAX_CONTENT_BYTES = 400_000;
const LOGIN_LIMIT = { perIp: 5, window: 15 * MINUTE, global: 50, globalWindow: HOUR };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS admins (username TEXT PRIMARY KEY, name TEXT NOT NULL, pass_hash TEXT NOT NULL, created_at INTEGER NOT NULL, password_changed_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, ip_hash TEXT NOT NULL, agent TEXT NOT NULL)`,
  // Desde dónde está abierta cada sesión.
  `CREATE TABLE IF NOT EXISTS admin_places (token_hash TEXT PRIMARY KEY, ip TEXT NOT NULL, country TEXT NOT NULL, city TEXT NOT NULL, isp TEXT NOT NULL) WITHOUT ROWID`,
  // Cuentas a las que se les quitó el acceso.
  `CREATE TABLE IF NOT EXISTS admin_off (username TEXT PRIMARY KEY, at INTEGER NOT NULL, by_name TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions(username)`,
  `CREATE TABLE IF NOT EXISTS admin_attempts (ip_hash TEXT NOT NULL, kind TEXT NOT NULL, ok INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_attempts_ip ON admin_attempts(ip_hash, ok, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_attempts_time ON admin_attempts(ok, created_at)`,
  `CREATE TABLE IF NOT EXISTS content (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS content_history (version INTEGER PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL, saved_by TEXT NOT NULL, summary TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_log (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
];

let schemaReady = false;

// Crea las tablas del panel la primera vez. Así no hace falta correr migraciones a mano.
async function ensureSchema(env: Env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  schemaReady = true;
}

// Contraseñas

const toB64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256);
}

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${toB64(salt)}$${toB64(await derive(password, salt, ITERATIONS))}`;
}

// Un hash de relleno: si el usuario no existe se hace el mismo trabajo, así el tiempo de respuesta no lo delata.
const DUMMY_HASH = `pbkdf2-sha256$${ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

async function checkPassword(password: string, stored: string) {
  const [scheme, iter, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2-sha256' || !salt || !hash) return false;
  const actual = toB64(await derive(password, fromB64(salt), Number(iter)));
  return sameText(actual, hash);
}

function passwordProblem(password: unknown, username: string) {
  if (typeof password !== 'string') return 'Escribe una contraseña.';
  if (password.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > 200) return 'La contraseña es demasiado larga.';
  if (password.toLowerCase().includes(username.toLowerCase())) return 'La contraseña no puede contener el usuario.';
  if (new Set(password).size < 5) return 'La contraseña es muy fácil de adivinar.';
  return null;
}

// Sesiones

const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

const readCookie = (request: Request) =>
  new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`).exec(request.headers.get('Cookie') ?? '')?.[1];

const cookieHeader = (request: Request, value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/api/admin; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${isHttps(request) ? '; Secure' : ''}`;

interface Session {
  user: AdminUser;
  tokenHash: string;
}

// La IP de la sesión, cifrada: sirve para que nadie bloquee desde el panel a un administrador conectado.
const groupHash = async (key: CryptoKey, ip: string) => (await sign(key, `ip|${ipGroup(ip)}`)).slice(0, 32);

// Solo escribe si la IP cambió.
function savePlace(request: Request, env: Env, tokenHash: string) {
  const { ip, country, city, isp } = whereFrom(request);
  return env.DB.prepare(
    `INSERT INTO admin_places VALUES (?, ?, ?, ?, ?) ON CONFLICT (token_hash) DO UPDATE SET ip = excluded.ip, country = excluded.country, city = excluded.city, isp = excluded.isp WHERE ip != excluded.ip`,
  )
    .bind(tokenHash, ip, country, city, isp)
    .run();
}

async function createSession(request: Request, env: Env, username: string, key: CryptoKey) {
  const token = toB64(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO admin_sessions (token_hash, username, created_at, expires_at, last_seen, ip_hash, agent) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      await sha256(token),
      username,
      now,
      now + SESSION_TTL,
      now,
      await groupHash(key, ipOf(request)),
      (request.headers.get('User-Agent') ?? '').slice(0, 300),
    )
    .run();
  await savePlace(request, env, await sha256(token));
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM admin_sessions WHERE expires_at < ? OR last_seen < ?`).bind(now, now - SESSION_IDLE),
    env.DB.prepare(
      `DELETE FROM admin_sessions WHERE username = ? AND token_hash NOT IN (SELECT token_hash FROM admin_sessions WHERE username = ? ORDER BY last_seen DESC LIMIT ?)`,
    ).bind(username, username, SESSION_MAX),
    env.DB.prepare(`DELETE FROM admin_places WHERE token_hash NOT IN (SELECT token_hash FROM admin_sessions)`),
  ]);
  return { cookie: cookieHeader(request, token, SESSION_TTL / 1000) };
}

interface SessionRow {
  username: string;
  expires_at: number;
  last_seen: number;
  name: string;
}

const sessionQuery = (tokenHash: string, env: Env) =>
  env.DB.prepare(
    `SELECT s.username, s.expires_at, s.last_seen, a.name FROM admin_sessions s JOIN admins a ON a.username = s.username WHERE s.token_hash = ?`,
  ).bind(tokenHash);

async function readSession(request: Request, env: Env): Promise<Session | null> {
  const token = readCookie(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  return checkSession(await sessionQuery(tokenHash, env).first<SessionRow>(), tokenHash, request, env);
}

async function checkSession(row: SessionRow | null, tokenHash: string, request: Request, env: Env): Promise<Session | null> {
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at < now || row.last_seen < now - SESSION_IDLE) {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).bind(tokenHash).run();
    return null;
  }
  if (now - row.last_seen > MINUTE) {
    // La hora de uso se anota después de responder.
    waitUntil(
      env.DB.prepare(`UPDATE admin_sessions SET last_seen = ? WHERE token_hash = ?`)
        .bind(now, tokenHash)
        .run()
        .then(() => ensureSchema(env))
        .then(() => savePlace(request, env, tokenHash))
        .catch(error => console.error('sesión', error)),
    );
  }
  return { user: { username: row.username, name: row.name }, tokenHash };
}

const log = (env: Env, username: string, action: string, detail = '') =>
  env.DB.prepare(`INSERT INTO admin_log (username, action, detail, created_at) VALUES (?, ?, ?, ?)`)
    .bind(username, action, detail.slice(0, 300), Date.now())
    .run();

// Intentos de ingreso

async function tooManyAttempts(env: Env, ipHash: string) {
  const now = Date.now();
  const mine = await countSince(
    env,
    `SELECT COUNT(*) AS n FROM admin_attempts WHERE ip_hash = ? AND ok = 0 AND created_at > ?`,
    ipHash,
    now - LOGIN_LIMIT.window,
  );
  if (mine >= LOGIN_LIMIT.perIp) return 'Demasiados intentos fallidos. Espera 15 minutos.';
  const all = await countSince(
    env,
    `SELECT COUNT(*) AS n FROM admin_attempts WHERE ok = 0 AND created_at > ?`,
    now - LOGIN_LIMIT.globalWindow,
  );
  if (all >= LOGIN_LIMIT.global) return 'El ingreso está bloqueado por seguridad durante un rato. Intenta más tarde.';
  return null;
}

const FAILED: Record<string, string> = {
  puerta: 'Adivinar la llave del panel',
  captcha: 'Captcha incorrecto en el panel',
  login: 'Contraseña incorrecta en el panel',
  setup: 'Adivinar el código de instalación',
};

function recordAttempt(request: Request, env: Env, ipHash: string, kind: string, ok: boolean) {
  if (!ok) recordAttack(request, env, FAILED[kind] ?? 'Entrada fallida al panel', 'Clave, llave o captcha incorrecto');
  return env.DB.batch([
    env.DB.prepare(`INSERT INTO admin_attempts (ip_hash, kind, ok, created_at) VALUES (?, ?, ?, ?)`).bind(
      ipHash,
      kind,
      ok ? 1 : 0,
      Date.now(),
    ),
    env.DB.prepare(`DELETE FROM admin_attempts WHERE created_at < ?`).bind(Date.now() - DAY),
  ]);
}

const cleanUsername = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

// Quién entró y, si se pide, el contenido: todo en un solo viaje a la base de datos.
async function readMe(request: Request, env: Env, withContent: boolean): Promise<AdminMe> {
  const token = readCookie(request);
  const tokenHash = token ? await sha256(token) : '';
  const [admins, sessionRows, contentRows] = await env.DB.batch([
    env.DB.prepare(`SELECT 1 FROM admins LIMIT 1`),
    sessionQuery(tokenHash, env),
    ...(token && withContent ? [env.DB.prepare(`SELECT data FROM content WHERE id = 1`)] : []),
  ]);
  const session = token ? await checkSession((sessionRows.results[0] as SessionRow | undefined) ?? null, tokenHash, request, env) : null;
  const me: AdminMe = { user: session?.user ?? null, hasAdmin: admins.results.length > 0, setupReady: setupReady(env) };
  if (session && contentRows) {
    const row = contentRows.results[0] as { data: string } | undefined;
    me.content = row ? withResults(JSON.parse(row.data) as SiteContent) : DEFAULT_CONTENT;
  }
  return me;
}

const setupReady = (env: Env) => typeof env.ADMIN_SETUP_CODE === 'string' && env.ADMIN_SETUP_CODE.length >= 16;

// Puerta

const doorReady = (env: Env) => typeof env.ADMIN_DOOR_KEY === 'string' && env.ADMIN_DOOR_KEY.length >= 16;

// El valor de la cookie depende de la llave: si se cambia ADMIN_DOOR_KEY, todas las puertas abiertas se cierran.
const doorValue = async (key: CryptoKey, env: Env) => (await sign(key, `puerta|${env.ADMIN_DOOR_KEY}`)).slice(0, 48);

async function doorOpen(request: Request, key: CryptoKey, env: Env) {
  if (!doorReady(env)) return false;
  const value = /(?:^|;\s*)puerta=([a-f0-9]{48})/.exec(request.headers.get('Cookie') ?? '')?.[1];
  return Boolean(value) && sameText(value!, await doorValue(key, env));
}

const doorCookie = (request: Request, value: string, maxAge: number) =>
  `${DOOR_COOKIE}=${value}; Path=/api/admin; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${isHttps(request) ? '; Secure' : ''}`;

// GET /admin?llave=... Si la llave es correcta deja la cookie y quita la llave de la dirección.
// GET /admin?pase=... trae la puerta ya abierta desde la dirección vieja del sitio (ver worker/mudanza.ts).
// Si no, se comporta como cualquier otra página: no da pistas.
export async function handleDoor(request: Request, env: Env, key: CryptoKey) {
  const url = new URL(request.url);
  const given = url.searchParams.get('llave') ?? '';
  const pass = url.searchParams.get('pase') ?? '';
  if (doorReady(env) && /^[a-f0-9]{48}$/.test(pass)) {
    await ensureSchema(env);
    const ipHash = await ipHashOf(request, key);
    if (!(await tooManyAttempts(env, ipHash))) {
      const ok = sameText(pass, await doorValue(key, env));
      await recordAttempt(request, env, ipHash, 'puerta', ok);
      if (ok) {
        const headers = new Headers({ location: '/admin', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
        headers.append('Set-Cookie', doorCookie(request, pass, DOOR_DAYS * 86400));
        return new Response(null, { status: 303, headers });
      }
    }
  }
  if (doorReady(env) && given) {
    await ensureSchema(env);
    const ipHash = await ipHashOf(request, key);
    if (!(await tooManyAttempts(env, ipHash))) {
      const ok = sameText(await sign(key, `llave|${given}`), await sign(key, `llave|${env.ADMIN_DOOR_KEY}`));
      await recordAttempt(request, env, ipHash, 'puerta', ok);
      if (ok) {
        const headers = new Headers({ location: '/admin', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
        headers.append('Set-Cookie', doorCookie(request, await doorValue(key, env), DOOR_DAYS * 86400));
        return new Response(null, { status: 303, headers });
      }
    }
  }
  return sitePage(request, env);
}

// Rutas sin sesión

// Captcha propio en la entrada: 6 letras, un solo intento por imagen, y el fallo cuenta como intento fallido.
async function adminCaptcha(env: Env, key: CryptoKey, data: Record<string, unknown> | null, ipHash: string) {
  const token = data?.captcha;
  const answer = data?.captchaAnswer;
  if (typeof token !== 'string' || typeof answer !== 'string' || !answer.trim()) return 'Escribe las letras de la imagen.';
  const read = await readToken(key, 'admin', token, answer);
  if (!read || !read.expiresAt) return 'La imagen de seguridad no es válida. Usa la nueva.';
  if (Date.now() > read.expiresAt) return 'La imagen de seguridad venció. Usa la nueva.';
  const used = await env.DB.prepare(`INSERT OR IGNORE INTO captcha_used (nonce, visitor, ok, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(`admin:${read.nonce}`, `admin:${ipHash}`, read.correct ? 1 : 0, read.expiresAt)
    .run();
  if (used.meta.changes === 0) return 'Esa imagen ya se usó. Usa la nueva.';
  if (!read.correct) return 'Las letras no coinciden. Prueba con la nueva imagen.';
  return null;
}

async function login(request: Request, env: Env, key: CryptoKey) {
  const ipHash = await ipHashOf(request, key);
  const blocked = await tooManyAttempts(env, ipHash);
  if (blocked) {
    recordAttack(request, env, 'Insistir en entrar al panel', 'Espera de 15 minutos');
    return fail(blocked, 429);
  }

  const data = await readJson(request);
  const captcha = await adminCaptcha(env, key, data, ipHash);
  if (captcha) {
    await recordAttempt(request, env, ipHash, 'captcha', false);
    return fail(captcha, 403);
  }
  const username = cleanUsername(data?.username);
  const password = typeof data?.password === 'string' ? data.password : '';
  const row = USERNAME_RE.test(username)
    ? await env.DB.prepare(`SELECT username, name, pass_hash FROM admins WHERE username = ?`)
        .bind(username)
        .first<{ username: string; name: string; pass_hash: string }>()
    : null;
  const ok = (await checkPassword(password.slice(0, 200), row?.pass_hash ?? DUMMY_HASH)) && Boolean(row);
  await recordAttempt(request, env, ipHash, 'login', ok);
  if (!ok || !row) return fail('Usuario o contraseña incorrectos.', 401);
  await ensureSchema(env);
  if (await env.DB.prepare(`SELECT 1 FROM admin_off WHERE username = ?`).bind(row.username).first())
    return fail('A esta cuenta le quitaron el acceso.', 403);

  const { cookie } = await createSession(request, env, row.username, key);
  await log(env, row.username, 'Inició sesión', describeDevice(request.headers.get('User-Agent') ?? ''));
  const response = json({ user: { username: row.username, name: row.name } });
  response.headers.append('Set-Cookie', cookie);
  return response;
}

// Crea el administrador, o le pone una contraseña nueva si la olvidó. Exige el código de instalación.
async function setup(request: Request, env: Env, key: CryptoKey) {
  if (!setupReady(env)) return fail('Falta configurar el código de instalación (ADMIN_SETUP_CODE) en Cloudflare.', 503);
  const ipHash = await ipHashOf(request, key);
  const blocked = await tooManyAttempts(env, ipHash);
  if (blocked) {
    recordAttack(request, env, 'Insistir en entrar al panel', 'Espera de 15 minutos');
    return fail(blocked, 429);
  }

  const data = await readJson(request);
  const captcha = await adminCaptcha(env, key, data, ipHash);
  if (captcha) {
    await recordAttempt(request, env, ipHash, 'captcha', false);
    return fail(captcha, 403);
  }
  const code = typeof data?.code === 'string' ? data.code.trim() : '';
  const codeOk = sameText(await sign(key, `setup|${code}`), await sign(key, `setup|${env.ADMIN_SETUP_CODE}`));
  await recordAttempt(request, env, ipHash, 'setup', codeOk);
  if (!codeOk) return fail('El código de instalación no es correcto.', 401);

  const username = cleanUsername(data?.username);
  if (!USERNAME_RE.test(username)) return fail('El usuario debe tener de 3 a 32 letras minúsculas, números, punto o guion.');
  const name = typeof data?.name === 'string' ? data.name.trim().slice(0, 60) : '';
  if (name.length < 2) return fail('Escribe el nombre del administrador.');
  const problem = passwordProblem(data?.password, username);
  if (problem) return fail(problem);

  const now = Date.now();
  const hash = await hashPassword(data!.password as string);
  const existed = Boolean(await env.DB.prepare(`SELECT 1 FROM admins WHERE username = ?`).bind(username).first());
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO admins (username, name, pass_hash, created_at, password_changed_at) VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT (username) DO UPDATE SET name = excluded.name, pass_hash = excluded.pass_hash, password_changed_at = excluded.password_changed_at`,
    ).bind(username, name, hash, now, now),
    env.DB.prepare(`DELETE FROM admin_sessions WHERE username = ?`).bind(username),
    env.DB.prepare(`DELETE FROM admin_off WHERE username = ?`).bind(username),
  ]);
  await log(env, username, existed ? 'Recuperó la cuenta con el código de instalación' : 'Creó la cuenta de administrador');
  const { cookie } = await createSession(request, env, username, key);
  const response = json({ user: { username, name } }, 201);
  response.headers.append('Set-Cookie', cookie);
  return response;
}

// Comentarios

const FILTER_SQL: Record<CommentFilter, string> = {
  todos: `1 = 1`,
  reportados: `c.status = 'visible' AND EXISTS (SELECT 1 FROM reports r WHERE r.comment_id = c.id)`,
  ocultos: `c.status = 'hidden'`,
  eliminados: `c.status = 'deleted'`,
};

async function listComments(url: URL, env: Env): Promise<AdminCommentsPage> {
  const filter = (url.searchParams.get('filtro') ?? 'todos') as CommentFilter;
  const where = FILTER_SQL[filter] ?? FILTER_SQL.todos;
  const cursor = Number(url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.parent_id, c.nick, c.seq, c.body, c.created_at, c.edited_at, c.status,
                (SELECT COUNT(*) FROM reports r WHERE r.comment_id = c.id) AS reports,
                (SELECT COUNT(*) FROM comments x WHERE x.parent_id = c.id AND x.status = 'visible') AS replies
              FROM comments c WHERE ${where} AND c.created_at < ? ORDER BY c.created_at DESC LIMIT 31`,
  )
    .bind(cursor)
    .all<{
      id: string;
      parent_id: string | null;
      nick: string;
      seq: number;
      body: string;
      created_at: number;
      edited_at: number | null;
      status: AdminComment['status'];
      reports: number;
      replies: number;
    }>();
  const page = results.slice(0, 30);
  const counts = await env.DB.prepare(
    `SELECT
                COUNT(*) AS todos,
                SUM(CASE WHEN ${FILTER_SQL.reportados} THEN 1 ELSE 0 END) AS reportados,
                SUM(CASE WHEN c.status = 'hidden' THEN 1 ELSE 0 END) AS ocultos,
                SUM(CASE WHEN c.status = 'deleted' THEN 1 ELSE 0 END) AS eliminados
              FROM comments c`,
  ).first<Record<CommentFilter, number | null>>();
  return {
    comments: page.map(r => ({
      id: r.id,
      parentId: r.parent_id,
      nick: r.nick,
      seq: r.seq,
      body: r.body,
      createdAt: r.created_at,
      editedAt: r.edited_at,
      status: r.status,
      reports: r.reports,
      replies: r.replies,
    })),
    nextCursor: results.length > 30 ? page[page.length - 1].created_at : null,
    counts: {
      todos: counts?.todos ?? 0,
      reportados: counts?.reportados ?? 0,
      ocultos: counts?.ocultos ?? 0,
      eliminados: counts?.eliminados ?? 0,
    },
  };
}

async function moderate(id: string, action: string, env: Env, user: AdminUser) {
  const row = await env.DB.prepare(`SELECT status, nick, seq FROM comments WHERE id = ?`)
    .bind(id)
    .first<{ status: string; nick: string; seq: number }>();
  if (!row) return fail('Ese comentario no existe.', 404);
  const who = `${row.nick}${row.seq > 1 ? ` ${row.seq}` : ''}`;
  const now = Date.now();
  const modLog = (text: string) =>
    env.DB.prepare(`INSERT INTO moderation_log (comment_id, action, reports, created_at) VALUES (?, ?, 0, ?)`).bind(id, text, now);

  if (action === 'ocultar') {
    if (row.status !== 'visible') return fail('Ese comentario ya no está visible.', 409);
    await env.DB.batch([
      env.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE id = ?`).bind(id),
      modLog(`ocultado por ${user.username}`),
    ]);
    await log(env, user.username, 'Ocultó un comentario', who);
  } else if (action === 'restaurar') {
    if (row.status !== 'hidden') return fail('Solo se puede restaurar un comentario oculto.', 409);
    // Se borran sus reportes: si no, el siguiente reporte lo volvería a ocultar.
    await env.DB.batch([
      env.DB.prepare(`UPDATE comments SET status = 'visible' WHERE id = ?`).bind(id),
      env.DB.prepare(`DELETE FROM reports WHERE comment_id = ?`).bind(id),
      modLog(`restaurado por ${user.username}`),
    ]);
    await log(env, user.username, 'Restauró un comentario', who);
  } else if (action === 'descartar-reportes') {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reports WHERE comment_id = ?`).bind(id),
      modLog(`reportes descartados por ${user.username}`),
    ]);
    await log(env, user.username, 'Descartó los reportes de un comentario', who);
  } else if (action === 'eliminar') {
    if (row.status === 'deleted') return fail('Ese comentario ya está eliminado.', 409);
    // Se borra el texto de verdad. La fila queda para no romper sus respuestas.
    await env.DB.batch([
      env.DB.prepare(`UPDATE comments SET status = 'deleted', body = '', fingerprint = id WHERE id = ?`).bind(id),
      env.DB.prepare(`DELETE FROM reactions WHERE comment_id = ?`).bind(id),
      modLog(`eliminado por ${user.username}`),
    ]);
    await log(env, user.username, 'Eliminó un comentario', who);
  } else {
    return fail('Acción no válida.', 400);
  }
  return json({ ok: true });
}

// Rutas con sesión

async function history(env: Env): Promise<HistoryEntry[]> {
  const { results } = await env.DB.prepare(
    `SELECT version, saved_at, saved_by, summary FROM content_history ORDER BY version DESC LIMIT 60`,
  ).all<{ version: number; saved_at: number; saved_by: string; summary: string }>();
  return results.map(r => ({ version: r.version, savedAt: r.saved_at, savedBy: r.saved_by, summary: r.summary }));
}

async function activity(env: Env): Promise<LogEntry[]> {
  const admin = (
    await env.DB.prepare(`SELECT created_at, username, action, detail FROM admin_log ORDER BY id DESC LIMIT 80`).all<{
      created_at: number;
      username: string;
      action: string;
      detail: string;
    }>()
  ).results.map(r => ({ at: r.created_at, who: r.username, action: r.action, detail: r.detail }));
  const automatic = (
    await env.DB.prepare(
      `SELECT m.created_at, m.action, m.reports, c.nick, c.seq FROM moderation_log m LEFT JOIN comments c ON c.id = m.comment_id
              WHERE m.action IN ('retirado por reportes', 'eliminado por su autor') ORDER BY m.id DESC LIMIT 40`,
    ).all<{ created_at: number; action: string; reports: number; nick: string | null; seq: number | null }>()
  ).results.map(r => ({
    at: r.created_at,
    who: 'sistema',
    action: r.action === 'eliminado por su autor' ? 'Un usuario eliminó su comentario' : `Comentario ${r.action}`,
    detail: `${r.nick ?? ''}${r.seq && r.seq > 1 ? ` ${r.seq}` : ''}${r.reports ? `, ${r.reports} reportes` : ''}`,
  }));
  return [...admin, ...automatic].sort((a, b) => b.at - a.at).slice(0, 100);
}

async function stats(env: Env): Promise<AdminStats> {
  const counts = env.DB.prepare(
    `SELECT
                SUM(CASE WHEN status = 'visible' THEN 1 ELSE 0 END) AS visible,
                SUM(CASE WHEN status = 'visible' AND EXISTS (SELECT 1 FROM reports r WHERE r.comment_id = comments.id) THEN 1 ELSE 0 END) AS reported,
                SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END) AS hidden
              FROM comments`,
  ).first<{ visible: number | null; reported: number | null; hidden: number | null }>();
  const [row, saves] = await Promise.all([counts, history(env)]);
  const [lastSave] = saves.filter(h => h.savedBy !== 'sistema');
  return { visible: row?.visible ?? 0, reported: row?.reported ?? 0, hidden: row?.hidden ?? 0, lastSave: lastSave ?? null };
}

async function sessions(env: Env, session: Session): Promise<SessionInfo[]> {
  const { results } = await env.DB.prepare(
    `SELECT token_hash, created_at, last_seen, agent FROM admin_sessions WHERE username = ? AND expires_at > ? ORDER BY last_seen DESC`,
  )
    .bind(session.user.username, Date.now())
    .all<{ token_hash: string; created_at: number; last_seen: number; agent: string }>();
  return results.map(r => ({
    id: r.token_hash.slice(0, 12),
    createdAt: r.created_at,
    lastSeen: r.last_seen,
    device: describeDevice(r.agent),
    current: r.token_hash === session.tokenHash,
  }));
}

async function otherSessions(env: Env, session: Session): Promise<OtherSession[]> {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT s.created_at, s.last_seen, s.agent, a.name FROM admin_sessions s JOIN admins a ON a.username = s.username
     WHERE s.username != ? AND s.expires_at > ? AND s.last_seen > ? ORDER BY a.name, s.last_seen DESC`,
  )
    .bind(session.user.username, now, now - SESSION_IDLE)
    .all<{ created_at: number; last_seen: number; agent: string; name: string }>();
  return results.map(r => ({ name: r.name, device: describeDevice(r.agent), createdAt: r.created_at, lastSeen: r.last_seen }));
}

// Cuentas

const mainAdmin = async (env: Env) =>
  (await env.DB.prepare(`SELECT username FROM admins ORDER BY created_at, username LIMIT 1`).first<{ username: string }>())?.username;

async function accounts(env: Env, session: Session): Promise<AdminAccount[]> {
  await ensureSchema(env);
  const now = Date.now();
  const [people, open, logins] = await env.DB.batch([
    env.DB.prepare(
      `SELECT a.username, a.name, a.created_at, o.at AS off_at, o.by_name FROM admins a LEFT JOIN admin_off o ON o.username = a.username ORDER BY a.created_at, a.username`,
    ),
    env.DB.prepare(
      `SELECT s.token_hash, s.username, s.created_at, s.last_seen, s.agent, p.ip, p.country, p.city, p.isp FROM admin_sessions s LEFT JOIN admin_places p ON p.token_hash = s.token_hash
       WHERE s.expires_at > ? AND s.last_seen > ? ORDER BY s.last_seen DESC`,
    ).bind(now, now - SESSION_IDLE),
    env.DB.prepare(`SELECT username, MAX(created_at) AS at FROM admin_log WHERE action = 'Inició sesión' GROUP BY username`),
  ]);
  const last = new Map((logins.results as { username: string; at: number }[]).map(r => [r.username, r.at]));
  const rows = open.results as {
    token_hash: string;
    username: string;
    created_at: number;
    last_seen: number;
    agent: string;
    ip: string | null;
    country: string | null;
    city: string | null;
    isp: string | null;
  }[];
  return (people.results as { username: string; name: string; created_at: number; off_at: number | null; by_name: string | null }[]).map(
    (p, i) => ({
      username: p.username,
      name: p.name,
      main: i === 0,
      you: p.username === session.user.username,
      createdAt: p.created_at,
      lastLogin: last.get(p.username) ?? null,
      off: p.off_at ? { at: p.off_at, by: p.by_name ?? '' } : null,
      sessions: rows
        .filter(r => r.username === p.username)
        .map(r => ({
          id: r.token_hash.slice(0, 12),
          device: describeDevice(r.agent),
          ip: r.ip ?? '',
          place: r.country ? `${r.country}|${r.city ?? ''}` : '',
          isp: r.isp ?? '',
          createdAt: r.created_at,
          lastSeen: r.last_seen,
          current: r.token_hash === session.tokenHash,
        })),
    }),
  );
}

// Quitar o devolver el acceso, o cerrar una sesión ajena. Solo la cuenta principal, y nunca sobre sí misma.
async function manageAccount(env: Env, session: Session, target: string, action: string) {
  await ensureSchema(env);
  const me = session.user.username;
  if ((await mainAdmin(env)) !== me) return fail('Solo la cuenta principal puede hacer esto.', 403);
  if (action === 'close' && /^[0-9a-f]{12}$/.test(target)) {
    const row = await env.DB.prepare(
      `DELETE FROM admin_sessions WHERE substr(token_hash, 1, 12) = ? AND token_hash != ? RETURNING username`,
    )
      .bind(target, session.tokenHash)
      .first<{ username: string }>();
    if (row) await log(env, me, 'Cerró la sesión de un administrador', row.username);
    return json({ accounts: await accounts(env, session) });
  }
  if (action !== 'off' && action !== 'on') return fail('No encontrado.', 404);
  if (target === me) return fail('No puedes quitarte el acceso a ti mismo.');
  const person = USERNAME_RE.test(target)
    ? await env.DB.prepare(`SELECT username FROM admins WHERE username = ?`).bind(target).first()
    : null;
  if (!person) return fail('Esa cuenta no existe.', 404);
  if (action === 'off')
    await env.DB.batch([
      env.DB.prepare(`INSERT OR REPLACE INTO admin_off VALUES (?, ?, ?)`).bind(target, Date.now(), session.user.name),
      env.DB.prepare(`DELETE FROM admin_sessions WHERE username = ?`).bind(target),
    ]);
  else await env.DB.prepare(`DELETE FROM admin_off WHERE username = ?`).bind(target).run();
  await log(env, me, action === 'off' ? 'Quitó el acceso a un administrador' : 'Devolvió el acceso a un administrador', target);
  return json({ accounts: await accounts(env, session) });
}

async function changePassword(request: Request, env: Env, session: Session) {
  const data = await readJson(request);
  const row = await env.DB.prepare(`SELECT pass_hash FROM admins WHERE username = ?`)
    .bind(session.user.username)
    .first<{ pass_hash: string }>();
  if (!row || typeof data?.current !== 'string' || !(await checkPassword(data.current.slice(0, 200), row.pass_hash))) {
    return fail('La contraseña actual no es correcta.', 403);
  }
  const problem = passwordProblem(data.next, session.user.username);
  if (problem) return fail(problem);
  if (data.next === data.current) return fail('La contraseña nueva debe ser distinta de la actual.');
  await env.DB.batch([
    env.DB.prepare(`UPDATE admins SET pass_hash = ?, password_changed_at = ? WHERE username = ?`).bind(
      await hashPassword(data.next as string),
      Date.now(),
      session.user.username,
    ),
    // Se cierran las demás sesiones: si alguien más tenía acceso, lo pierde.
    env.DB.prepare(`DELETE FROM admin_sessions WHERE username = ? AND token_hash != ?`).bind(session.user.username, session.tokenHash),
  ]);
  await log(env, session.user.username, 'Cambió su contraseña');
  return json({ ok: true });
}

async function putContent(request: Request, env: Env, session: Session) {
  const data = await readJson(request, MAX_CONTENT_BYTES);
  if (!data) return fail('El contenido es demasiado grande o no se pudo leer.', 413);
  if (typeof data.baseVersion !== 'number') return fail('Falta la versión de partida.');
  try {
    const result = await saveContent(env, data.content, data.baseVersion, session.user.username);
    if (result.conflict)
      return json({ error: 'Alguien guardó cambios mientras editabas. Recarga para ver la versión nueva.', version: result.version }, 409);
    await log(env, session.user.username, `Guardó la versión ${result.content.version}`, result.summary);
    return json({ content: result.content });
  } catch (error) {
    if (error instanceof ContentError) return fail(error.message, 422);
    throw error;
  }
}

async function restoreVersion(version: number, env: Env, session: Session) {
  const row = await env.DB.prepare(`SELECT data FROM content_history WHERE version = ?`).bind(version).first<{ data: string }>();
  if (!row) return fail('Esa versión ya no está en el historial.', 404);
  const current = await loadContent(env);
  try {
    validateContent(JSON.parse(row.data));
  } catch (error) {
    if (error instanceof ContentError) return fail(`Esa versión no se puede restaurar: ${error.message}`, 422);
    throw error;
  }
  const result = await saveContent(env, JSON.parse(row.data), current.version, session.user.username, `Restauró la versión ${version}`);
  if (result.conflict) return fail('Alguien guardó cambios al mismo tiempo. Intenta de nuevo.', 409);
  await log(env, session.user.username, `Restauró la versión ${version}`, `Quedó como versión ${result.content.version}`);
  return json({ content: result.content });
}

async function putSettings(request: Request, env: Env, session: Session) {
  const data = await readJson(request);
  const limit = Number(data?.reportLimit);
  if (typeof data?.commentsOpen !== 'boolean' || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return fail('Ajustes no válidos. El límite de reportes va de 1 a 50.');
  }
  const before = await readSettings(env);
  const next = { commentsOpen: data.commentsOpen, reportLimit: limit };
  await writeSettings(env, next);
  const changes = [
    before.commentsOpen !== next.commentsOpen ? (next.commentsOpen ? 'abrió los comentarios' : 'cerró los comentarios') : '',
    before.reportLimit !== next.reportLimit ? `límite de reportes: ${next.reportLimit}` : '',
  ].filter(Boolean);
  if (changes.length) await log(env, session.user.username, 'Cambió los ajustes de comentarios', changes.join(', '));
  return json(next);
}

async function authedRoute(request: Request, url: URL, parts: string[], env: Env, session: Session, key: CryptoKey) {
  const { method } = request;
  const [section, id, action] = parts; // después de /api/admin/

  if (section === 'news')
    return adminNews(request, env, id, action, session.user.username, (what, detail) => log(env, session.user.username, what, detail));

  if (section === 'metrics')
    return adminMetrics(request, url, env, id, action, {
      who: session.user.name,
      log: (what, detail) => log(env, session.user.username, what, detail),
      adminsOnline: () =>
        countSince(env, `SELECT COUNT(DISTINCT username) AS n FROM admin_sessions WHERE last_seen > ?`, Date.now() - SESSION_IDLE),
      usedByAdmin: async ip => {
        const { results } = await env.DB.prepare(`SELECT ip_hash FROM admin_sessions WHERE last_seen > ?`)
          .bind(Date.now() - SESSION_IDLE)
          .all<{ ip_hash: string }>();
        const hash = await groupHash(key, ip);
        return results.some(r => r.ip_hash === hash);
      },
    });

  if (method === 'GET') {
    if (section === 'accounts' && !id) return json({ accounts: await accounts(env, session) });
    if (section === 'content' && !id) return json({ content: await loadContent(env) });
    if (section === 'history' && !id) return json({ history: await history(env) });
    if (section === 'history' && id) {
      const row = await env.DB.prepare(`SELECT data FROM content_history WHERE version = ?`).bind(Number(id)).first<{ data: string }>();
      return row ? json({ content: JSON.parse(row.data) }) : fail('No encontrada.', 404);
    }
    if (section === 'files' && id && !action) return serveFile(id, env, true);
    if (section === 'comments' && !id) return json(await listComments(url, env));
    if (section === 'settings') return json(await readSettings(env));
    if (section === 'activity') return json({ activity: await activity(env) });
    if (section === 'stats') return json(await stats(env));
    if (section === 'sessions') return json({ sessions: await sessions(env, session), others: await otherSessions(env, session) });
    return fail('No encontrado.', 404);
  }

  if (method === 'POST' && section === 'accounts' && id && action) return manageAccount(env, session, id, action);
  if (method === 'POST' && section === 'media' && !id) return uploadMedia(request, env);
  if (method === 'POST' && section === 'files' && !id) return startFile(request, env);
  if (method === 'POST' && section === 'files' && id && action) return addPart(request, id, action, env);
  if (method === 'PUT' && section === 'content' && !id) return putContent(request, env, session);
  if (method === 'PUT' && section === 'settings') return putSettings(request, env, session);
  if (method === 'POST' && section === 'history' && id && action === 'restore') return restoreVersion(Number(id), env, session);
  if (method === 'POST' && section === 'comments' && id && action) return moderate(id, action, env, session.user);
  if (method === 'POST' && section === 'password') return changePassword(request, env, session);
  if (method === 'POST' && section === 'sessions' && id === 'close-others') {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE username = ? AND token_hash != ?`)
      .bind(session.user.username, session.tokenHash)
      .run();
    await log(env, session.user.username, 'Cerró las demás sesiones');
    return json({ ok: true });
  }
  // Cerrar una sesión propia en otro dispositivo (el id son los primeros 12 caracteres de su huella).
  if (method === 'POST' && section === 'sessions' && id && action === 'close' && /^[0-9a-f]{12}$/.test(id)) {
    const result = await env.DB.prepare(
      `DELETE FROM admin_sessions WHERE username = ? AND substr(token_hash, 1, 12) = ? AND token_hash != ?`,
    )
      .bind(session.user.username, id, session.tokenHash)
      .run();
    if (result.meta.changes) await log(env, session.user.username, 'Cerró una sesión en otro dispositivo');
    return json({ ok: true });
  }
  if (method === 'POST' && section === 'forget-device') {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).bind(session.tokenHash).run();
    await log(env, session.user.username, 'Quitó el acceso de un dispositivo');
    const response = json({ ok: true });
    response.headers.append('Set-Cookie', cookieHeader(request, '', 0));
    response.headers.append('Set-Cookie', doorCookie(request, '', 0));
    return response;
  }
  if (method === 'POST' && section === 'logout') {
    await env.DB.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).bind(session.tokenHash).run();
    const response = json({ ok: true });
    response.headers.append('Set-Cookie', cookieHeader(request, '', 0));
    return response;
  }
  return fail('No encontrado.', 404);
}

export async function handleAdmin(request: Request, env: Env, key: CryptoKey) {
  // Sin puerta abierta, el panel no existe.
  if (!(await doorOpen(request, key, env))) {
    recordAttack(request, env, 'Entrar al panel sin la llave', 'Panel cerrado con llave');
    return fail('No encontrado.', 404);
  }
  if (request.method !== 'GET') {
    await ensureSchema(env);
    return adminRoute(request, env, key);
  }
  // Al leer no se revisan las tablas de antemano: solo si falta alguna se crean y se repite.
  try {
    return await adminRoute(request, env, key);
  } catch (error) {
    if (schemaReady || !String(error).includes('no such table')) throw error;
    await ensureSchema(env);
    return adminRoute(request, env, key);
  }
}

async function adminRoute(request: Request, env: Env, key: CryptoKey) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean).slice(2);
  if (parts.length > 3) return fail('No encontrado.', 404);
  const { method } = request;

  if (method !== 'GET') {
    // Solo la propia página puede pedir cambios, y siempre en JSON.
    if (!sameOrigin(request)) return fail('Origen no permitido.', 403);
    // Única excepción al JSON: subir una foto de Novedades o del carrusel (el servidor revisa sus bytes).
    const isUpload = (parts[0] === 'news' && parts[1] === 'media') || (parts[0] === 'media' && parts.length === 1);
    const isPhoto = isUpload && /^image\/(webp|jpeg|png)$/.test(request.headers.get('content-type') ?? '');
    if (!isPhoto && !request.headers.get('content-type')?.startsWith('application/json')) return fail('Formato no permitido.', 415);
  }

  if (method === 'GET' && parts[0] === 'me') return json(await readMe(request, env, url.searchParams.has('contenido')));
  if (method === 'GET' && parts[0] === 'captcha' && parts.length === 1) return json(await createChallenge(key, 'admin'));
  if (method === 'POST' && parts[0] === 'login') return login(request, env, key);
  if (method === 'POST' && parts[0] === 'setup') return setup(request, env, key);

  const session = await readSession(request, env);
  if (!session) {
    const response = fail('Tu sesión terminó. Vuelve a entrar.', 401);
    if (readCookie(request)) response.headers.append('Set-Cookie', cookieHeader(request, '', 0));
    return response;
  }
  return authedRoute(request, url, parts, env, session, key);
}
