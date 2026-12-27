// Fotos del carrusel de la portada. El panel las sube ya comprimidas y el contenido guarda su número.
// Se leen en /api/media/:id. Las que ya no salen en el contenido ni en su historial se borran al subir otra.
import { NEWS_IMAGE_BYTES, NEWS_IMAGE_SIDE } from '../shared/news';
import { DAY, MINUTE, fail, json, type Env } from './http';

const MEDIA_MAX = 80; // entre las que están en uso y las del historial

const SCHEMA = `CREATE TABLE IF NOT EXISTS site_media (id INTEGER PRIMARY KEY AUTOINCREMENT, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, bytes INTEGER NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL)`;

let ready = false;
async function ensureMedia(env: Env) {
  if (ready) return;
  await env.DB.prepare(SCHEMA).run();
  ready = true;
}

// Comprueba por los primeros bytes que de verdad sea una foto WebP, JPEG o PNG.
export function sniff(bytes: Uint8Array): string | null {
  const starts = (sign: number[], at = 0) => bytes.length > at + sign.length && sign.every((b, i) => bytes[at + i] === b);
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  return null;
}

// Lee una foto subida (?w=..&h=.. y los bytes en el cuerpo) o devuelve el error listo para responder.
export async function readPhoto(request: Request) {
  const url = new URL(request.url);
  const w = Number(url.searchParams.get('w'));
  const h = Number(url.searchParams.get('h'));
  if (![w, h].every(n => Number.isInteger(n) && n >= 1 && n <= NEWS_IMAGE_SIDE)) return { error: fail('Medidas de la foto no válidas.') };
  if (Number(request.headers.get('content-length')) > NEWS_IMAGE_BYTES) return { error: fail('La foto pesa demasiado.', 413) };
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > NEWS_IMAGE_BYTES) return { error: fail('La foto pesa demasiado.', 413) };
  const mime = sniff(bytes);
  if (!mime) return { error: fail('Solo se aceptan fotos (JPG, PNG o WebP).', 415) };
  return { photo: { w, h, bytes, mime } };
}

// Las fotos más vistas quedan en memoria: si entra mucha gente, la base de datos no las lee una vez por persona.
const PHOTOS_BYTES = 16 * 1024 * 1024;
const PHOTOS_MS = 10 * MINUTE;
interface Photo {
  mime: string;
  bytes: Uint8Array;
  at: number;
}
const photos = new Map<string, Photo>();
let photosBytes = 0;

function dropPhoto(name: string) {
  photosBytes -= photos.get(name)?.bytes.length ?? 0;
  photos.delete(name);
}

export const forgetPhotos = () => {
  photos.clear();
  photosBytes = 0;
};

export async function readStored(name: string, read: () => Promise<{ mime: string; data: ArrayBuffer | number[] } | null>) {
  const saved = photos.get(name);
  if (saved && Date.now() - saved.at < PHOTOS_MS) return saved;
  const row = await read();
  dropPhoto(name);
  if (!row) return null;
  const photo = { mime: row.mime, bytes: new Uint8Array(row.data as ArrayBuffer), at: Date.now() };
  photos.set(name, photo);
  photosBytes += photo.bytes.length;
  // Se van primero las que entraron antes.
  for (const old of photos.keys()) {
    if (photosBytes <= PHOTOS_BYTES) break;
    dropPhoto(old);
  }
  return photo;
}

export const photoResponse = (photo: Photo) =>
  new Response(photo.bytes, {
    headers: {
      'content-type': photo.mime,
      // El id nunca se reutiliza: la foto no cambia.
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cross-origin-resource-policy': 'same-origin',
    },
  });

// GET /api/media/:id
export async function handleMedia(request: Request, env: Env) {
  if (request.method !== 'GET') return fail('Método no permitido.', 405);
  const id = /^\/api\/media\/(\d{1,9})$/.exec(new URL(request.url).pathname)?.[1];
  if (!id) return fail('No encontrado.', 404);
  await ensureMedia(env);
  const photo = await readStored(`sitio-${id}`, () =>
    env.DB.prepare(`SELECT mime, data FROM site_media WHERE id = ?`)
      .bind(Number(id))
      .first<{ mime: string; data: ArrayBuffer | number[] }>(),
  );
  return photo ? photoResponse(photo) : fail('No encontrado.', 404);
}

// POST /api/admin/media
export async function uploadMedia(request: Request, env: Env) {
  const { photo, error } = await readPhoto(request);
  if (error) return error;
  await ensureMedia(env);
  const now = Date.now();
  // El historial se respeta: al restaurar una versión vieja, sus fotos tienen que seguir ahí.
  await env.DB.prepare(
    `DELETE FROM site_media WHERE created_at < ?
     AND NOT EXISTS (SELECT 1 FROM content WHERE instr(data, '"media":' || site_media.id || ',') > 0)
     AND NOT EXISTS (SELECT 1 FROM content_history WHERE instr(data, '"media":' || site_media.id || ',') > 0)`,
  )
    .bind(now - DAY)
    .run();
  const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM site_media`).first<{ n: number }>();
  if ((count?.n ?? 0) >= MEDIA_MAX) return fail('Hay demasiadas fotos guardadas. Quita alguna del carrusel, guarda y prueba mañana.', 429);
  const row = await env.DB.prepare(`INSERT INTO site_media (mime, w, h, bytes, data, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(photo.mime, photo.w, photo.h, photo.bytes.length, photo.bytes, now)
    .first<{ id: number }>();
  return json({ image: { id: row!.id, w: photo.w, h: photo.h, alt: '' } }, 201);
}
