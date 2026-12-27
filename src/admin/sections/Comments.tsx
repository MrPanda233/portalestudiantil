// Moderación de comentarios y ajustes (abrir o cerrar, límite de reportes). Se aplica al momento.
import { useCallback, useEffect, useRef, useState } from 'react';
import { EyeOff, Flag, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import type { AdminComment, AdminCommentsPage, AdminSettings, CommentFilter } from '../../../shared/admin';
import { api, dateTime } from '../api';
import { Badge, Button, Check, Empty, NumberField, Panel, SectionTitle, Segmented, useDraft } from '../ui';

const FILTERS: { id: CommentFilter; label: string }[] = [
  { id: 'reportados', label: 'Con reportes' },
  { id: 'todos', label: 'Todos' },
  { id: 'ocultos', label: 'Ocultos' },
  { id: 'eliminados', label: 'Eliminados' },
];

const STATUS: Record<AdminComment['status'], { label: string; tone: 'green' | 'amber' | 'slate' }> = {
  visible: { label: 'Visible', tone: 'green' },
  hidden: { label: 'Oculto', tone: 'amber' },
  deleted: { label: 'Eliminado', tone: 'slate' },
};

function Settings({ onError }: { onError: (err: unknown) => void }) {
  const { notify } = useDraft();
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [form, setForm] = useState<AdminSettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AdminSettings>('settings')
      .then(s => {
        setSettings(s);
        setForm(s);
      })
      .catch(onError);
  }, [onError]);

  if (!form || !settings) return <div className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />;
  const changed = form.commentsOpen !== settings.commentsOpen || form.reportLimit !== settings.reportLimit;

  const save = async () => {
    setBusy(true);
    try {
      const next = await api<AdminSettings>('settings', { method: 'PUT', body: form });
      setSettings(next);
      setForm(next);
      notify('Ajustes de comentarios guardados.');
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Ajustes" description="Se guardan aparte, con el botón de aquí.">
      <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
        <Check
          label="Comentarios abiertos"
          hint="Cerrados se pueden leer, pero no publicar ni reaccionar."
          checked={form.commentsOpen}
          onChange={v => setForm({ ...form, commentsOpen: v })}
        />
        <NumberField
          label="Reportes para ocultar un comentario solo"
          value={form.reportLimit}
          min={1}
          max={50}
          onChange={v => setForm({ ...form, reportLimit: v })}
          hint="Cada conexión (IP) cuenta una sola vez."
        />
      </div>
      <Button
        className="mt-4"
        tone="primary"
        busy={busy}
        disabled={!changed || !Number.isInteger(form.reportLimit)}
        onClick={() => void save()}
      >
        Guardar ajustes
      </Button>
    </Panel>
  );
}

