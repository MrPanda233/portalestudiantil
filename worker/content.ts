// Contenido del sitio guardado en D1. La web lo lee en /api/content; el panel lo cambia en /api/admin/content.
import { DEFAULT_CONTENT } from '../shared/default-content';
import { validateContent, withResults, type SiteContent } from '../shared/content';
import { json, jsonText, type Env } from './http';
import { forgetFirstNewsPage } from './news';

const HISTORY_KEEP = 60;

const SECTION_NAMES: Partial<Record<keyof SiteContent, string>> = {
  lapso: 'lapso',
  lapsos: 'lapsos',
  site: 'datos generales',
  colors: 'colores',
  careers: 'carreras',
  branches: 'ramas de carreras',
  enroll: 'qué puedo inscribir',
  grades: 'nota final',
  results: 'consulta de notas',
  sameDates: 'asignaturas con las mismas fechas',
  advisors: 'asesores',
  central: 'correctores',
  evaluations: 'cronograma',
  featured: 'blogs de los asesores',
  strip: 'cinta de avisos',
  slides: 'carrusel',
  linkGroups: 'enlaces',
  concepts: 'ayuda',
  faq: 'preguntas frecuentes',
  mistakes: 'errores comunes',
};

export async function loadContent(env: Env): Promise<SiteContent> {
  try {
    const row = await env.DB.prepare(`SELECT data FROM content WHERE id = 1`).first<{ data: string }>();
    return row ? withResults(JSON.parse(row.data) as SiteContent) : DEFAULT_CONTENT;
  } catch (error) {
    // Si la tabla aún no existe (antes del primer ingreso al panel), se usa el contenido inicial.
    if (String(error).includes('no such table')) return DEFAULT_CONTENT;
    throw error;
  }
}

export async function currentVersion(env: Env) {
  try {
    const row = await env.DB.prepare(`SELECT version FROM content WHERE id = 1`).first<{ version: number }>();
    return row?.version ?? 0;
  } catch (error) {
    if (String(error).includes('no such table')) return 0;
    throw error;
  }
}

// Cada copia del servidor guarda el contenido 15 segundos en memoria: con mucho tráfico la base de datos
// se consulta una vez cada 15 segundos y no una vez por visita.
const MEMORY_MS = 15_000;
let memory: { at: number; version: number; body: string } | null = null;

export const forgetPublicContent = () => {
  memory = null;
};

async function publicCopy(env: Env, wanted: number) {
  const saved = memory;
  if (saved && Date.now() - saved.at <= MEMORY_MS && wanted <= saved.version) return saved;
  // Mientras una visita revisa si hay cambios, las demás reciben la copia que ya está.
  if (saved) saved.at = Date.now();
  try {
    const version = await currentVersion(env);
    if (saved && saved.version === version) return saved;
    const content = await loadContent(env);
    memory = { at: Date.now(), version: content.version, body: JSON.stringify({ content }) };
    return memory;
  } catch (error) {
    if (!saved) throw error;
    console.error('contenido', error);
    return saved;
  }
}

// Pública. Con ETag: si nada cambió, el navegador recibe un 304 sin volver a descargar todo.
export async function handlePublicContent(request: Request, env: Env) {
  if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405);
  // El sitio pide ?v=N cuando se entera de que hay una versión nueva.
  const wanted = Number(new URL(request.url).searchParams.get('v')) || 0;
  const { version, body } = await publicCopy(env, wanted);
  const etag = `"c${version}"`;
  if (request.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-cache' } });
  }
  const response = jsonText(body, 200, 'no-cache');
  response.headers.set('etag', etag);
  return response;
}

export function describeChanges(before: SiteContent, after: SiteContent) {
  const changed = (Object.keys(SECTION_NAMES) as (keyof SiteContent)[])
    .filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map(key => SECTION_NAMES[key]);
  return changed.length ? `Cambió: ${changed.join(', ')}` : 'Sin cambios de contenido';
}

// Guarda una versión nueva. Falla si otra persona guardó antes (baseVersion distinta).
export async function saveContent(env: Env, input: unknown, baseVersion: number, username: string, summary?: string) {
  forgetPublicContent();
  forgetFirstNewsPage();
  const current = await loadContent(env);
  if (current.version !== baseVersion) {
    return { conflict: true as const, version: current.version };
  }
  const content = validateContent(input);
  const version = current.version + 1;
  const now = Date.now();
  content.version = version;
  content.updatedAt = now;
  const data = JSON.stringify(content);
  const text = summary ?? describeChanges(current, content);

  // La condición en el UPDATE evita que dos guardados simultáneos se pisen.
  const statements =
    current.version === 0
      ? [
          env.DB.prepare(`INSERT INTO content (id, version, data, updated_at, updated_by) VALUES (1, ?, ?, ?, ?)`).bind(
            version,
            data,
            now,
            username,
          ),
        ]
      : [
          env.DB.prepare(`UPDATE content SET version = ?, data = ?, updated_at = ?, updated_by = ? WHERE id = 1 AND version = ?`).bind(
            version,
            data,
            now,
            username,
            current.version,
          ),
        ];
  const [result] = await env.DB.batch(statements);
  // Una visita pudo guardar en memoria la versión anterior mientras se escribía esta.
  forgetPublicContent();
  forgetFirstNewsPage();
  if (result.meta.changes === 0) return { conflict: true as const, version: await currentVersion(env) };

  await env.DB.batch([
    // El contenido original queda en el historial para poder volver a él.
    ...(current.version === 0
      ? [
          env.DB.prepare(
            `INSERT OR IGNORE INTO content_history (version, data, saved_at, saved_by, summary) VALUES (0, ?, ?, 'sistema', 'Contenido inicial del sitio')`,
          ).bind(JSON.stringify(current), now),
        ]
      : []),
    env.DB.prepare(`INSERT OR REPLACE INTO content_history (version, data, saved_at, saved_by, summary) VALUES (?, ?, ?, ?, ?)`).bind(
      version,
      data,
      now,
      username,
      text,
    ),
    env.DB.prepare(`DELETE FROM content_history WHERE version <= ?`).bind(version - HISTORY_KEEP),
  ]);
  return { conflict: false as const, content, summary: text };
}
