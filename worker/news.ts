// Novedades. Lectura pública en /api/news; publicar, editar, fijar y borrar solo desde el panel.
// Las fotos se comprimen en el navegador del administrador y se guardan en D1 (tabla news_media).
import {
  NEWS_ALT_MAX,
  NEWS_IMAGES_MAX,
  NEWS_IMAGE_BYTES,
  NEWS_IMAGE_SIDE,
  NEWS_PAGE,
  NEWS_PINNED_MAX,
  cleanNewsBody,
  type NewsImage,
  type NewsPage,
  type NewsPost,
} from '../shared/news';
import { currentVersion } from './content';
import { DAY, fail, json, readJson, type Env } from './http';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS news (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, created_at INTEGER NOT NULL, edited_at INTEGER, pinned INTEGER NOT NULL DEFAULT 0, author TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_news_pinned ON news(pinned, id)`,
  // post_id vacío = foto subida pero aún no publicada. Se borra sola al día.
  `CREATE TABLE IF NOT EXISTS news_media (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, position INTEGER NOT NULL DEFAULT 0, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, alt TEXT NOT NULL DEFAULT '', bytes INTEGER NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_news_media_post ON news_media(post_id, position)`,
];

let ready = false;
export async function ensureNews(env: Env) {
  if (ready) return;
  await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  ready = true;
}

interface Row {
  id: number;
  body: string;
  created_at: number;
  edited_at: number | null;
  pinned: number;
}
interface MediaRow {
  id: number;
  post_id: number;
  w: number;
  h: number;
  alt: string;
}
const COLUMNS = `id, body, created_at, edited_at, pinned`;

async function withImages(env: Env, rows: Row[]): Promise<NewsPost[]> {
  const byPost = new Map<number, NewsImage[]>();
  if (rows.length) {
    const ids = rows.map(r => r.id);
    const media = await env.DB.prepare(
      `SELECT id, post_id, w, h, alt FROM news_media WHERE post_id IN (${ids.map(() => '?').join(',')}) ORDER BY post_id, position`,
    )
      .bind(...ids)
      .all<MediaRow>();
    for (const m of media.results) {
      const list = byPost.get(m.post_id) ?? [];
      list.push({ id: m.id, w: m.w, h: m.h, alt: m.alt });
      byPost.set(m.post_id, list);
    }
  }
  return rows.map(r => ({
    id: r.id,
    body: r.body,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    pinned: r.pinned === 1,
    images: byPost.get(r.id) ?? [],
  }));
}

export async function listNews(env: Env, cursor: number | null): Promise<NewsPage> {
  await ensureNews(env);
  const rows = (
    await env.DB.prepare(`SELECT ${COLUMNS} FROM news WHERE pinned = 0 AND id < ? ORDER BY id DESC LIMIT ?`)
      .bind(cursor ?? Number.MAX_SAFE_INTEGER, NEWS_PAGE + 1)
      .all<Row>()
  ).results;
  const more = rows.length > NEWS_PAGE;
  const pageRows = rows.slice(0, NEWS_PAGE);
  const pinnedRows = cursor
    ? []
    : (await env.DB.prepare(`SELECT ${COLUMNS} FROM news WHERE pinned = 1 ORDER BY id DESC`).all<Row>()).results;
  const [pinned, posts] = await Promise.all([withImages(env, pinnedRows), withImages(env, pageRows)]);
  const latest = await env.DB.prepare(`SELECT MAX(id) AS id FROM news`).first<{ id: number | null }>();
  return { pinned, posts, nextCursor: more ? pageRows[pageRows.length - 1].id : null, latestId: latest?.id ?? 0 };
}

const cursorOf = (request: Request) => {
  const raw = new URL(request.url).searchParams.get('antes');
  return raw && /^\d{1,12}$/.test(raw) ? Number(raw) : null;
};

// La primera página de novedades se guarda 15 segundos en memoria, igual que el contenido.
const MEMORY_MS = 15_000;
let firstPage: { at: number; page: NewsPage } | null = null;

export const forgetFirstNewsPage = () => {
  firstPage = null;
};

// GET /api/news y GET /api/news/media/:id
export async function handlePublicNews(request: Request, env: Env) {
  if (request.method !== 'GET') return fail('Método no permitido.', 405);
  const { pathname } = new URL(request.url);
  if (pathname === '/api/news') {
    const cursor = cursorOf(request);
    if (cursor) return json(await listNews(env, cursor), 200, 'no-cache');
    // La revisión periódica de novedades también dice la versión del contenido. Así el sitio abierto se
    // entera de los cambios del panel sin hacer otro pedido aparte.
    if (!firstPage || Date.now() - firstPage.at > MEMORY_MS) {
      const [page, contentVersion] = await Promise.all([listNews(env, null), currentVersion(env)]);
      firstPage = { at: Date.now(), page: { ...page, contentVersion } };
    }
    return json(firstPage.page, 200, 'no-cache');
  }

  const id = /^\/api\/news\/media\/(\d{1,12})$/.exec(pathname)?.[1];
  if (!id) return fail('No encontrado.', 404);
  await ensureNews(env);
  // Solo se sirven fotos de avisos publicados.
  const row = await env.DB.prepare(`SELECT mime, data FROM news_media WHERE id = ? AND post_id IS NOT NULL`)
    .bind(Number(id))
    .first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) return fail('No encontrado.', 404);
  return new Response(new Uint8Array(row.data as ArrayBuffer), {
    headers: {
      'content-type': row.mime,
      // El id nunca se reutiliza: la foto no cambia.
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cross-origin-resource-policy': 'same-origin',
    },
  });
}

// Panel

async function pinnedCount(env: Env, exceptId = 0) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM news WHERE pinned = 1 AND id != ?`).bind(exceptId).first<{ n: number }>();
  return row?.n ?? 0;
}

