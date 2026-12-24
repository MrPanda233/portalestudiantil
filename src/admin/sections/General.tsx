import { Plus } from 'lucide-react';
import { autoLapsoId, caracasToday, lapsoList, lapsoOf, type LapsoRange, type SiteContent } from '../../../shared/content';
import { DateField } from '../DateField';
import { Badge, Button, DeleteButton, LongText, NumberField, Panel, SectionTitle, Select, Text, useDraft } from '../ui';

// Los contenidos viejos no tienen lista de lapsos: se crea con el lapso en curso al primer cambio.
const lapsosOf = (d: SiteContent) => {
  if (!d.lapsos?.length) d.lapsos = lapsoList(d);
  return d.lapsos;
};

// El lapso que sigue a otro: 2026-2 -> 2027-1.
const nextId = (id: string) => {
  const [year, part] = id.split('-').map(Number);
  return part >= 2 ? `${year + 1}-1` : `${year}-${part + 1}`;
};

const dayAfter = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// Mismo control que hace el servidor al guardar, para avisar antes.
function overlapProblem(list: LapsoRange[]) {
  const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = [sorted[i - 1], sorted[i]];
    if (!a.end || !b.start) return `Para que ${a.id} y ${b.id} no se encimen, ${a.id} necesita fecha de cierre y ${b.id} fecha de inicio.`;
    if (a.end >= b.start) return `${a.id} cierra el ${a.end} y ${b.id} empieza el ${b.start}: el cierre debe ir antes del inicio.`;
  }
  return null;
}

// Estado de un lapso según sus fechas y el día de hoy en Venezuela.
type LapsoState = 'finalizado' | 'en curso' | 'próximo';
const stateOf = (l: LapsoRange, today: string): LapsoState =>
  l.end && l.end < today ? 'finalizado' : l.start && l.start > today ? 'próximo' : 'en curso';

// 2027-02-10 -> "10 feb. 2027"
const shortDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });

