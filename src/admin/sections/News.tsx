// Novedades: publicar, editar, fijar y borrar avisos con fotos. Se aplica al momento, sin el botón Guardar cambios.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Pencil, Pin, PinOff, Send, X } from 'lucide-react';
import {
  NEWS_ALT_MAX,
  NEWS_IMAGES_MAX,
  NEWS_MAX,
  NEWS_PINNED_MAX,
  cleanNewsBody,
  newsImageUrl,
  type NewsPage,
  type NewsPost,
} from '../../../shared/news';
import { NEWS_CHANNEL, NewsBubble, type BubblePhoto } from '../../components/News';
import { ApiError, api, dateTime } from '../api';
import { uploadPhoto } from '../photos';
import { Button, Check, DeleteButton, Empty, LongText, Panel, SectionTitle, inputClass, useDraft } from '../ui';

const FORMAT_HINT = (
  <>
    Escribe <code className="rounded bg-slate-100 px-1">*así*</code> para negrita. Los enlaces que empiezan por https:// se vuelven tocables
    solos; para ponerles nombre usa <code className="rounded bg-slate-100 px-1">[texto](https://...)</code>. Un enlace de YouTube o Drive
    sale como video.
  </>
);

// Fotos

interface Pic {
  key: string;
  src: string; // vista previa local o la foto ya publicada
  w: number;
  h: number;
  alt: string;
  id?: number; // existe cuando ya subió
  error?: string;
}

const picsOf = (post: NewsPost): Pic[] =>
  post.images.map(img => ({ key: `s${img.id}`, src: newsImageUrl(img.id), w: img.w, h: img.h, alt: img.alt, id: img.id }));

const bubblePhotos = (pics: Pic[]): BubblePhoto[] =>
  pics.filter(p => !p.error).map((p, i) => ({ src: p.src, w: p.w || 4, h: p.h || 3, alt: p.alt || `Foto ${i + 1} del aviso` }));

function usePics(initial: Pic[] = []) {
  const [pics, setPics] = useState<Pic[]>(initial);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);

  const add = (files: FileList | null) => {
    if (!files) return;
    const room = NEWS_IMAGES_MAX - pics.length;
    const chosen = [...files].slice(0, Math.max(0, room));
    for (const file of chosen) {
      const key = `n${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
      const src = URL.createObjectURL(file);
      urls.current.push(src);
      setPics(list => [...list, { key, src, w: 0, h: 0, alt: '' }]);
      uploadPhoto(file)
        .then(img => setPics(list => list.map(p => (p.key === key ? { ...p, id: img.id, w: img.w, h: img.h } : p))))
        .catch(err =>
          setPics(list => list.map(p => (p.key === key ? { ...p, error: err instanceof Error ? err.message : 'No se pudo subir.' } : p))),
        );
    }
  };
  const remove = (key: string) => setPics(list => list.filter(p => p.key !== key));
  const setAlt = (key: string, alt: string) => setPics(list => list.map(p => (p.key === key ? { ...p, alt } : p)));
  const moveTo = (from: number, to: number) =>
    setPics(list => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  const uploading = pics.some(p => !p.id && !p.error);
  const ready = pics.filter(p => p.id).map(p => ({ id: p.id!, alt: p.alt.trim() }));
  return { pics, setPics, add, remove, setAlt, moveTo, uploading, ready, failed: pics.some(p => p.error) };
}

type PicsApi = ReturnType<typeof usePics>;

function PhotoPicker({ pics: api, label }: { pics: PicsApi; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { pics } = api;
  const full = pics.length >= NEWS_IMAGES_MAX;
  return (
    <div>
      <p className="mb-1 text-sm font-bold text-slate-800">{label}</p>
      <p className="mb-2 text-xs text-slate-500">
        Hasta {NEWS_IMAGES_MAX}. Se achican solas antes de subir. La descripción la leen quienes usan lector de pantalla.
      </p>
      {pics.length > 0 && (
        <ul className="mb-3 grid gap-3 sm:grid-cols-2">
          {pics.map((p, i) => (
            <li key={p.key} className="flex gap-3 rounded-xl bg-slate-50 p-2 ring-1 ring-inset ring-slate-200">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                <img src={p.src} alt="" className={`h-full w-full object-cover ${p.id ? '' : 'opacity-60'}`} />
                {!p.id && !p.error && (
                  <span className="absolute inset-0 flex items-center justify-center" role="status">
                    <Loader2 className="h-5 w-5 animate-spin text-white drop-shadow" aria-hidden="true" />
                    <span className="sr-only">Subiendo foto</span>
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                {p.error ? (
                  <p role="alert" className="text-xs font-bold text-red-800">
                    {p.error}
                  </p>
                ) : (
                  <input
                    value={p.alt}
                    onChange={e => api.setAlt(p.key, e.target.value)}
                    maxLength={NEWS_ALT_MAX}
                    placeholder="Describe la foto (opcional)"
                    aria-label={`Descripción de la foto ${i + 1}`}
                    className={`${inputClass} min-h-10 text-sm`}
                  />
                )}
                <div className="mt-1.5 flex items-center gap-1">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => api.moveTo(i, i - 1)}
                    aria-label="Mover antes"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white disabled:opacity-30"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={i === pics.length - 1}
                    onClick={() => api.moveTo(i, i + 1)}
                    aria-label="Mover después"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white disabled:opacity-30"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => api.remove(p.key)}
                    className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Quitar
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={e => {
          api.add(e.target.files);
          e.target.value = '';
        }}
      />
      <Button Icon={ImagePlus} disabled={full} onClick={() => input.current?.click()}>
        {full ? `Máximo ${NEWS_IMAGES_MAX} fotos` : pics.length ? 'Agregar más fotos' : 'Agregar fotos'}
      </Button>
    </div>
  );
}

const pendingReason = (pics: PicsApi) =>
  pics.uploading ? 'Espera a que terminen de subir las fotos.' : pics.failed ? 'Quita las fotos que no se pudieron subir.' : '';

// Publicar

function Composer({
  pinnedCount,
  onPublished,
  onError,
}: {
  pinnedCount: number;
  onPublished: () => void;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pics = usePics();
  const canPin = pinnedCount < NEWS_PINNED_MAX;
  const waiting = pendingReason(pics);
  const hasContent = Boolean(body.trim()) || pics.ready.length > 0;

  const publish = async (e: FormEvent) => {
    e.preventDefault();
    if (waiting) {
      setError(waiting);
      return;
    }
    const clean = cleanNewsBody(body, pics.ready.length > 0);
    if ('error' in clean) {
      setError(clean.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('news', { method: 'POST', body: { body: clean.body, pinned, images: pics.ready } });
      setBody('');
      setPinned(false);
      pics.setPics([]);
      notify('Aviso publicado. Ya lo ven todos.');
      onPublished();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setError(err.message);
      else onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Publicar un aviso" description="Sale al momento en la pestaña Novedades.">
      <form onSubmit={publish} className="space-y-4">
        <LongText
          label="Aviso"
          value={body}
          onChange={setBody}
          rows={5}
          maxLength={NEWS_MAX}
          placeholder="Ej.: *Recordatorio:* el TSP de 116 se publica el lunes. Revisa el calendario en https://..."
          hint={
            <>
              {FORMAT_HINT}{' '}
              <span className="tabular-nums">
                {body.length}/{NEWS_MAX}
              </span>
            </>
          }
        />
        <PhotoPicker pics={pics} label="Fotos" />
        <Check
          label="Fijar arriba"
          hint={canPin ? 'Queda primero hasta que lo desfijes.' : `Ya hay ${NEWS_PINNED_MAX} fijados. Desfija uno para fijar otro.`}
          checked={pinned}
          disabled={!canPin}
          onChange={setPinned}
        />
        {hasContent && (
          <div>
            <p className="mb-2 text-sm font-bold text-slate-800">Así se verá</p>
            <div className="rounded-2xl bg-canvas p-3 ring-1 ring-inset ring-slate-200">
              <NewsBubble post={{ body: body.trim(), createdAt: Date.now(), editedAt: null, pinned }} photos={bubblePhotos(pics.pics)} />
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800 ring-1 ring-inset ring-red-200">
            {error}
          </p>
        )}
        <Button type="submit" tone="primary" Icon={Send} busy={busy || pics.uploading} disabled={!hasContent}>
          {pics.uploading ? 'Subiendo fotos' : 'Publicar'}
        </Button>
      </form>
    </Panel>
  );
}

// Avisos publicados

function PostRow({
  post,
  pinnedCount,
  onChanged,
  onError,
}: {
  post: NewsPost;
  pinnedCount: number;
  onChanged: () => void;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(post.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pics = usePics(picsOf(post));

  const save = async (next: { body: string; pinned: boolean; images?: { id: number; alt: string }[] }, done: string) => {
    const clean = cleanNewsBody(next.body, (next.images ?? post.images).length > 0);
    if ('error' in clean) {
      setError(clean.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`news/${post.id}`, {
        method: 'PUT',
        body: { body: clean.body, pinned: next.pinned, ...(next.images ? { images: next.images } : {}) },
      });
      notify(done);
      setEditing(false);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setError(err.message);
      else onError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api(`news/${post.id}/eliminar`, { method: 'POST' });
      notify('Aviso eliminado.');
      onChanged();
    } catch (err) {
      onError(err);
      setBusy(false);
    }
  };

  const cancel = () => {
    setEditing(false);
    setBody(post.body);
    pics.setPics(picsOf(post));
    setError('');
  };

  const waiting = pendingReason(pics);
  const sameImages = JSON.stringify(pics.ready) === JSON.stringify(post.images.map(i => ({ id: i.id, alt: i.alt })));
  const unchanged = body.trim() === post.body && sameImages;
  const pinBlocked = !post.pinned && pinnedCount >= NEWS_PINNED_MAX;
  return (
    <li className="py-4">
      {editing ? (
        <div className="space-y-4">
          <LongText
            label="Editar aviso"
            value={body}
            onChange={setBody}
            rows={5}
            maxLength={NEWS_MAX}
            hint={
              <>
                {FORMAT_HINT}{' '}
                <span className="tabular-nums">
                  {body.length}/{NEWS_MAX}
                </span>
              </>
            }
          />
          <PhotoPicker pics={pics} label="Fotos del aviso" />
          {(error || waiting) && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800 ring-1 ring-inset ring-red-200">
              {error || waiting}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              tone="primary"
              busy={busy || pics.uploading}
              disabled={unchanged || Boolean(waiting) || (!body.trim() && pics.ready.length === 0)}
              onClick={() => void save({ body, pinned: post.pinned, images: pics.ready }, 'Aviso actualizado.')}
            >
              Guardar
            </Button>
            <Button tone="ghost" onClick={cancel}>
              Cancelar
            </Button>
          </div>
          <p className="text-xs text-slate-500">Al guardar, el aviso muestra la marca "editado". Las fotos que quites se borran.</p>
        </div>
      ) : (
        <>
          <NewsBubble post={post} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="mr-auto text-xs text-slate-500">
              {dateTime(post.createdAt)}
              {post.editedAt ? `, editado ${dateTime(post.editedAt)}` : ''}
            </span>
            <Button small tone="ghost" Icon={Pencil} onClick={() => setEditing(true)}>
              Editar
            </Button>
            <Button
              small
              tone="ghost"
              Icon={post.pinned ? PinOff : Pin}
              busy={busy}
              disabled={pinBlocked}
              title={pinBlocked ? `Ya hay ${NEWS_PINNED_MAX} fijados` : undefined}
              onClick={() =>
                void save({ body: post.body, pinned: !post.pinned }, post.pinned ? 'Aviso desfijado.' : 'Aviso fijado arriba.')
              }
            >
              {post.pinned ? 'Desfijar' : 'Fijar'}
            </Button>
            <DeleteButton what="este aviso" onConfirm={() => void remove()} />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm font-bold text-red-800">
              {error}
            </p>
          )}
        </>
      )}
    </li>
  );
}

export default function News({ onError }: { onError: (err: unknown) => void }) {
  const [page, setPage] = useState<NewsPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(() => {
    api<NewsPage>('news').then(setPage).catch(onError);
  }, [onError]);
  useEffect(load, [load]);

  // Después de publicar, editar, fijar o borrar: recarga la lista y avisa al sitio abierto en otras pestañas.
  const changed = useCallback(() => {
    load();
    try {
      const channel = new BroadcastChannel(NEWS_CHANNEL);
      channel.postMessage('cambio');
      channel.close();
    } catch {
      // Sin BroadcastChannel, el sitio se entera en su próxima revisión.
    }
  }, [load]);

  const more = async () => {
    if (!page?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await api<NewsPage>(`news?antes=${page.nextCursor}`);
      setPage({ ...next, pinned: page.pinned, posts: [...page.posts, ...next.posts] });
    } catch (err) {
      onError(err);
    } finally {
      setLoadingMore(false);
    }
  };

  const pinnedCount = page?.pinned.length ?? 0;
  const all = page ? [...page.pinned, ...page.posts] : [];
  return (
    <>
      <SectionTitle title="Novedades" description="Publicas texto y fotos y los estudiantes los leen. Se aplica al momento." />
      <div className="space-y-5">
        <Composer pinnedCount={pinnedCount} onPublished={changed} onError={onError} />
        <Panel
          title="Avisos publicados"
          description={page ? `${all.length}${page.nextCursor ? '+' : ''} en total, ${pinnedCount} fijados.` : undefined}
        >
          {!page ? (
            <div className="space-y-3">
              {[0, 1].map(i => (
                <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : all.length === 0 ? (
            <Empty>Todavía no has publicado avisos.</Empty>
          ) : (
            <ul className="-my-4 divide-y divide-slate-100">
              {all.map(post => (
                <PostRow
                  key={`${post.id}-${post.editedAt ?? 0}-${post.pinned}-${post.images.map(i => i.id).join('.')}`}
                  post={post}
                  pinnedCount={pinnedCount}
                  onChanged={changed}
                  onError={onError}
                />
              ))}
            </ul>
          )}
          {page?.nextCursor && (
            <Button className="mt-4" busy={loadingMore} onClick={() => void more()}>
              Ver anteriores
            </Button>
          )}
        </Panel>
      </div>
    </>
  );
}