export default function Comments({ onError }: { onError: (err: unknown) => void }) {
  const { notify } = useDraft();
  const [filter, setFilter] = useState<CommentFilter>('reportados');
  const [page, setPage] = useState<AdminCommentsPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Al entrar se ven primero los reportados; si no hay ninguno, se pasa a todos.
  const opening = useRef(true);

  const load = useCallback(
    async (cursor?: number) => {
      setLoading(true);
      try {
        const data = await api<AdminCommentsPage>(`comments?filtro=${filter}${cursor ? `&cursor=${cursor}` : ''}`);
        const nothingReported = opening.current && filter === 'reportados' && data.counts.reportados === 0;
        opening.current = false;
        if (nothingReported) {
          setFilter('todos');
          return;
        }
        setPage(prev => (cursor && prev ? { ...data, comments: [...prev.comments, ...data.comments] } : data));
      } catch (err) {
        onError(err);
      } finally {
        setLoading(false);
      }
    },
    [filter, onError],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (c: AdminComment, action: 'ocultar' | 'restaurar' | 'eliminar' | 'descartar-reportes', done: string) => {
    setWorking(c.id);
    setConfirmDelete(null);
    try {
      await api(`comments/${encodeURIComponent(c.id)}/${action}`, { method: 'POST' });
      notify(done);
      await load();
    } catch (err) {
      onError(err);
    } finally {
      setWorking(null);
    }
  };

  return (
    <>
      <SectionTitle
        title="Comentarios"
        description="Lo que ocultas se puede volver a mostrar. Lo eliminado no se recupera."
        actions={
          <Button Icon={RefreshCw} busy={loading} onClick={() => void load()}>
            Actualizar
          </Button>
        }
      />
      <div className="space-y-5">
        <Settings onError={onError} />
        <Panel>
          <Segmented
            label="Filtrar comentarios"
            className="mb-4"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map(f => ({ id: f.id, label: f.label, count: page?.counts[f.id] ?? '' }))}
          />

          {!page ? (
            <div className="space-y-2">
              {[0, 1, 2].map(i => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : page.comments.length === 0 ? (
            <Empty>{filter === 'reportados' ? 'No hay comentarios reportados.' : 'No hay comentarios aquí.'}</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {page.comments.map(c => {
                const busy = working === c.id;
                return (
                  <li key={c.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-ink">
                        {c.nick}
                        {c.seq > 1 ? ` ${c.seq}` : ''}
                      </span>
                      <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                      {c.reports > 0 && (
                        <Badge tone="red">
                          <Flag className="h-3 w-3" aria-hidden="true" /> {c.reports} {c.reports === 1 ? 'reporte' : 'reportes'}
                        </Badge>
                      )}
                      {c.parentId && <Badge>Respuesta</Badge>}
                      <span className="text-xs text-slate-500">
                        {dateTime(c.createdAt)}
                        {c.editedAt ? ', editado' : ''}
                      </span>
                    </div>
                    <p className="mt-1 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-800 [overflow-wrap:anywhere]">
                      {c.status === 'deleted' ? <em className="text-slate-500">Texto eliminado.</em> : c.body}
                    </p>
                    {c.status !== 'deleted' && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {c.status === 'visible' && (
                          <Button small Icon={EyeOff} busy={busy} onClick={() => void act(c, 'ocultar', 'Comentario oculto.')}>
                            Ocultar
                          </Button>
                        )}
                        {c.status === 'hidden' && (
                          <Button
                            small
                            Icon={RotateCcw}
                            busy={busy}
                            onClick={() => void act(c, 'restaurar', 'Comentario visible otra vez.')}
                          >
                            Restaurar
                          </Button>
                        )}
                        {c.status === 'visible' && c.reports > 0 && (
                          <Button small tone="ghost" busy={busy} onClick={() => void act(c, 'descartar-reportes', 'Reportes descartados.')}>
                            Descartar reportes
                          </Button>
                        )}
                        {confirmDelete === c.id ? (
                          <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-red-50 px-2 py-1 ring-1 ring-inset ring-red-200">
                            <span className="text-xs font-bold text-red-900">Se borra el texto para siempre.</span>
                            <Button small tone="danger" busy={busy} onClick={() => void act(c, 'eliminar', 'Comentario eliminado.')}>
                              Eliminar
                            </Button>
                            <Button small tone="ghost" onClick={() => setConfirmDelete(null)}>
                              Cancelar
                            </Button>
                          </span>
                        ) : (
                          <Button
                            small
                            tone="ghost"
                            Icon={Trash2}
                            className="text-red-700 hover:bg-red-50"
                            onClick={() => setConfirmDelete(c.id)}
                          >
                            Eliminar
                          </Button>
                        )}
                      </div>
                    )}
                    {c.replies > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        {c.replies} {c.replies === 1 ? 'respuesta visible' : 'respuestas visibles'}.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {page?.nextCursor && (
            <Button className="mt-3" busy={loading} onClick={() => void load(page.nextCursor!)}>
              Ver más
            </Button>
          )}
        </Panel>
      </div>
    </>
  );
}
