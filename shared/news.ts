// Novedades: avisos que publica el administrador.
// Solo él escribe; los estudiantes leen. Se guardan aparte del contenido y salen al momento.

export const NEWS_MAX = 2000;
export const NEWS_PINNED_MAX = 3;
export const NEWS_PAGE = 20;
export const NEWS_IMAGES_MAX = 4;
export const NEWS_IMAGE_BYTES = 900_000; // tras comprimir en el navegador
export const NEWS_IMAGE_SIDE = 1600; // lado mayor, en píxeles
export const NEWS_ALT_MAX = 200;

export interface NewsImage {
  id: number;
  w: number;
  h: number;
  alt: string;
}

export const newsImageUrl = (id: number) => `/api/news/media/${id}`;

// Enlaces de video que se muestran como tarjeta con botón de reproducir.
export function videoLink(text: string): { href: string; host: string } | null {
  const match =
    /https:\/\/(?:www\.|m\.)?(youtube\.com\/(?:watch\?v=|shorts\/|live\/)[\w-]+|youtu\.be\/[\w-]+|drive\.google\.com\/file\/d\/[\w-]+|vimeo\.com\/\d+)[^\s)]*/.exec(
      text,
    );
  if (!match) return null;
  const host = /drive\.google/.test(match[0]) ? 'Google Drive' : /vimeo/.test(match[0]) ? 'Vimeo' : 'YouTube';
  return { href: match[0], host };
}

export interface NewsPost {
  id: number;
  body: string;
  createdAt: number;
  editedAt: number | null;
  pinned: boolean;
  images: NewsImage[];
  reactions: Record<string, number>; // cuántas hay de cada una
}

export interface NewsPage {
  pinned: NewsPost[]; // solo en la primera página
  posts: NewsPost[];
  nextCursor: number | null;
  latestId: number; // para el aviso de "nuevas" en la pestaña
  contentVersion?: number; // versión del contenido del sitio: si cambió, la página lo vuelve a pedir
}

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/;

// Limpia el texto de un aviso o explica qué está mal.
// Con fotos, el texto puede quedar vacío (como una foto sola en un canal).
export function cleanNewsBody(value: unknown, withImages = false): { body: string } | { error: string } {
  if (typeof value !== 'string') return { error: 'Escribe el aviso.' };
  const body = value
    .replace(/\r\n?/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (!body && !withImages) return { error: 'Escribe el aviso o agrega una foto.' };
  if (body.length > NEWS_MAX) return { error: `El aviso es muy largo: máximo ${NEWS_MAX} caracteres.` };
  if (CONTROL.test(body)) return { error: 'El aviso tiene caracteres no permitidos.' };
  if (/<\s*\/?\s*(script|iframe|object|embed|style)/i.test(body)) return { error: 'El aviso no puede llevar código.' };
  for (const match of body.matchAll(/\]\(([^)\s]*)\)/g)) {
    if (!/^https:\/\/[^\s]+$/.test(match[1])) return { error: 'Los enlaces deben empezar por https://.' };
  }
  return { body };
}

export type NewsPart = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'link'; text: string; href: string };

// Formato del texto: *negrita*, [texto](https://...) y enlaces https sueltos.
// Devuelve piezas de texto; quien las dibuja nunca las interpreta como HTML.
export function parseNews(text: string): NewsPart[] {
  const parts: NewsPart[] = [];
  const re = /\[([^\]\n]{1,200})\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>()]+[^\s<>().,;:!?¿¡"'])|\*([^*\n]{1,300})\*/g;
  let last = 0;
  for (const match of text.matchAll(re)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) });
    if (match[1]) parts.push({ kind: 'link', text: match[1], href: match[2] });
    else if (match[3]) parts.push({ kind: 'link', text: match[3].replace(/^https:\/\/(www\.)?/, ''), href: match[3] });
    else parts.push({ kind: 'bold', text: match[4] });
    last = at + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}
