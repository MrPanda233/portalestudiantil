// Listas de notas (PDF o foto) que se suben desde el panel. El contenido guarda su número.
// Se leen en /api/archivos/:id solo mientras estén publicadas: al quitar una y guardar, su dirección deja de abrir.
import { FILE_MAX_BYTES, FILE_PART_BYTES, FILE_PART_CHARS } from '../shared/files';
import { sniff } from './media';
import { DAY, fail, json, readJson, type Env } from './http';

const TOTAL_BYTES = 200_000_000; // la base de datos gratuita admite 500 MB en total

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS site_files (id INTEGER PRIMARY KEY AUTOINCREMENT, mime TEXT, bytes INTEGER NOT NULL, parts INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS site_file_parts (file_id INTEGER NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (file_id, n)) WITHOUT ROWID`,
];

let ready = false;
async function ensureFiles(env: Env) {
  if (ready) return;
  await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  ready = true;
}

const toBytes = (text: string): Uint8Array => Uint8Array.from(atob(text), c => c.charCodeAt(0));

// La conversión propia del motor es mucho más rápida; la otra queda por si falta.
const decode = (text: string): Uint8Array => {
  const native = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array }).fromBase64;
  return native ? native.call(Uint8Array, text) : toBytes(text);
};

const isPdf = (bytes: Uint8Array) => [0x25, 0x50, 0x44, 0x46, 0x2d].every((b, i) => bytes[i] === b);

const inContent = (table: string) => `EXISTS (SELECT 1 FROM ${table} WHERE instr(data, '"file":' || site_files.id || ',') > 0)`;

const EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

// En el panel también se abre la que todavía no se ha guardado.
export async function serveFile(id: string, env: Env, fromPanel = false) {
  if (!/^\d{1,9}$/.test(id)) return fail('No encontrado.', 404);
  await ensureFiles(env);
  const [fileRows, firstRows] = await env.DB.batch([
    env.DB.prepare(`SELECT mime, parts FROM site_files WHERE id = ?${fromPanel ? '' : ` AND ${inContent('content')}`}`).bind(Number(id)),
    env.DB.prepare(`SELECT data FROM site_file_parts WHERE file_id = ? AND n = 0`).bind(Number(id)),
  ]);
  const file = fileRows.results[0] as { mime: string | null; parts: number } | undefined;
  const first = firstRows.results[0] as { data: string } | undefined;
  if (!file?.mime || !first) return fail('Ese archivo ya no está publicado.', 404);

  let n = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part =
        n === 0
          ? first
          : await env.DB.prepare(`SELECT data FROM site_file_parts WHERE file_id = ? AND n = ?`)
              .bind(Number(id), n)
              .first<{ data: string }>();
      if (!part) return controller.error(new Error(`archivo ${id}: falta el trozo ${n}`));
      controller.enqueue(decode(part.data));
      if (++n >= file.parts) controller.close();
    },
  });
  return new Response(body, {
    headers: {
      'content-type': file.mime,
      'content-disposition': `inline; filename="notas-${id}.${EXTENSION[file.mime] ?? 'bin'}"`,
      // Corto y solo en el equipo de cada quien, para que al quitarla deje de verse pronto.
      'cache-control': 'private, max-age=600',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex, nofollow',
      'content-security-policy': "frame-ancestors 'none'",
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'no-referrer',
    },
  });
}

// GET /api/archivos/:id
export async function handleFile(request: Request, env: Env) {
  if (request.method !== 'GET') return fail('Método no permitido.', 405);
  return serveFile(new URL(request.url).pathname.slice('/api/archivos/'.length), env);
}

// POST /api/admin/files: aparta el número. Después llegan los trozos.
export async function startFile(request: Request, env: Env) {
  const data = await readJson(request);
  const bytes = Number(data?.bytes);
  if (!Number.isInteger(bytes) || bytes < 1) return fail('Archivo no válido.');
  if (bytes > FILE_MAX_BYTES) return fail('El archivo pesa demasiado.', 413);
  await ensureFiles(env);
  const now = Date.now();
  // Se borran las que llevan más de un día sin salir en el contenido ni en su historial.
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM site_files WHERE created_at < ? AND NOT ${inContent('content')} AND NOT ${inContent('content_history')}`,
    ).bind(now - DAY),
    env.DB.prepare(`DELETE FROM site_file_parts WHERE file_id NOT IN (SELECT id FROM site_files)`),
  ]);
  const used = await env.DB.prepare(`SELECT COALESCE(SUM(bytes), 0) AS n FROM site_files`).first<{ n: number }>();
  if ((used?.n ?? 0) + bytes > TOTAL_BYTES) return fail('No queda espacio para más archivos. Quita los de lapsos viejos.', 507);
  const row = await env.DB.prepare(`INSERT INTO site_files (bytes, parts, created_at) VALUES (?, ?, ?) RETURNING id`)
    .bind(bytes, Math.ceil(bytes / FILE_PART_BYTES), now)
    .first<{ id: number }>();
  return json({ id: row!.id }, 201);
}

// POST /api/admin/files/:id/:n con { data } en base64. Al llegar el último trozo el archivo queda listo.
export async function addPart(request: Request, id: string, part: string, env: Env) {
  if (!/^\d{1,9}$/.test(id) || !/^\d{1,2}$/.test(part)) return fail('No encontrado.', 404);
  const n = Number(part);
  const body = await readJson(request, FILE_PART_CHARS + 100);
  const data = body?.data;
  if (typeof data !== 'string' || !data) return fail('El archivo no llegó completo. Súbelo otra vez.');
  await ensureFiles(env);
  const file = await env.DB.prepare(`SELECT bytes, parts, mime FROM site_files WHERE id = ?`)
    .bind(Number(id))
    .first<{ bytes: number; parts: number; mime: string | null }>();
  if (!file || file.mime || n >= file.parts) return fail('No encontrado.', 404);
  const size = n === file.parts - 1 ? file.bytes - n * FILE_PART_BYTES : FILE_PART_BYTES;
  if (data.length !== Math.ceil(size / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    return fail('El archivo no llegó completo. Súbelo otra vez.');
  await env.DB.prepare(`INSERT OR REPLACE INTO site_file_parts (file_id, n, data) VALUES (?, ?, ?)`).bind(Number(id), n, data).run();
  if (n < file.parts - 1) return json({ ok: true });

  const [count, first] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM site_file_parts WHERE file_id = ?`).bind(Number(id)),
    env.DB.prepare(`SELECT substr(data, 1, 64) AS head FROM site_file_parts WHERE file_id = ? AND n = 0`).bind(Number(id)),
  ]);
  const head = (first.results[0] as { head: string } | undefined)?.head;
  if ((count.results[0] as { n: number }).n !== file.parts || !head) return fail('El archivo no llegó completo. Súbelo otra vez.');
  // Se mira cómo empieza de verdad, no la extensión.
  const bytes = decode(head);
  const mime = isPdf(bytes) ? 'application/pdf' : sniff(bytes);
  if (!mime) return fail('Solo se aceptan PDF y fotos (JPG, PNG o WebP).', 415);
  await env.DB.prepare(`UPDATE site_files SET mime = ? WHERE id = ?`).bind(mime, Number(id)).run();
  return json({ kind: mime === 'application/pdf' ? 'pdf' : 'photo' });
}
