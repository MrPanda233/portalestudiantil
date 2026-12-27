// Entregas del cronograma: TP, TSP y objetivos, con su fecha y las carreras a las que aplican.
import { useMemo, useState } from 'react';
import { Check as CheckIcon, Copy, CopyPlus, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  EVAL_KINDS,
  EVAL_KIND_LABEL,
  activeSubjects,
  careersWith,
  isoWeek,
  lapsoList,
  lapsoOf,
  shareDates,
  type EvalKind,
  type Evaluation,
  type SiteContent,
} from '../../../shared/content';
import { addDays, formatDate, getCaracasDateKey } from '../../lib/dates';
import { DateField } from '../DateField';
import { SameDates } from '../SameDates';
import { Badge, Button, Check, DeleteButton, Empty, Panel, SectionTitle, Segmented, Select, Text, useDraft } from '../ui';

// Asignaturas del semestre en curso de todas las carreras, sin repetir códigos.
function subjectOptions(d: SiteContent) {
  const byCode = new Map<string, { name: string; careers: string[] }>();
  for (const c of d.careers)
    for (const s of activeSubjects(c))
      if (s.code && !byCode.has(s.code)) byCode.set(s.code, { name: s.name, careers: careersOf(d, s.code) });
  return byCode;
}

// Carreras que tienen ese código en su pensum, en cualquier semestre.
const careersOf = (d: SiteContent, code: string) =>
  careersWith(d, code)
    .filter(c => c.code === code)
    .map(c => c.career);