type Logger = (action: string, detail?: string) => Promise<unknown>;
const preview = (body: string, photos: number) =>
  `${(body.length > 80 ? `${body.slice(0, 80)}…` : body).replace(/\n+/g, ' ')}${photos ? ` (${photos} foto${photos > 1 ? 's' : ''})` : ''}`.trim();

// Comprueba por los primeros bytes que de verdad sea una foto WebP, JPEG o PNG.
function sniff(bytes: Uint8Array): string | null {
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return 'image/webp';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  return null;
}

// POST news/media?w=..&h=.. con la foto ya comprimida en el cuerpo.
async function uploadImage(request: Request, env: Env) {
  const url = new URL(request.url);
  const w = Number(url.searchParams.get('w'));
  const h = Number(url.searchParams.get('h'));
  if (![w, h].every(n => Number.isInteger(n) && n >= 1 && n <= NEWS_IMAGE_SIDE)) return fail('Medidas de la foto no válidas.');
  if (Number(request.headers.get('content-length')) > NEWS_IMAGE_BYTES) return fail('La foto pesa demasiado.', 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > NEWS_IMAGE_BYTES) return fail('La foto pesa demasiado.', 413);
  const mime = sniff(bytes);
  if (!mime) return fail('Solo se aceptan fotos (JPG, PNG o WebP).', 415);

  const now = Date.now();
  // Limpieza: fotos que se subieron pero nunca se publicaron.
  await env.DB.prepare(`DELETE FROM news_media WHERE post_id IS NULL AND created_at < ?`)
    .bind(now - DAY)
    .run();
  const pending = await env.DB.prepare(`SELECT COUNT(*) AS n FROM news_media WHERE post_id IS NULL`).first<{ n: number }>();
  if ((pending?.n ?? 0) >= 40) return fail('Hay muchas fotos sin publicar. Publica o espera un día.', 429);

  const row = await env.DB.prepare(`INSERT INTO news_media (mime, w, h, bytes, data, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(mime, w, h, bytes.length, bytes, now)
    .first<{ id: number }>();
  return json({ image: { id: row!.id, w, h, alt: '' } satisfies NewsImage }, 201);
}

// Lista de fotos del aviso: [{ id, alt }], en orden. Solo fotos pendientes o ya de este aviso.
async function readImages(env: Env, value: unknown, postId: number): Promise<{ ids: { id: number; alt: string }[] } | { error: string }> {
  if (value === undefined) return { ids: [] };
  if (!Array.isArray(value) || value.length > NEWS_IMAGES_MAX) return { error: `Máximo ${NEWS_IMAGES_MAX} fotos por aviso.` };
  const ids: { id: number; alt: string }[] = [];
  for (const item of value) {
    const id = Number((item as { id?: unknown })?.id);
    const altRaw = (item as { alt?: unknown })?.alt;
    if (!Number.isInteger(id) || id < 1 || ids.some(x => x.id === id)) return { error: 'Lista de fotos no válida.' };
    const alt =
      typeof altRaw === 'string'
        ? altRaw
            .replace(/[\u0000-\u001F\u007F]/g, ' ')
            .trim()
            .slice(0, NEWS_ALT_MAX)
        : '';
    ids.push({ id, alt });
  }
  if (ids.length) {
    const found = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM news_media WHERE id IN (${ids.map(() => '?').join(',')}) AND (post_id IS NULL OR post_id = ?)`,
    )
      .bind(...ids.map(x => x.id), postId)
      .first<{ n: number }>();
    if ((found?.n ?? 0) !== ids.length) return { error: 'Alguna foto ya no está disponible. Vuelve a agregarla.' };
  }
  return { ids };
}