function Lapsos() {
  const { draft, update } = useDraft();
  const { lapso } = draft;
  // Se muestran en el orden guardado, para que la fila no salte de lugar mientras se escribe el código.
  const list = draft.lapsos?.length ? draft.lapsos : lapsoList(draft);
  const counts = new Map<string, number>();
  for (const e of draft.evaluations) {
    const id = lapsoOf(draft, e.date);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const ids = list.map(l => l.id);
  const repeated = ids.find((id, i) => ids.indexOf(id) !== i);
  const problem = repeated ? `El lapso ${repeated} está repetido.` : overlapProblem(list);
  const today = caracasToday();
  const autoId = autoLapsoId(draft, today);
  const shown = list.find(l => l.id === autoId);
  const shownState = shown ? stateOf(shown, today) : 'en curso';
  const next = [...list].filter(l => stateOf(l, today) === 'próximo').sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))[0];
  const status = !shown
    ? ''
    : shownState === 'finalizado'
      ? next
        ? `Finalizado el ${shortDay(shown.end!)}. El sitio pasa solo al ${next.id} el ${shortDay(next.start!)}.`
        : `Finalizado el ${shortDay(shown.end!)}. Agrega el lapso que viene con su fecha de inicio.`
      : shown.end
        ? `En curso hasta el ${shortDay(shown.end)}.`
        : 'En curso. Falta la fecha de cierre.';

  const edit = (index: number, change: (l: LapsoRange, d: SiteContent) => void) =>
    update(d => {
      const items = lapsosOf(d);
      change(items[index], d);
      const current = items.find(l => l.id === d.lapso.id);
      if (current) d.lapso.end = current.end;
    });

  const add = () =>
    update(d => {
      const items = lapsosOf(d);
      const newest = [...items].sort((a, b) => b.id.localeCompare(a.id))[0];
      let id = nextId(newest.id);
      while (items.some(l => l.id === id)) id = nextId(id);
      items.push({ id, start: newest.end ? dayAfter(newest.end) : null, end: null });
    });

  return (
    <Panel
      title="Lapsos"
      description="Cada entrega se va al lapso que le toca por la fecha."
      actions={
        <Button small Icon={Plus} onClick={add}>
          Agregar lapso
        </Button>
      }
    >
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-sm font-bold text-slate-800">Lapso en curso</p>
          <div className="flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 ring-1 ring-inset ring-slate-200">
            <span className="font-bold tabular-nums text-ink">{autoId}</span>
            {shownState === 'finalizado' ? <Badge>Finalizado</Badge> : <Badge tone="green">En curso</Badge>}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{status} Se elige solo por las fechas.</p>
        </div>
        <NumberField
          label="Horas para entregar un TSP"
          value={lapso.tspHours}
          min={1}
          max={720}
          onChange={v =>
            update(d => {
              d.lapso.tspHours = v;
            })
          }
          hint="Desde que el SDA lo publica."
        />
      </div>

      <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {list.map((l, i) => {
          const isCurrent = l.id === autoId;
          const state = stateOf(l, today);
          const count = counts.get(l.id) ?? 0;
          return (
            <li key={i} className="grid gap-3 p-3 sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)_12.5rem] sm:items-end sm:p-4">
              <Text
                label="Código"
                value={l.id}
                maxLength={6}
                placeholder="2027-1"
                onChange={v =>
                  edit(i, (target, d) => {
                    if (d.lapso.id === target.id) d.lapso.id = v;
                    target.id = v;
                  })
                }
              />
              <DateField
                label="Inicio"
                clearable
                value={l.start}
                onChange={v =>
                  edit(i, target => {
                    target.start = v || null;
                  })
                }
              />
              <DateField
                label="Cierre"
                clearable
                value={l.end}
                onChange={v =>
                  edit(i, target => {
                    target.end = v || null;
                  })
                }
              />
              <div className="flex min-h-11 flex-wrap items-center gap-2 sm:justify-end">
                {isCurrent && <Badge tone="blue">En el sitio</Badge>}
                {state === 'finalizado' && <Badge>Finalizado</Badge>}
                {state === 'en curso' && <Badge tone="green">En curso</Badge>}
                {state === 'próximo' && <Badge>Empieza {shortDay(l.start!)}</Badge>}
                <Badge>{count === 1 ? '1 entrega' : `${count} entregas`}</Badge>
                <DeleteButton
                  what={`el lapso ${l.id}`}
                  disabled={isCurrent || list.length === 1}
                  reason={isCurrent ? 'Es el lapso que ven los estudiantes.' : undefined}
                  onConfirm={() =>
                    update(d => {
                      d.lapsos = lapsosOf(d).filter(x => x.id !== l.id);
                    })
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
      {problem ? (
        <p role="alert" className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          {problem}
        </p>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Borrar un lapso no borra sus entregas.</p>
      )}
    </Panel>
  );
}

export default function General() {
  const { draft, update } = useDraft();
  const { site } = draft;
  const autoLine =
    draft.careers.length <= 3
      ? new Intl.ListFormat('es', { style: 'long', type: 'conjunction' }).format(draft.careers.map(c => `${c.name} (${c.id})`))
      : `${draft.careers.length} carreras`;
  return (
    <>
      <SectionTitle title="Datos generales" />
      <div className="space-y-5">
        <Lapsos />

        <Panel title="Cabecera">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text
              label="Título"
              value={site.title}
              onChange={v =>
                update(d => {
                  d.site.title = v;
                })
              }
              maxLength={80}
            />
            <Text
              label="Horario de atención"
              value={site.attention}
              onChange={v =>
                update(d => {
                  d.site.attention = v;
                })
              }
              maxLength={120}
            />
            <Text
              label="Frase bajo el título"
              className="sm:col-span-2"
              value={site.tagline}
              onChange={v =>
                update(d => {
                  d.site.tagline = v;
                })
              }
              maxLength={160}
            />
            <Text
              label="Renglón bajo el título (opcional)"
              className="sm:col-span-2"
              value={site.lapsoLine ?? ''}
              onChange={v =>
                update(d => {
                  if (v) d.site.lapsoLine = v;
                  else delete d.site.lapsoLine;
                })
              }
              maxLength={80}
              placeholder="Lapso {lapso}"
              hint={`Donde pongas {lapso} sale el lapso en curso (hoy ${autoLapsoId(draft)}).`}
            />
            <Text
              label="Renglón de carreras (opcional)"
              className="sm:col-span-2"
              value={site.careersLine ?? ''}
              onChange={v =>
                update(d => {
                  if (v) d.site.careersLine = v;
                  else delete d.site.careersLine;
                })
              }
              maxLength={160}
              placeholder={autoLine}
              hint="Vacío, salen las carreras."
            />
          </div>
        </Panel>

        <Panel title="Aviso de sitio no oficial" description='Va después de "Sitio no oficial." en la franja amarilla.'>
          <LongText
            label="Texto del aviso"
            value={site.disclaimer}
            onChange={v =>
              update(d => {
                d.site.disclaimer = v;
              })
            }
            maxLength={300}
            rows={2}
          />
        </Panel>

        <Panel title="Sede y pie de página">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text
              label="Correo de la sede"
              type="email"
              inputMode="email"
              value={site.sedeEmail}
              onChange={v =>
                update(d => {
                  d.site.sedeEmail = v.trim();
                })
              }
              maxLength={120}
              hint="Va en copia en todas las entregas."
            />
            <Text
              label="Nombre del contacto de la sede"
              value={site.sedeName}
              onChange={v =>
                update(d => {
                  d.site.sedeName = v;
                })
              }
              maxLength={80}
              hint="El cargo, una coma y el lugar."
            />
            <LongText
              label="Texto del pie de página"
              className="sm:col-span-2"
              value={site.footer}
              onChange={v =>
                update(d => {
                  d.site.footer = v;
                })
              }
              maxLength={200}
              rows={2}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
