// Pestaña Novedades del sitio. Aquí los avisos solo se leen.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Megaphone, Pin, Play, RefreshCw, X } from 'lucide-react';
import { newsImageUrl, parseNews, videoLink, type NewsImage, type NewsPage, type NewsPost } from '../../shared/news';
import { REACTIONS } from '../../shared/comments';
import { inUse } from '../lib/active';
import { announceContentVersion } from '../lib/live';
import { getCaracasDateKey } from '../lib/dates';
import { linkTo } from '../lib/links';
import { fetchIn } from '../lib/net';
import { Emoji } from './Emoji';
import { ReactionBar } from './Reactions';

const SEEN_KEY = 'novedades-vistas';
const MINE_KEY = 'novedades-reacciones';

const timeFormat = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', hour: 'numeric', minute: '2-digit', hour12: true });
const dayFormat = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', weekday: 'long', day: 'numeric', month: 'long' });
const dayYearFormat = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', day: 'numeric', month: 'long', year: 'numeric' });

const dayKey = (ms: number) => getCaracasDateKey(new Date(ms));

function dayLabel(key: string, today: string, ms: number) {
  if (key === today) return 'Hoy';
  const yesterday = getCaracasDateKey(new Date(Date.parse(`${today}T12:00:00-04:00`) - 86_400_000));
  if (key === yesterday) return 'Ayer';
  const label = key.slice(0, 4) === today.slice(0, 4) ? dayFormat.format(ms) : dayYearFormat.format(ms);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Texto del aviso: *negrita*, [texto](https://...) y enlaces sueltos. Nunca se interpreta como HTML.
export function NewsText({ text }: { text: string }) {
  return (
    <>
      {parseNews(text).map((part, i) => {
        if (part.kind === 'bold')
          return (
            <strong key={i} className="font-bold text-ink">
              {part.text}
            </strong>
          );
        if (part.kind === 'link') {
          return (
            <a
              key={i}
              {...linkTo(part.href)}
              className="font-bold text-brand-700 underline decoration-brand-700/30 underline-offset-2 [overflow-wrap:anywhere] hover:decoration-brand-700"
            >
              {part.text}
            </a>
          );
        }
        return <span key={i}>{part.text}</span>;
      })}
    </>
  );
}

export interface BubblePhoto {
  src: string;
  w: number;
  h: number;
  alt: string;
}

export const photosOf = (images: NewsImage[] = []): BubblePhoto[] =>
  images.map((img, i) => ({ src: newsImageUrl(img.id), w: img.w, h: img.h, alt: img.alt || `Foto ${i + 1} del aviso` }));

// Vista ampliada de una foto. <dialog> ya maneja Escape y el foco.
function PhotoViewer({
  photos,
  index,
  onClose,
  onMove,
}: {
  photos: BubblePhoto[];
  index: number;
  onClose: () => void;
  onMove: (i: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const photo = photos[index];
  const many = photos.length > 1;
  const onKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (!many) return;
    if (e.key === 'ArrowRight') onMove((index + 1) % photos.length);
    if (e.key === 'ArrowLeft') onMove((index - 1 + photos.length) % photos.length);
  };
  // Deslizar con el dedo a un lado o al otro pasa de foto.
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false); // un deslizamiento no debe contar como toque para cerrar
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onKeyDown={onKey}
      onPointerDown={e => {
        start.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={e => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        const dx = e.clientX - from.x;
        swiped.current = Math.abs(dx) > 10 || Math.abs(e.clientY - from.y) > 10;
        if (!many) return;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - from.y) * 1.5) {
          onMove(dx < 0 ? (index + 1) % photos.length : (index - 1 + photos.length) % photos.length);
        }
      }}
      onClick={e => {
        if (e.target === e.currentTarget && !swiped.current) ref.current?.close();
        swiped.current = false;
      }}
      aria-label={photo.alt}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 [touch-action:pan-y_pinch-zoom] backdrop:bg-slate-950/90"
    >
      <div className="pointer-events-none flex h-full w-full items-center justify-center p-3 sm:p-10">
        <img
          src={photo.src}
          alt={photo.alt}
          width={photo.w}
          height={photo.h}
          className="pointer-events-auto max-h-full max-w-full rounded-lg object-contain"
        />
      </div>
      <button
        type="button"
        onClick={() => ref.current?.close()}
        aria-label="Cerrar foto"
        className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/75 text-white shadow-lg ring-1 ring-white/30 backdrop-blur-sm hover:bg-slate-950/90"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      {many && (
        <>
          <button
            type="button"
            onClick={() => onMove((index - 1 + photos.length) % photos.length)}
            aria-label="Foto anterior"
            className="fixed left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/75 text-white shadow-lg ring-1 ring-white/30 backdrop-blur-sm hover:bg-slate-950/90"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onMove((index + 1) % photos.length)}
            aria-label="Foto siguiente"
            className="fixed right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/75 text-white shadow-lg ring-1 ring-white/30 backdrop-blur-sm hover:bg-slate-950/90"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] text-center">
            <span className="rounded-full bg-slate-950/75 px-3 py-1 text-sm font-bold tabular-nums text-white ring-1 ring-white/30">
              {index + 1} de {photos.length}
            </span>
          </p>
        </>
      )}
    </dialog>
  );
}

