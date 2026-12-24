// "¿Qué puedo inscribir?" en el panel: textos, asignaturas que no se ofrecen o no cuentan para el máximo, y prelaciones.
import { useId, useState, type KeyboardEvent } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { byCode, findSubject, groupCareers, parseCodes, type EnrollSettings, type SiteContent } from '../../../shared/content';
import { ENROLL_INTRO, ENROLL_NOTE, freeCodes, pendingPrereqs } from '../../../shared/enroll';
import { PrereqRow } from '../PrereqRow';
import { Button, Check, LongText, NumberField, Panel, SectionTitle, Segmented, Select, Text, inputClass, useDraft } from '../ui';

const own = (d: SiteContent): EnrollSettings => (d.enroll ??= {});

// Lista de códigos con su nombre. Se pueden pegar varios de una vez: "205, 228 / 241".
function CodeList({ label, hint, codes, onChange }: { label: string; hint: string; codes: string[]; onChange: (codes: string[]) => void }) {
  const { draft } = useDraft();
  const id = useId();
  const [text, setText] = useState('');
  const [unknown, setUnknown] = useState<string[]>([]);
  const add = () => {
    const typed = parseCodes(text).filter(c => /\d/.test(c));
    const found = typed.filter(c => findSubject(draft, c));
    setUnknown(typed.filter(c => !found.includes(c)));
    setText('');
    if (found.length) onChange([...new Set([...codes, ...found])].sort(byCode));
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-slate-800">
        {label}
      </label>
      <p className="mb-2 text-xs leading-relaxed text-slate-600">{hint}</p>
      <div className="flex gap-2">
        <input
          id={id}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Códigos, por ejemplo 205, 228"
          autoComplete="off"
          className={inputClass}
        />
        <Button onClick={add} disabled={!text.trim()}>
          Agregar
        </Button>
      </div>
      {unknown.length > 0 && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          No {unknown.length === 1 ? 'está' : 'están'} en ninguna carrera: {unknown.join(', ')}.
        </p>
      )}
      {codes.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100">
          {codes.map(c => (
            <li key={c} className="flex items-center gap-3 text-sm">
              <span className="w-9 shrink-0 font-bold tabular-nums text-ink">{c}</span>
              <span className="min-w-0 flex-1 truncate text-slate-700">
                {findSubject(draft, c)?.name ?? 'Ya no está en ninguna carrera'}
              </span>
              <button
                type="button"
                onClick={() => onChange(codes.filter(x => x !== c))}
                aria-label={`Quitar ${c}`}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Prereqs() {
  const { draft, update } = useDraft();
  const pending = pendingPrereqs(draft.careers);
  const [view, setView] = useState<'pending' | 'all'>(pending.length ? 'pending' : 'all');
  const [careerId, setCareerId] = useState(draft.careers[0].id);
  const careerIndex = Math.max(
    0,
    draft.careers.findIndex(c => c.id === careerId),
  );
  const career = draft.careers[careerIndex];
  return (
    <Panel title="Prelaciones" description="De aquí sale qué se le abre a cada estudiante. Se guardan en la misma asignatura de Carreras.">
      <Segmented
        label="Prelaciones a ver"
        value={view}
        onChange={setView}
        options={[
          { id: 'pending', label: 'Por confirmar', count: pending.length },
          { id: 'all', label: 'Por carrera' },
        ]}
      />
      {view === 'pending' ? (
        pending.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No hay prelaciones por confirmar.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {pending.map(p => (
              <PrereqRow key={`${p.career.id}-${p.semIndex}-${p.subject.code}`} place={p} showCareer />
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <Select
              label="Carrera"
              className="sm:col-span-2"
              value={career.id}
              onChange={setCareerId}
              options={groupCareers(draft).flatMap(g =>
                g.careers.map(c => ({ value: c.id, label: `${c.short} (${c.id})`, group: g.label })),
              )}
            />
            <NumberField
              label="Máximo por semestre"
              value={career.maxUC}
              max={60}
              onChange={v => update(d => void (d.careers[careerIndex].maxUC = v))}
            />
            <NumberField
              label="U.C. de la carrera"
              value={career.totalUC}
              max={400}
              onChange={v => update(d => void (d.careers[careerIndex].totalUC = v))}
            />
          </div>
          {career.semesters.map((s, semIndex) =>
            s.subjects.length === 0 ? null : (
              <div key={`${career.id}-${s.id}`} className="mt-6">
                <h3 className="text-sm font-bold text-slate-700">{s.label}</h3>
                <ul className="divide-y divide-slate-100">
                  {s.subjects.map((x, subIndex) => (
                    <PrereqRow key={x.code} place={{ careerIndex, semIndex, subIndex }} />
                  ))}
                </ul>
              </div>
            ),
          )}
        </>
      )}
    </Panel>
  );
}

export default function Enroll() {
  const { draft, update } = useDraft();
  const e = draft.enroll ?? {};
  const setLink = (key: 'label' | 'url', v: string) =>
    update(d => {
      const link = { label: '', url: '', ...own(d).link, [key]: v };
      if (link.label.trim() || link.url.trim()) own(d).link = link;
      else delete own(d).link;
    });
  const put = (key: 'intro' | 'note', v: string) =>
    update(d => {
      if (v.trim()) own(d)[key] = v;
      else delete own(d)[key];
    });

  return (
    <>
      <SectionTitle
        title="¿Qué puedo inscribir?"
        description="El estudiante marca lo que aprobó y el sitio le dice qué se le abre. Nada de lo que marca llega aquí."
        actions={
          !e.hidden && (
            <a
              href="/#inscribir"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              Ver en el sitio <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )
        }
      />
      <div className="space-y-5">
        <Prereqs />

        <Panel title="Asignaturas del lapso">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CodeList
              label="No se ofrecen en este lapso"
              hint="Al estudiante le salen, pero no las puede elegir. Vacía la lista cuando cambie el lapso."
              codes={e.closed ?? []}
              onChange={codes =>
                update(d => {
                  if (codes.length) own(d).closed = codes;
                  else delete own(d).closed;
                })
              }
            />
            <div>
              <CodeList
                label="No cuentan para el máximo de U.C."
                hint={
                  e.free ? 'Lista cambiada a mano.' : 'Sale sola con lo que está en Extensión y Egreso. Si la cambias, queda como la dejes.'
                }
                codes={freeCodes(draft)}
                onChange={codes => update(d => void (own(d).free = codes))}
              />
              {e.free && (
                <Button small tone="ghost" className="mt-2" onClick={() => update(d => void delete own(d).free)}>
                  Volver a la lista automática
                </Button>
              )}
            </div>
          </div>
        </Panel>

        <Panel title="Textos y botón">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Check
                label="Mostrar esta sección en el sitio"
                checked={!e.hidden}
                onChange={on =>
                  update(d => {
                    if (on) delete own(d).hidden;
                    else own(d).hidden = true;
                  })
                }
              />
            </div>
            <LongText
              label="Texto de entrada"
              className="sm:col-span-2"
              rows={2}
              maxLength={300}
              value={e.intro}
              placeholder={ENROLL_INTRO}
              onChange={v => put('intro', v)}
            />
            <LongText
              label="Aviso al final"
              className="sm:col-span-2"
              rows={3}
              maxLength={400}
              value={e.note}
              placeholder={ENROLL_NOTE}
              onChange={v => put('note', v)}
            />
            <Text
              label="Botón (opcional)"
              value={e.link?.label}
              maxLength={40}
              placeholder="Ir a la inscripción oficial"
              onChange={v => setLink('label', v)}
            />
            <Text
              label="Enlace del botón"
              type="url"
              inputMode="url"
              value={e.link?.url}
              maxLength={500}
              placeholder="https://"
              onChange={v => setLink('url', v.trim())}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
