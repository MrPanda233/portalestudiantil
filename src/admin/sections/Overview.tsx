import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, CircleCheck, CircleAlert } from 'lucide-react';
import type { AdminStats } from '../../../shared/admin';
import { activeSubjects, autoLapsoId, shareDates, withAutoLapso } from '../../../shared/content';
import { pendingPrereqs } from '../../../shared/enroll';
import { api, relative } from '../api';
import type { SectionId } from '../AdminApp';
import { Greeting } from '../Greeting';
import { PrereqRow } from '../PrereqRow';
import { Panel, useDraft } from '../ui';

export default function Overview({
  go,
  onError,
  dirty,
  name,
}: {
  go: (id: SectionId) => void;
  onError: (err: unknown) => void;
  dirty: boolean;
  name: string;
}) {
  const { draft } = useDraft();
  const [stats, setStats] = useState<AdminStats | null>(null);

  useEffect(() => {
    api<AdminStats>('stats').then(setStats).catch(onError);
  }, [onError]);

  // Cosas por completar, calculadas del contenido.
  const noEmail = draft.advisors.filter(a => !a.email);
  // Agrupadas por carrera, por ejemplo "237: 107, 116, 327".
  const perCareer = (pick: (c: (typeof draft.careers)[number]) => string[]) =>
    draft.careers.map(c => ({ career: c.id, items: pick(c) })).filter(g => g.items.length > 0);
  const countOf = (groups: { items: string[] }[]) => groups.reduce((n, g) => n + g.items.length, 0);
  const lines = (groups: { career: string; items: string[] }[]) => (
    <>
      {groups.map(g => (
        <span key={g.career} className="block">
          <span className="font-bold text-slate-600">{g.career}:</span> {g.items.join(', ')}
        </span>
      ))}
    </>
  );
  const prereqs = pendingPrereqs(draft.careers);
  const [showPrereqs, setShowPrereqs] = useState(false);
  const sharedEvals = shareDates(draft);
  const noPlanGroups = perCareer(c =>
    activeSubjects(c)
      .filter(s => !s.plan)
      .map(s => s.code),
  );
  const noDatesGroups = perCareer(c =>
    activeSubjects(c)
      .filter(s => !sharedEvals.some(e => e.code === s.code && e.careers.includes(c.id)))
      .map(s => `${s.code} ${s.name}`),
  );
  const noPlan = { length: countOf(noPlanGroups) };
  const noDates = { length: countOf(noDatesGroups) };
  const todos: { text: string; detail?: ReactNode; section: SectionId }[] = [
    ...(noDates.length
      ? [
          {
            text: `${noDates.length} asignatura${noDates.length > 1 ? 's' : ''} del semestre en curso sin fechas`,
            detail: lines(noDatesGroups),
            section: 'cronograma' as const,
          },
        ]
      : []),
    ...(noEmail.length
      ? [
          {
            text: `${noEmail.length} asesor${noEmail.length > 1 ? 'es' : ''} sin correo`,
            detail: noEmail.map(a => a.name).join(', '),
            section: 'asesores' as const,
          },
        ]
      : []),
    ...(noPlan.length
      ? [
          {
            text: `${noPlan.length} asignatura${noPlan.length > 1 ? 's' : ''} en curso sin plan de curso`,
            detail: lines(noPlanGroups),
            section: 'carreras' as const,
          },
        ]
      : []),
    ...(!withAutoLapso(draft).lapso.end
      ? [{ text: 'Falta el último día del lapso', detail: 'Sirve para avisar cuándo terminó el semestre.', section: 'general' as const }]
      : []),
    ...(stats && stats.reported > 0
      ? [{ text: `${stats.reported} comentario${stats.reported > 1 ? 's' : ''} con reportes por revisar`, section: 'comentarios' as const }]
      : []),
  ];

  return (
    <>
      <Greeting name={name} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Por completar">
          {todos.length === 0 && prereqs.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800">
              <CircleCheck className="h-4 w-4" aria-hidden="true" /> Todo al día.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {todos.map(t => (
                <li key={t.text}>
                  <button
                    type="button"
                    onClick={() => go(t.section)}
                    className="group flex min-h-12 w-full items-start gap-3 py-3 text-left"
                  >
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink group-hover:text-brand-800">{t.text}</span>
                      {t.detail && <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{t.detail}</span>}
                    </span>
                    <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-700" aria-hidden="true" />
                  </button>
                </li>
              ))}
              {prereqs.length > 0 && (
                <li>
                  <button
                    type="button"
                    onClick={() => setShowPrereqs(v => !v)}
                    aria-expanded={showPrereqs}
                    className="group flex min-h-12 w-full items-start gap-3 py-3 text-left"
                  >
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink group-hover:text-brand-800">
                        {prereqs.length === 1 ? '1 prelación por confirmar' : `${prereqs.length} prelaciones por confirmar`}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                        Puede que estén bien. Corrige la que no, y en las demás toca «Está bien así».
                      </span>
                    </span>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${showPrereqs ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {showPrereqs && (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100 sm:pl-7">
                      {prereqs.map(p => (
                        <PrereqRow key={`${p.career.id}-${p.semIndex}-${p.subject.code}`} place={p} showCareer />
                      ))}
                    </ul>
                  )}
                </li>
              )}
            </ul>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title="Sitio">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-slate-500">Lapso</dt>
              <dd className="font-bold tabular-nums">{autoLapsoId(draft)}</dd>
              <dt className="text-slate-500">Carreras</dt>
              <dd className="font-bold tabular-nums">{draft.careers.length}</dd>
              <dt className="text-slate-500">Entregas cargadas</dt>
              <dd className="font-bold tabular-nums">{draft.evaluations.length}</dd>
              <dt className="text-slate-500">Asesores</dt>
              <dd className="font-bold tabular-nums">{draft.advisors.length}</dd>
              <dt className="text-slate-500">Último guardado</dt>
              <dd className="font-bold">
                {stats?.lastSave ? `${relative(stats.lastSave.savedAt)}, ${stats.lastSave.savedBy}` : 'Nunca desde el panel'}
              </dd>
            </dl>
            {dirty && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">Tienes cambios sin guardar.</p>}
          </Panel>
          <Panel
            title="Comentarios"
            actions={
              <button type="button" onClick={() => go('comentarios')} className="min-h-10 text-sm font-bold text-brand-700 hover:underline">
                Moderar
              </button>
            }
          >
            <dl className="grid grid-cols-3 gap-3 text-center">
              {[
                ['Visibles', stats?.visible],
                ['Con reportes', stats?.reported],
                ['Ocultos', stats?.hidden],
              ].map(([label, n]) => (
                <div key={label as string} className="flex flex-col-reverse rounded-xl bg-slate-50 px-2 py-3">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{n ?? '…'}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Cómo funciona">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
              <li>Edita en cualquier sección. Nadie ve los cambios todavía.</li>
              <li>
                Toca <strong>Guardar cambios</strong> en la barra de abajo. El sitio se actualiza al momento.
              </li>
              <li>
                Cada guardado queda en <strong>Historial</strong> y se puede deshacer.
              </li>
            </ol>
          </Panel>
        </div>
      </div>
    </>
  );
}