// Cuadrícula de fotos: 1 a lo ancho, 2 lado a lado, 3 con una grande, 4 en 2x2.
function PhotoGrid({ photos }: { photos: BubblePhoto[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const single = photos.length === 1;
  return (
    <>
      <div className={`grid gap-1 overflow-hidden rounded-xl ${single ? '' : 'grid-cols-2'}`}>
        {photos.map((photo, i) => (
          <button
            key={photo.src}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Ver en grande: ${photo.alt}`}
            data-m="Ver foto en grande"
            className={`group relative block overflow-hidden bg-slate-100 ${photos.length === 3 && i === 0 ? 'row-span-2' : ''}`}
            style={
              single
                ? { aspectRatio: `${photo.w} / ${photo.h}`, maxHeight: '28rem', width: '100%' }
                : { aspectRatio: photos.length === 3 && i === 0 ? '1 / 2' : '1 / 1' }
            }
          >
            <img
              src={photo.src}
              alt=""
              width={photo.w}
              height={photo.h}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
          </button>
        ))}
      </div>
      {open !== null && <PhotoViewer photos={photos} index={open} onClose={() => setOpen(null)} onMove={setOpen} />}
    </>
  );
}

function VideoCard({ body }: { body: string }) {
  const video = videoLink(body);
  if (!video) return null;
  return (
    <a
      href={video.href}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-2 flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-200 hover:ring-blue-300"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
        <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">Ver video</span>
        <span className="block text-xs text-slate-500">Se abre en {video.host}</span>
      </span>
    </a>
  );
}

export function NewsBubble({
  post,
  photos,
  fresh = false,
  children,
}: {
  post: Pick<NewsPost, 'body' | 'createdAt' | 'editedAt' | 'pinned'> & { images?: NewsImage[]; reactions?: Record<string, number> };
  photos?: BubblePhoto[];
  fresh?: boolean;
  children?: ReactNode; // barra para reaccionar; en el panel solo se ven los números
}) {
  const shown = photos ?? photosOf(post.images);
  return (
    <article
      className={`relative rounded-2xl rounded-tl-md bg-white shadow-[0_1px_2px_rgba(15,34,58,0.06)] ring-1 ${fresh ? 'ring-blue-300' : 'ring-slate-200'}`}
    >
      {post.pinned && (
        <p className="inline-flex items-center gap-1 px-4 pt-3 text-xs font-bold text-amber-800">
          <Pin className="h-3.5 w-3.5" aria-hidden="true" /> Fijado
        </p>
      )}
      {shown.length > 0 && (
        <div className={`px-1.5 pt-1.5`}>
          <PhotoGrid photos={shown} />
        </div>
      )}
      <div className={`px-4 pb-2 ${shown.length || post.pinned ? 'pt-2' : 'pt-3'}`}>
        {post.body && (
          <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed text-slate-800 [overflow-wrap:anywhere]">
            <NewsText text={post.body} />
          </p>
        )}
        <VideoCard body={post.body} />
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {children ??
            REACTIONS.filter(emoji => post.reactions?.[emoji]).map(emoji => (
              <span
                key={emoji}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs tabular-nums text-slate-700"
              >
                <Emoji char={emoji} className="h-4 w-4" /> {post.reactions?.[emoji]}
              </span>
            ))}
          <p className="ml-auto flex gap-1.5 text-xs tabular-nums text-slate-500">
            {post.editedAt && <span>editado</span>}
            <time dateTime={new Date(post.createdAt).toISOString()}>{timeFormat.format(post.createdAt)}</time>
          </p>
        </div>
      </div>
    </article>
  );
}

// Datos

export interface NewsState {
  page: NewsPage | null;
  error: boolean;
  loading: boolean;
  unread: number;
  reload: () => void;
  loadMore: () => void;
  markSeen: () => void;
  seenBefore: number; // último aviso visto antes de abrir la pestaña
  mine: Record<string, string>; // con qué reaccionó esta persona a cada aviso
  setReaction: (postId: number, reactions: Record<string, number>, mine: string | null) => void;
}

const readSeen = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
};

// La propia reacción se recuerda en el navegador: así la lista de avisos es la misma para todos y no
// hay que consultar la base por cada visita. El servidor igual lleva la cuenta de una por persona.
const readMine = (): Record<string, string> => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MINE_KEY) ?? '{}');
    return saved && typeof saved === 'object' ? (saved as Record<string, string>) : {};
  } catch {
    return {};
  }
};

// Se carga al abrir el sitio para poder mostrar cuántos avisos nuevos hay en la pestaña.
const SYNC_EVERY = 30_000;
// Canal entre pestañas del mismo navegador: el panel lo usa para avisar que cambió algo.
export const NEWS_CHANNEL = 'cronograma-novedades';

async function getNews(cursor?: number): Promise<NewsPage> {
  const res = await fetchIn(`/api/news${cursor ? `?antes=${cursor}` : ''}`, { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  const page = (await res.json()) as NewsPage;
  if (page.contentVersion) announceContentVersion(page.contentVersion);
  return page;
}

export function useNews(): NewsState {
  const [page, setPage] = useState<NewsPage | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  const [seenBefore, setSeenBefore] = useState(seen);
  const [mine, setMine] = useState(readMine);

  const setReaction = useCallback((postId: number, reactions: Record<string, number>, chosen: string | null) => {
    const patch = (list: NewsPost[]) => list.map(p => (p.id === postId ? { ...p, reactions } : p));
    setPage(prev => prev && { ...prev, pinned: patch(prev.pinned), posts: patch(prev.posts) });
    const next = readMine();
    if (chosen) next[postId] = chosen;
    else delete next[postId];
    setMine(next);
    try {
      localStorage.setItem(MINE_KEY, JSON.stringify(next));
    } catch {
      // Sin almacenamiento local, solo deja de marcarse cuál es la propia.
    }
  }, []);

  const fetchPage = useCallback(async (cursor?: number) => {
    setLoading(true);
    setError(false);
    try {
      const data = await getNews(cursor);
      setPage(prev => (cursor && prev ? { ...data, pinned: prev.pinned, posts: [...prev.posts, ...data.posts] } : data));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Actualización silenciosa: trae la primera página y conserva las más viejas que ya se habían cargado.
  // Así se ven al momento los avisos nuevos, los editados, los fijados y los borrados, sin recargar.
  const lastSync = useRef(0);
  // Si el servidor falla varias veces seguidas, se pregunta cada vez menos para no cargarlo más.
  const failures = useRef(0);
  const sync = useCallback(async () => {
    lastSync.current = Date.now();
    try {
      const first = await getNews();
      failures.current = 0;
      setError(false);
      setPage(prev => {
        if (!prev) return first;
        const oldest = first.posts[first.posts.length - 1]?.createdAt ?? 0;
        const fresh = new Set([...first.pinned, ...first.posts].map(p => p.id));
        const older = first.nextCursor ? prev.posts.filter(p => !fresh.has(p.id) && p.createdAt < oldest) : [];
        return { ...first, posts: [...first.posts, ...older], nextCursor: older.length > 0 ? prev.nextCursor : first.nextCursor };
      });
    } catch {
      // Sin conexión: se intenta de nuevo más tarde.
      failures.current = Math.min(failures.current + 1, 4);
    }
  }, []);

  useEffect(() => {
    void fetchPage();
    lastSync.current = Date.now();
  }, [fetchPage]);

  // Mientras alguien usa la página, revisa cada 30 segundos; al volver a la pestaña, revisa en seguida.
  // Si el panel está abierto en este mismo navegador, avisa al instante de cada cambio.
  useEffect(() => {
    const timer = setInterval(() => {
      // El margen de un segundo es porque el reloj del navegador no es exacto.
      if (inUse() && Date.now() - lastSync.current > SYNC_EVERY * 2 ** failures.current - 1000) void sync();
    }, SYNC_EVERY);
    const onVisibility = () => {
      if (!document.hidden && Date.now() - lastSync.current > 30_000) void sync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(NEWS_CHANNEL);
      channel.onmessage = () => void sync();
    } catch {
      // Navegadores viejos: queda la revisión periódica.
    }
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
      channel?.close();
    };
  }, [sync]);

  const all = page ? [...page.pinned, ...page.posts] : [];
  const unread = all.filter(p => p.id > seen).length;

  const markSeen = useCallback(() => {
    if (!page || page.latestId <= seen) return;
    setSeenBefore(seen);
    setSeen(page.latestId);
    try {
      localStorage.setItem(SEEN_KEY, String(page.latestId));
    } catch {
      // Sin almacenamiento local, el aviso de nuevas vuelve a salir.
    }
  }, [page, seen]);

  return {
    page,
    error,
    loading,
    unread,
    seenBefore,
    mine,
    setReaction,
    markSeen,
    reload: () => void fetchPage(),
    loadMore: () => {
      if (page?.nextCursor) void fetchPage(page.nextCursor);
    },
  };
}

// Vista

export function News({ news, today }: { news: NewsState; today: string }) {
  const { page, error, loading, markSeen, seenBefore } = news;

  useEffect(() => {
    markSeen();
  }, [markSeen]);

  const bubble = (post: NewsPost) => (
    <NewsBubble key={post.id} post={post} fresh={post.id > seenBefore}>
      <ReactionBar
        url={`/api/news/${post.id}/reaction`}
        reactions={post.reactions ?? {}}
        mine={news.mine[post.id] ?? null}
        onChange={(reactions, mine) => news.setReaction(post.id, reactions, mine)}
      />
    </NewsBubble>
  );

  const groups: { key: string; label: string; posts: NewsPost[] }[] = [];
  for (const post of page?.posts ?? []) {
    const key = dayKey(post.createdAt);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.posts.push(post);
    else groups.push({ key, label: dayLabel(key, today, post.createdAt), posts: [post] });
  }

  return (
    <section aria-labelledby="novedades-titulo" className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center gap-3.5 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-800 text-white">
          <Megaphone className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="novedades-titulo" className="text-lg font-extrabold tracking-tight text-ink">
            Novedades
          </h2>
        </div>
      </div>

      {!page && !error && (
        <div className="space-y-3" aria-busy="true" aria-label="Cargando novedades">
          {[0, 1, 2].map(i => (
            <div key={i} className="h-24 animate-pulse rounded-2xl rounded-tl-md bg-white ring-1 ring-slate-200" />
          ))}
        </div>
      )}

      {error && !page && (
        <div className="rounded-2xl bg-white p-6 text-center ring-1 ring-slate-200">
          <p className="text-sm text-slate-700">No se pudieron cargar las novedades. Revisa tu conexión.</p>
          <button
            type="button"
            onClick={news.reload}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white hover:bg-brand-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Intentar de nuevo
          </button>
        </div>
      )}

      {page && page.pinned.length === 0 && page.posts.length === 0 && (
        <div className="rounded-2xl bg-white px-6 py-10 text-center ring-1 ring-slate-200">
          <Megaphone className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-ink">Todavía no hay novedades.</p>
        </div>
      )}

      {page && page.pinned.length > 0 && <div className="mb-6 space-y-3">{page.pinned.map(bubble)}</div>}

      {groups.map(group => (
        <div key={group.key} className="mb-6">
          <h3 className="mb-3 flex justify-center">
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-200">{group.label}</span>
          </h3>
          <ol className="space-y-3">
            {group.posts.map(post => (
              <li key={post.id}>{bubble(post)}</li>
            ))}
          </ol>
        </div>
      ))}

      {page?.nextCursor && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={news.loadMore}
            disabled={loading}
            className="min-h-11 rounded-xl bg-white px-4 text-sm font-bold text-brand-700 ring-1 ring-inset ring-slate-200 hover:ring-blue-300 disabled:opacity-60"
          >
            {loading ? 'Cargando' : 'Ver avisos anteriores'}
          </button>
        </div>
      )}
    </section>
  );
}