// Las carreras salen solas del pensum. Solo se eligen a mano cuando algunas llevan otra fecha.
function CareersField({ evaluation, set }: { evaluation: Evaluation; set: (recipe: (e: Evaluation) => void) => void }) {
  const { draft } = useDraft();
  const holders = useMemo(() => careersWith(draft, evaluation.code), [draft, evaluation.code]);
  const reach = useMemo(
    () => new Set(shareDates(draft).find(e => e.id === evaluation.id)?.reach ?? evaluation.careers),
    [draft, evaluation.id, evaluation.careers],
  );
  // Una carrera que se marcó antes y no tiene la asignatura se sigue viendo, para poder quitarla.
  const all = [
    ...holders,
    ...evaluation.careers.filter(id => !holders.some(h => h.career === id)).map(id => ({ career: id, code: evaluation.code })),
  ];
  const short = (id: string) => draft.careers.find(c => c.id === id)?.short ?? id;
  const label = (h: { career: string; code: string }) =>
    `${short(h.career)} (${h.career})${h.code === evaluation.code ? '' : `, código ${h.code}`}`;
  return (
    <fieldset className="sm:col-span-4">
      <legend className="mb-1 text-sm font-bold text-slate-800">Carreras que la ven</legend>
      <Check
        label="Solo para algunas carreras"
        hint={evaluation.only ? undefined : 'Para cuando una lleva otra fecha. Duplica la entrega y marca esto en la copia.'}
        checked={Boolean(evaluation.only)}
        onChange={on =>
          set(e => {
            if (on) {
              e.only = true;
              e.careers = [];
            } else {
              delete e.only;
              e.careers = careersOf(draft, e.code);
            }
          })
        }
      />
      {evaluation.only ? (
        <div className="grid gap-x-5 sm:grid-cols-2">
          {all.map(h => (
            <Check
              key={h.career}
              label={label(h)}
              checked={evaluation.careers.includes(h.career)}
              onChange={on =>
                set(e => {
                  e.careers = on ? [...new Set([...e.careers, h.career])] : e.careers.filter(x => x !== h.career);
                })
              }
            />
          ))}
        </div>
      ) : (
        <ul className="grid gap-x-5 gap-y-1.5 pt-1 text-sm sm:grid-cols-2">
          {all.map(h => {
            const on = reach.has(h.career);
            return (
              <li key={h.career} className={`flex items-start gap-2 ${on ? 'text-ink' : 'text-slate-600'}`}>
                <CheckIcon className={`mt-0.5 h-4 w-4 shrink-0 text-emerald-700 ${on ? '' : 'invisible'}`} aria-hidden="true" />
                <span>
                  {label(h)}
                  {!on && ', con su propia entrega'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {evaluation.only && evaluation.careers.length === 0 && (
        <p role="alert" className="text-xs text-red-700">
          Marca al menos una carrera.
        </p>
      )}
    </fieldset>
  );
}

const KIND_TONE: Record<EvalKind, 'blue' | 'amber' | 'green'> = { TP: 'blue', TSP: 'amber', OBJ: 'green' };

function EvaluationForm({ evaluation }: { evaluation: Evaluation }) {
  const { draft, update } = useDraft();
  const options = useMemo(() => subjectOptions(draft), [draft]);
  const set = (recipe: (e: Evaluation) => void) =>
    update(d => {
      const target = d.evaluations.find(e => e.id === evaluation.id);
      if (target) recipe(target);
    });
  const known = options.has(evaluation.code);
  const tspDue = evaluation.kind === 'TSP' && evaluation.date ? addDays(evaluation.date, Math.ceil(draft.lapso.tspHours / 24)) : null;

  return (
    <div className="mt-2 grid gap-4 rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200 sm:grid-cols-6">
      <Select
        label="Asignatura"
        className="sm:col-span-4"
        value={known ? evaluation.code : ''}
        placeholder={known ? undefined : 'Elige la asignatura'}
        onChange={code =>
          set(e => {
            e.code = code;
            e.careers = options.get(code)?.careers ?? [];
            delete e.only;
          })
        }
        options={[...options].map(([code, s]) => ({ value: code, label: `${code} ${s.name}`, hint: s.careers.join(', ') }))}
        hint={known ? undefined : `La ${evaluation.code} no está en el semestre en curso de ninguna carrera.`}
      />
      <Select
        label="Tipo"
        className="sm:col-span-2"
        value={evaluation.kind}
        onChange={v =>
          set(e => {
            e.kind = v as EvalKind;
          })
        }
        options={EVAL_KINDS.map(k => ({ value: k, label: EVAL_KIND_LABEL[k] }))}
      />
      <Text
        label="Evaluación"
        className="sm:col-span-2"
        value={evaluation.evalType}
        onChange={v =>
          set(e => {
            e.evalType = v;
          })
        }
        placeholder="TP1, TSP2, Obj I.3"
        maxLength={30}
      />
      <Text
        label="Descripción"
        className="sm:col-span-4"
        value={evaluation.description}
        onChange={v =>
          set(e => {
            e.description = v;
          })
        }
        maxLength={200}
      />
      <DateField
        label={evaluation.kind === 'TSP' ? 'Fecha en que el SDA lo publica' : 'Fecha límite de entrega'}
        className="sm:col-span-2"
        value={evaluation.date}
        onChange={v =>
          set(e => {
            e.date = v;
          })
        }
        hint={
          evaluation.date
            ? `Semana ${isoWeek(evaluation.date)}${tspDue ? `. Se entrega a más tardar el ${formatDate(tspDue)}.` : '.'}`
            : undefined
        }
      />
      <CareersField evaluation={evaluation} set={set} />
      <div className="sm:col-span-6">
        <Check
          label="Ocultar en el sitio"
          hint="No se borra, queda guardada aquí."
          checked={Boolean(evaluation.hidden)}
          onChange={v =>
            set(e => {
              if (v) e.hidden = true;
              else delete e.hidden;
            })
          }
        />
      </div>
    </div>
  );
}

function IconToggle({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={hidden}
      aria-label={hidden ? 'Mostrar en el sitio' : 'Ocultar en el sitio'}
      title={hidden ? 'Oculta: tócala para mostrarla' : 'Visible: tócala para ocultarla'}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 ${hidden ? 'text-amber-700' : 'text-slate-500'}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

// Entregas pasadas: mostrarlas o no en el sitio, y borrarlas todas de una vez.
function PastControls() {
  const { draft, update } = useDraft();
  const [asking, setAsking] = useState(false);
  const today = getCaracasDateKey(new Date());
  const tspDays = Math.ceil(draft.lapso.tspHours / 24);
  const isPast = (e: Evaluation) => Boolean(e.date) && (e.kind === 'TSP' ? addDays(e.date, tspDays) : e.date) < today;
  const past = draft.evaluations.filter(isPast);
  return (
    <Panel className="mb-4" title="Qué se ve en el sitio">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Check
            label="Entregas pasadas"
            checked={draft.site.showPast !== false}
            onChange={v =>
              update(d => {
                d.site.showPast = v;
              })
            }
          />
          <Check
            label="Aviso de las asignaturas sin fechas"
            checked={draft.site.showMissing !== false}
            onChange={v =>
              update(d => {
                if (v) delete d.site.showMissing;
                else d.site.showMissing = false;
              })
            }
          />
        </div>
        {asking ? (
          <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-red-50 px-2 py-1 ring-1 ring-inset ring-red-200">
            <span className="text-xs font-bold text-red-900">¿Borrar las {past.length} entregas pasadas?</span>
            <Button
              small
              tone="danger"
              onClick={() => {
                update(d => {
                  d.evaluations = d.evaluations.filter(e => !isPast(e));
                });
                setAsking(false);
              }}
            >
              Sí, borrar
            </Button>
            <Button small tone="ghost" onClick={() => setAsking(false)}>
              Cancelar
            </Button>
          </span>
        ) : (
          <Button
            Icon={Trash2}
            tone="ghost"
            className="text-red-700 hover:bg-red-50"
            disabled={past.length === 0}
            onClick={() => setAsking(true)}
          >
            {past.length ? `Borrar las ${past.length} pasadas` : 'No hay pasadas'}
          </Button>
        )}
      </div>
    </Panel>
  );
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
const sameEval = (a: Evaluation, b: Evaluation) =>
  a.code === b.code && a.kind === b.kind && a.evalType === b.evalType && [...a.careers].sort().join() === [...b.careers].sort().join();

// Pasa las entregas de un lapso al siguiente, corridas las semanas que hay entre los dos inicios
// (así cada una cae el mismo día de la semana). Quedan ocultas hasta que se revise su fecha.
function CopyLapso() {
  const { draft, update } = useDraft();
  const lapsos = lapsoList(draft);
  const withEvals = (id: string) => draft.evaluations.filter(e => e.date && lapsoOf(draft, e.date) === id);
  const byStart = [...lapsos].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  const today = getCaracasDateKey(new Date());
  const upcoming = byStart.find(l => l.start && l.start > today) ?? byStart[byStart.length - 1];
  const [to, setTo] = useState(upcoming?.id ?? '');
  const toStart = lapsos.find(l => l.id === to)?.start ?? '';
  const defaultFrom =
    [...byStart].reverse().find(l => l.id !== to && (l.start ?? '') < toStart && withEvals(l.id).length > 0)?.id ??
    byStart.find(l => l.id !== to)?.id ??
    '';
  const [fromPick, setFrom] = useState<string | null>(null);
  const from = fromPick ?? defaultFrom;
  if (lapsos.length < 2) return null;

  const source = lapsos.find(l => l.id === from);
  const target = lapsos.find(l => l.id === to);
  const sourceEvals = withEvals(from);
  const targetEvals = withEvals(to);
  const shift = source?.start && target?.start ? Math.round(daysBetween(source.start, target.start) / 7) * 7 : null;
  const plan =
    shift === null || from === to
      ? []
      : sourceEvals
          .map(e => {
            let date = addDays(e.date, shift);
            if (target?.start && date < target.start) date = target.start;
            if (target?.end && date > target.end) date = target.end;
            return { ...structuredClone(e), date };
          })
          .filter(e => !targetEvals.some(t => sameEval(t, e)));
  const repeated = sourceEvals.length - plan.length;

  const run = () =>
    update(d => {
      let id = Math.max(0, ...d.evaluations.map(e => e.id));
      for (const e of plan) d.evaluations.push({ ...e, id: ++id, hidden: true });
    });

  const options = byStart.map(l => ({ value: l.id, label: `${l.id} (${withEvals(l.id).length})` }));
  return (
    <Panel
      className="mb-4"
      title="Usar las entregas de otro lapso"
      description="Se copian para el mismo día de la semana y quedan ocultas. Revisa la fecha y muéstralas."
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <Select label="Copiar desde" value={from} options={options} onChange={setFrom} />
        <Select label="Hacia" value={to} options={options} onChange={setTo} />
        <Button Icon={CopyPlus} disabled={plan.length === 0} onClick={run}>
          {plan.length ? `Copiar ${plan.length} ${plan.length === 1 ? 'entrega' : 'entregas'}` : 'Nada que copiar'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {from === to
          ? 'Elige dos lapsos distintos.'
          : shift === null
            ? 'Los dos lapsos necesitan fecha de inicio (en Datos generales).'
            : `Se corren ${Math.abs(shift / 7)} semanas${repeated ? `; ${repeated} ya están en el ${to} y no se repiten` : ''}.`}
      </p>
    </Panel>
  );
}

export default function Schedule() {
  const { draft, update } = useDraft();
  const [career, setCareer] = useState('todas');
  const [showPast, setShowPast] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const today = getCaracasDateKey(new Date());
  const tspDays = Math.ceil(draft.lapso.tspHours / 24);
  const due = (e: Evaluation) => (e.kind === 'TSP' ? addDays(e.date, tspDays) : e.date);

  // Todas las carreras donde sale cada entrega, estén marcadas o no.
  const reachOf = new Map(shareDates(draft).map(e => [e.id, e.reach]));
  const inCareer = (e: Evaluation) => career === 'todas' || (reachOf.get(e.id) ?? e.careers).includes(career);
  const list = draft.evaluations
    .filter(inCareer)
    .filter(e => showPast || !e.date || due(e) >= today || e.id === editing)
    .sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
  const pastCount = draft.evaluations.filter(e => inCareer(e) && e.date && due(e) < today).length;

  const nextId = () => Math.max(0, ...draft.evaluations.map(e => e.id)) + 1;

  const add = () => {
    const options = subjectOptions(draft);
    const [code, info] = [...options].find(([, o]) => career === 'todas' || o.careers.includes(career)) ?? [
      '',
      { careers: [] as string[] },
    ];
    const id = nextId();
    update(d => {
      d.evaluations.push({
        id,
        code,
        kind: 'TP',
        evalType: '',
        description: '',
        date: today,
        careers: info.careers,
      });
    });
    setEditing(id);
  };

  const duplicate = (e: Evaluation) => {
    const id = nextId();
    update(d => {
      d.evaluations.push({ ...structuredClone(e), id, evalType: e.evalType });
    });
    setEditing(id);
  };

  return (
    <>
      <SectionTitle
        title="Cronograma"
        actions={
          <Button tone="primary" Icon={Plus} onClick={add}>
            Agregar entrega
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Filtrar por carrera"
          collapseAfter={4}
          value={career}
          onChange={setCareer}
          options={[{ id: 'todas', label: 'Todas' }, ...draft.careers.map(c => ({ id: c.id, label: c.short || c.id, count: c.id }))]}
        />
        <Check label={`Ver pasadas aquí (${pastCount})`} checked={showPast} onChange={setShowPast} />
      </div>

      <PastControls />
      <CopyLapso />

      <Panel>
        {list.length === 0 ? (
          <Empty
            action={
              <Button Icon={Plus} onClick={add}>
                Agregar entrega
              </Button>
            }
          >
            {draft.evaluations.length === 0 ? 'Todavía no hay entregas cargadas.' : 'No hay entregas próximas con este filtro.'}
          </Empty>
        ) : (
          <ul className="-my-2 divide-y divide-slate-100">
            {list.map(e => {
              const isOpen = editing === e.id;
              const past = e.date && due(e) < today;
              return (
                <li key={e.id} className="py-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(isOpen ? null : e.id)}
                      aria-expanded={isOpen}
                      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className={`w-14 shrink-0 text-sm font-bold tabular-nums ${past ? 'text-slate-400' : 'text-ink'}`}>
                        {e.date ? formatDate(e.date).slice(0, 5) : '¿?'}
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={KIND_TONE[e.kind]}>{e.kind}</Badge>
                          <span className="text-sm font-bold text-ink">
                            {e.code} {e.evalType || 'sin nombre'}
                          </span>
                          <span className="text-xs tabular-nums text-slate-500">
                            {e.only ? 'Solo ' : ''}
                            {(reachOf.get(e.id) ?? e.careers).join(', ')}
                          </span>
                          {e.hidden && <Badge tone="amber">Oculta</Badge>}
                        </span>
                        <span className="block truncate text-xs text-slate-600">{e.description || 'Sin descripción'}</span>
                      </span>
                    </button>
                    <span className="hidden sm:inline-flex">
                      <Button small tone="ghost" Icon={Pencil} onClick={() => setEditing(isOpen ? null : e.id)}>
                        {isOpen ? 'Cerrar' : 'Editar'}
                      </Button>
                    </span>
                    <span className="hidden sm:inline-flex">
                      <Button small tone="ghost" Icon={Copy} onClick={() => duplicate(e)}>
                        Duplicar
                      </Button>
                    </span>
                    <IconToggle
                      hidden={Boolean(e.hidden)}
                      onToggle={() =>
                        update(d => {
                          const t = d.evaluations.find(x => x.id === e.id);
                          if (t) {
                            if (t.hidden) delete t.hidden;
                            else t.hidden = true;
                          }
                        })
                      }
                    />
                    <DeleteButton
                      what={`${e.code} ${e.evalType}`.trim()}
                      onConfirm={() => {
                        update(d => {
                          d.evaluations = d.evaluations.filter(x => x.id !== e.id);
                        });
                        setEditing(null);
                      }}
                    />
                  </div>
                  {isOpen && <EvaluationForm evaluation={e} />}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <SameDates />
    </>
  );
}
