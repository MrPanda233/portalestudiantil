// Piezas comunes del servidor: respuestas, lectura segura del cuerpo, clave de firmas y ajustes.
import { sign } from './captcha';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  COMMENTS_OPEN?: string;
  REPORT_LIMIT?: string;
  // Código de un solo propósito para crear (o recuperar) la cuenta del administrador.
  // Se guarda como secreto en Cloudflare: Worker > Settings > Variables and Secrets.
  ADMIN_SETUP_CODE?: string;
  // Llave de la puerta: sin ella, /admin no existe para nadie. Se entrega una vez con /admin?llave=...
  ADMIN_DOOR_KEY?: string;
  // Límites por IP del cortafuegos (worker/guard.ts), definidos en wrangler.jsonc.
  LIMITE_LECTURA?: RateLimit;
  LIMITE_ESCRITURA?: RateLimit;
  LIMITE_FOTOS?: RateLimit;
  LIMITE_METRICAS?: RateLimit;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

export const jsonText = (body: string, status = 200, cache = 'no-store') =>
  new Response(body, { status, headers: { ...BASE_HEADERS, 'cache-control': cache } });

export const json = (data: unknown, status = 200, cache = 'no-store') => jsonText(JSON.stringify(data), status, cache);

export const fail = (error: string, status = 400) => json({ error }, status);

// La página del sitio, para /admin y para direcciones que no existen.
export async function sitePage(request: Request, env: Env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail('Método no permitido.', 405);
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method }));
  const response = new Response(page.body, page);
  response.headers.set('cache-control', 'no-store');
  response.headers.set('x-robots-tag', 'noindex, nofollow');
  return response;
}

export const sameOrigin = (request: Request) => request.headers.get('Origin') === new URL(request.url).origin;

export const isHttps = (request: Request) => new URL(request.url).protocol === 'https:';

export async function readJson(request: Request, maxBytes = 4096): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  const declared = Number(request.headers.get('content-length'));
  if (declared > maxBytes) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function countSince(env: Env, sql: string, ...params: (string | number)[]) {
  const row = await env.DB.prepare(sql)
    .bind(...params)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

let cachedKey: CryptoKey | null = null;

// Clave secreta de firmas. La genera y la guarda el propio servidor; nunca sale por la API.
export async function signingKey(env: Env) {
  if (cachedKey) return cachedKey;
  const read = () => env.DB.prepare(`SELECT value FROM settings WHERE key = 'hmac'`).first<{ value: string }>();
  let row = await read();
  if (!row) {
    const random = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('hmac', ?)`).bind(random).run();
    row = await read();
  }
  if (!row) throw new Error('sin clave de firmas');
  cachedKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(row.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return cachedKey;
}

export const ipOf = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'local';

// IP cifrada: sirve para limitar intentos sin guardar la IP real junto a un comentario o una sesión.
export const ipHashOf = async (request: Request, key: CryptoKey) => (await sign(key, `ip|${ipOf(request)}`)).slice(0, 32);

// Ajustes que el administrador cambia desde el panel

export interface Settings {
  commentsOpen: boolean;
  reportLimit: number;
}

const DEFAULT_REPORT_LIMIT = 3;

export async function readSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN ('comments_open', 'report_limit')`).all<{
    key: string;
    value: string;
  }>();
  const saved = Object.fromEntries(results.map(r => [r.key, r.value]));
  const open = saved.comments_open ?? (env.COMMENTS_OPEN === 'false' ? '0' : '1');
  const limit = Number(saved.report_limit ?? env.REPORT_LIMIT);
  return {
    commentsOpen: open === '1',
    reportLimit: Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_REPORT_LIMIT,
  };
}

// Para las visitas: los ajustes se recuerdan 15 segundos y no se consultan en cada pedido.
let recent: { at: number; settings: Settings } | null = null;
export async function recentSettings(env: Env) {
  if (!recent || Date.now() - recent.at > 15_000) recent = { at: Date.now(), settings: await readSettings(env) };
  return recent.settings;
}

export async function writeSettings(env: Env, settings: Settings) {
  recent = null;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO settings (key, value) VALUES ('comments_open', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    ).bind(settings.commentsOpen ? '1' : '0'),
    env.DB.prepare(
      `INSERT INTO settings (key, value) VALUES ('report_limit', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    ).bind(String(settings.reportLimit)),
  ]);
}

// IPv6: el teléfono cambia el final de su dirección a cada rato; las primeras cuatro partes son las de la casa.
export function ipGroup(ip: string) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const all = ip.includes('::') ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${all
    .slice(0, 4)
    .map(p => p.replace(/^0+(?=.)/, ''))
    .join(':')}::`;
}
