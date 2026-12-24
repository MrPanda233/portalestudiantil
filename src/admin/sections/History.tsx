// Versiones guardadas del contenido (se puede volver a cualquiera) y registro de actividad.
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { HistoryEntry, LogEntry } from '../../../shared/admin';
import type { SiteContent } from '../../../shared/content';
import { api, dateTime } from '../api';
import { Badge, Button, Empty, Panel, SectionTitle, useDraft } from '../ui';

const SHOWN = 5; // cuántas se ven antes de tocar "Ver anteriores"

// Botón para desplegar u ocultar las entradas más viejas de una lista.
function MoreToggle({ open, hidden, onToggle }: { open: boolean; hidden: number; onToggle: () => void }) {
  if (hidden <= 0) return null;
  return (
    <Button
      className="mt-2 w-full justify-center"
      tone="ghost"
      Icon={open ? ChevronUp : ChevronDown}
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? 'Ver menos' : `Ver ${hidden} anteriores`}
    </Button>
  );
}

export default function History({
  dirty,
  currentVersion,
  onRestored,
  onError,
}: {
  dirty: boolean;
  currentVersion: number;
  onRestored: (content: SiteContent) => void;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [activity, setActivity] = useState<LogEntry[] | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [allVersions, setAllVersions] = useState(false);
  const [allActivity, setAllActivity] = useState(false);

  const load = useCallback(() => {
    api<{ history: HistoryEntry[] }>('history')
      .then(r => setHistory(r.history))
      .catch(onError);
    api<{ activity: LogEntry[] }>('activity')
      .then(r => setActivity(r.activity))
      .catch(onError);
  }, [onError]);

  useEffect(load, [load]);

  const restore = async (version: number) => {
    setBusy(true);
    try {
      const { content } = await api<{ content: SiteContent }>(`history/${version}/restore`, { method: 'POST' });
      onRestored(content);
      notify(`Listo. El sitio volvió a la versión ${version}.`);
      setAsking(null);
      load();
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SectionTitle
        title="Historial"
        description="Cada vez que guardas queda una versión. Si vuelves a una vieja, la de ahora no se pierde."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Versiones del contenido">
          {!history ? (
            <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
          ) : history.length === 0 ? (
            <Empty>Aún no hay versiones. La primera se crea al guardar cambios.</Empty>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {(allVersions ? history : history.slice(0, SHOWN)).map(h => (
                  <li key={h.version} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                        Versión {h.version}
                        {h.version === currentVersion && <Badge tone="green">En el sitio</Badge>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {dateTime(h.savedAt)}, {h.savedBy}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-700">{h.summary}</p>
                    </div>
                    {h.version !== currentVersion &&
                      (asking === h.version ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-amber-50 px-2 py-1 ring-1 ring-inset ring-amber-200">
                          <span className="text-xs font-bold text-amber-900">
                            {dirty ? 'Perderás los cambios sin guardar.' : '¿Volver a esta versión?'}
                          </span>
                          <Button small tone="primary" busy={busy} onClick={() => void restore(h.version)}>
                            Restaurar
                          </Button>
                          <Button small tone="ghost" onClick={() => setAsking(null)}>
                            Cancelar
                          </Button>
                        </span>
                      ) : (
                        <Button small Icon={RotateCcw} onClick={() => setAsking(h.version)}>
                          Restaurar
                        </Button>
                      ))}
                  </li>
                ))}
              </ul>
              <MoreToggle open={allVersions} hidden={history.length - SHOWN} onToggle={() => setAllVersions(v => !v)} />
            </>
          )}
        </Panel>

        <Panel title="Actividad">
          {!activity ? (
            <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
          ) : activity.length === 0 ? (
            <Empty>Sin actividad todavía.</Empty>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {(allActivity ? activity : activity.slice(0, SHOWN)).map((a, i) => (
                  <li key={i} className="py-2.5 text-sm">
                    <p className="text-slate-800">
                      <span className="font-bold">{a.who}</span>: {a.action}
                    </p>
                    {a.detail && <p className="text-xs text-slate-600">{a.detail}</p>}
                    <p className="text-xs text-slate-500">{dateTime(a.at)}</p>
                  </li>
                ))}
              </ul>
              <MoreToggle open={allActivity} hidden={activity.length - SHOWN} onToggle={() => setAllActivity(v => !v)} />
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