// Deja en el aviso exactamente estas fotos, en este orden. Las que salen se borran.
function attachImages(env: Env, postId: number, ids: { id: number; alt: string }[]) {
  const keep = ids.map(x => x.id);
  return [
    env.DB.prepare(
      `DELETE FROM news_media WHERE post_id = ?${keep.length ? ` AND id NOT IN (${keep.map(() => '?').join(',')})` : ''}`,
    ).bind(postId, ...keep),
    ...ids.map((x, i) =>
      env.DB.prepare(`UPDATE news_media SET post_id = ?, position = ?, alt = ? WHERE id = ?`).bind(postId, i, x.alt, x.id),
    ),
  ];
}

async function onePost(env: Env, id: number) {
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM news WHERE id = ?`).bind(id).first<Row>();
  return row ? (await withImages(env, [row]))[0] : null;
}

const pinLimit = `Solo puede haber ${NEWS_PINNED_MAX} avisos fijados. Desfija uno primero.`;

// Rutas del panel: news (GET lista, POST publicar), news/media (POST foto), news/:id (PUT editar), news/:id/eliminar (POST).
export async function adminNews(
  request: Request,
  env: Env,
  id: string | undefined,
  action: string | undefined,
  username: string,
  log: Logger,
) {
  await ensureNews(env);
  const { method } = request;
  if (method !== 'GET') firstPage = null;
  if (method === 'GET' && !id) return json(await listNews(env, cursorOf(request)));
  if (method === 'POST' && id === 'media' && !action) return uploadImage(request, env);

  if (method === 'POST' && !id) {
    const input = await readJson(request, 16_000);
    const images = await readImages(env, input?.images, 0);
    if ('error' in images) return fail(images.error);
    const clean = cleanNewsBody(input?.body, images.ids.length > 0);
    if ('error' in clean) return fail(clean.error);
    const pinned = input?.pinned === true;
    if (pinned && (await pinnedCount(env)) >= NEWS_PINNED_MAX) return fail(pinLimit);
    const row = await env.DB.prepare(`INSERT INTO news (body, created_at, pinned, author) VALUES (?, ?, ?, ?) RETURNING id`)
      .bind(clean.body, Date.now(), pinned ? 1 : 0, username)
      .first<{ id: number }>();
    if (images.ids.length) await env.DB.batch(attachImages(env, row!.id, images.ids));
    await log('Publicó una novedad', preview(clean.body, images.ids.length));
    return json({ post: await onePost(env, row!.id) }, 201);
  }

  const postId = id && /^\d{1,12}$/.test(id) ? Number(id) : 0;
  if (!postId) return fail('No encontrado.', 404);
  const current = await onePost(env, postId);
  if (!current) return fail('Ese aviso ya no existe.', 404);

  if (method === 'PUT' && !action) {
    const input = await readJson(request, 16_000);
    const images =
      input && 'images' in input
        ? await readImages(env, input.images, postId)
        : { ids: current.images.map(i => ({ id: i.id, alt: i.alt })) };
    if ('error' in images) return fail(images.error);
    const clean = cleanNewsBody(input?.body, images.ids.length > 0);
    if ('error' in clean) return fail(clean.error);
    const pinned = typeof input?.pinned === 'boolean' ? input.pinned : current.pinned;
    if (pinned && !current.pinned && (await pinnedCount(env, postId)) >= NEWS_PINNED_MAX) return fail(pinLimit);
    const sameImages = JSON.stringify(images.ids) === JSON.stringify(current.images.map(i => ({ id: i.id, alt: i.alt })));
    const changed = clean.body !== current.body || !sameImages;
    await env.DB.batch([
      env.DB.prepare(`UPDATE news SET body = ?, pinned = ?, edited_at = ? WHERE id = ?`).bind(
        clean.body,
        pinned ? 1 : 0,
        changed ? Date.now() : current.editedAt,
        postId,
      ),
      ...(sameImages ? [] : attachImages(env, postId, images.ids)),
    ]);
    if (changed) await log('Editó una novedad', preview(clean.body, images.ids.length));
    if (pinned !== current.pinned) await log(pinned ? 'Fijó una novedad' : 'Desfijó una novedad', preview(clean.body, images.ids.length));
    return json({ post: await onePost(env, postId) });
  }

  if (method === 'POST' && action === 'eliminar') {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM news_media WHERE post_id = ?`).bind(postId),
      env.DB.prepare(`DELETE FROM news WHERE id = ?`).bind(postId),
    ]);
    await log('Eliminó una novedad', preview(current.body, current.images.length));
    return json({ ok: true });
  }
  return fail('No encontrado.', 404);
}
