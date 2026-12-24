// Carreras, semestres y asignaturas. Al cambiar un código, las entregas del cronograma lo siguen.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, ChevronDown, ExternalLink, ListTree, Pencil, Plus, UserPlus } from 'lucide-react';
import {
  advisorsForCode,
  colorFor,
  byCode,
  branchList,
  branchOf,
  driveId,
  groupCareers,
  planViewUrl,
  workNames,
  worksToPublish,
  type Career,
  type Person,
  type SiteContent,
  type Subject,
} from '../../../shared/content';
import { COLOR_CLASSES } from '../../lib/colors';
import { colorOwners } from '../../lib/colorOwners';
import { careerIcon } from '../../lib/icons';
import { Branches } from '../Branches';
import { IconPicker } from '../IconPicker';
import {
  Badge,
  Button,
  Check,
  DeleteButton,
  Empty,
  LongText,
  MoveButtons,
  NumberField,
  Panel,
  SectionTitle,
  Segmented,
  Select,
  Text,
  ColorPicker,
  inputClass,
  move,
  slugify,
  useDraft,
} from '../ui';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];

const uniqueId = (base: string, taken: string[]) => {
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
};

// Quita una carrera de las entregas; las que se quedan sin carrera se borran.
function dropCareerFromEvaluations(d: SiteContent, careerId: string, code?: string) {
  d.evaluations = d.evaluations
    .map(e => (e.careers.includes(careerId) && (!code || e.code === code) ? { ...e, careers: e.careers.filter(c => c !== careerId) } : e))
    .filter(e => e.careers.length > 0);
}

const codeInUse = (d: SiteContent, code: string) => d.careers.some(c => c.semesters.some(s => s.subjects.some(x => x.code === code)));

// La misma asignatura ya cargada en otra carrera (o semestre), para copiar sus datos.
const findSame = (d: SiteContent, code: string, except: Subject) => {
  for (const c of d.careers) for (const s of c.semesters) for (const x of s.subjects) if (x !== except && x.code === code) return x;
  return undefined;
};

interface CodeHit {
  code: string;
  name?: string; // si ya está en alguna carrera
  owners: Person[]; // asesores que la tienen en su carga
  places: { career: string; semId: string; advisor?: string }[]; // dónde está en el sitio
}

// Todos los códigos conocidos: los de la carga académica de cada asesor y los que ya están en el sitio.
function codeCatalog(d: SiteContent): CodeHit[] {
  const map = new Map<string, CodeHit>();
  const hit = (code: string) => map.get(code) ?? (map.set(code, { code, owners: [], places: [] }), map.get(code)!);
  for (const a of d.advisors) for (const code of a.codes ?? []) hit(code).owners.push(a);
  for (const c of d.careers)
    for (const s of c.semesters)
      for (const x of s.subjects) {
        if (!x.code) continue;
        const h = hit(x.code);
        if (x.name) h.name ??= x.name;
        h.places.push({ career: c.id, semId: s.id, advisor: x.advisor });
      }
  return [...map.values()].sort((a, b) => byCode(a.code, b.code));
}

// Quién la da: los de la carga académica; si no hay, el que la tiene asignada en el sitio.
const whoGives = (d: SiteContent, h: CodeHit) =>
  h.owners.length
    ? h.owners
    : [...new Set(h.places.map(p => p.advisor))].map(id => d.advisors.find(a => a.id === id)).filter((a): a is Person => Boolean(a));

// Campo de código con sugerencias: al elegir uno, la asignatura toma el asesor y los datos que ya se conocen.
// Arriba y en color salen los del mismo semestre en otras carreras (Semestre II de Industrial al
// llenar el Semestre II de Sistemas), con su asesor y correo.
function CodeField({
  value,
  onChange,
  onPick,
  onBlur,
  careerId,
  semId,
  semLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (code: string) => void;
  onBlur: () => void;
  careerId: string;
  semId: string;
  semLabel: string;
}) {
  const { draft } = useDraft();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = value.trim().toLowerCase();
  const matches = open
    ? codeCatalog(draft).filter(h => !q || h.code.toLowerCase().startsWith(q) || (q.length > 2 && h.name?.toLowerCase().includes(q)))
    : [];
  const sameSem = (h: CodeHit) => h.places.some(p => p.semId === semId && p.career !== careerId);
  const near = matches.filter(sameSem).slice(0, 30);
  const rest = matches.filter(h => !sameSem(h)).slice(0, near.length ? 6 : 8);
  const hits = [...near, ...rest];
  const pick = (h: CodeHit) => {
    setOpen(false);
    onPick(h.code);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!hits.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => (a + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => (a - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(hits[Math.min(active, hits.length - 1)]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const row = (h: CodeHit, i: number, highlight: boolean) => {
    const people = whoGives(draft, h);
    const here = h.places.filter(p => p.career !== careerId);
    return (
      <li
        key={h.code}
        id={`${id}-${i}`}
        role="option"
        aria-selected={i === active}
        onMouseDown={e => {
          e.preventDefault(); // que el campo no pierda el foco antes de elegir
          pick(h);
        }}
        onMouseEnter={() => setActive(i)}
        className={`flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-sm ${
          highlight ? `border-l-4 border-blue-600 ${i === active ? 'bg-blue-100' : 'bg-blue-50'}` : i === active ? 'bg-slate-100' : ''
        }`}
      >
        <span className={`w-10 shrink-0 font-bold tabular-nums ${highlight ? 'text-blue-900' : 'text-ink'}`}>{h.code}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-slate-800">{h.name ?? 'Aún no está en el sitio'}</span>
          {people.length ? (
            people.map(a => (
              <span key={a.id} className="block truncate text-xs text-slate-600">
                {a.name} · {a.email ?? 'correo por confirmar'}
              </span>
            ))
          ) : (
            <span className="block truncate text-xs text-slate-500">Sin asesor en la carga académica</span>
          )}
          {here.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {here.map(p => (
                <span
                  key={`${p.career}-${p.semId}`}
                  className={`rounded px-1.5 py-px text-[0.6875rem] font-bold ${
                    p.semId === semId ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {p.career} · {p.semId}
                </span>
              ))}
            </span>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className="relative sm:col-span-1">
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-slate-800">
        Código
      </label>
      <input
        id={id}
        value={value}
        onChange={e => {
          onChange(e.target.value.replace(/\s/g, ''));
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          onBlur();
        }}
        onKeyDown={onKey}
        maxLength={8}
        inputMode="numeric"
        autoComplete="off"
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={hits.length ? `${id}-${Math.min(active, hits.length - 1)}` : undefined}
        className={inputClass}
      />
      {hits.length > 0 && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label="Códigos conocidos"
          className="absolute left-0 top-full z-30 mt-1.5 max-h-96 w-[min(26rem,85vw)] space-y-0.5 overflow-y-auto rounded-xl bg-white p-1 shadow-lg ring-1 ring-slate-200"
        >
          {near.length > 0 && (
            <li role="presentation" className="px-2.5 pb-1 pt-1.5 text-xs font-bold text-blue-800">
              {semLabel} en otras carreras ({near.length})
            </li>
          )}
          {near.map((h, i) => row(h, i, true))}
          {near.length > 0 && rest.length > 0 && (
            <li role="presentation" className="px-2.5 pb-1 pt-2.5 text-xs font-bold text-slate-500">
              Otros códigos
            </li>
          )}
          {rest.map((h, i) => row(h, near.length + i, false))}
        </ul>
      )}
    </div>
  );
}

// Agregar un asesor sin salir de la asignatura. Queda con este código en su carga.
function NewAdvisor({ code, onDone }: { code: string; onDone: (id: string) => void }) {
  const { draft, update } = useDraft();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  if (!open)
    return (
      <Button small tone="ghost" Icon={UserPlus} onClick={() => setOpen(true)}>
        Asesor nuevo
      </Button>
    );
  const ok = name.trim().length > 2 && (!email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));
  const add = () => {
    const id = slugify(
      name,
      draft.advisors.map(a => a.id),
    );
    update(d => {
      const p: Person = { id, name: name.trim() };
      if (email.trim()) p.email = email.trim();
      if (code) p.codes = [code];
      d.advisors.push(p);
    });
    onDone(id);
    setOpen(false);
    setName('');
    setEmail('');
  };
  return (
    <div className="mt-2 grid gap-3 rounded-xl bg-white p-3 ring-1 ring-inset ring-slate-200 sm:grid-cols-2">
      <Text label="Nombre del asesor" value={name} onChange={setName} maxLength={100} placeholder="Prof. Nombre Apellido" />
      <Text label="Correo" type="email" inputMode="email" value={email} onChange={setEmail} maxLength={120} placeholder="Opcional" />
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button small tone="primary" disabled={!ok} onClick={add}>
          Agregar y elegir
        </Button>
        <Button small tone="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
      <p className="text-xs text-slate-500 sm:col-span-2">
        Se agrega a Asesores{code ? ` con la ${code} en su carga académica` : ''}. Ahí puedes completar sus datos.
      </p>
    </div>
  );
}

function SubjectForm({ careerIndex, semIndex, subIndex }: { careerIndex: number; semIndex: number; subIndex: number }) {
  const { draft, update } = useDraft();
  const career = draft.careers[careerIndex];
  const subject = career.semesters[semIndex].subjects[subIndex];
  const codeAtStart = useRef(subject.code);
  const set = (recipe: (s: Subject, d: SiteContent) => void) =>
    update(d => recipe(d.careers[careerIndex].semesters[semIndex].subjects[subIndex], d));

  // Lo que se marca de los trabajos vale para la asignatura en todas las carreras que la tienen.
  const setEverywhere = (recipe: (s: Subject) => void) =>
    update(d => {
      const me = d.careers[careerIndex].semesters[semIndex].subjects[subIndex];
      const c = me.code.trim();
      for (const k of d.careers)
        for (const sem of k.semesters) for (const x of sem.subjects) if (x === me || (c && x.code.trim() === c)) recipe(x);
    });
  const works = worksToPublish(subject);

  // Si cambia el código, las entregas y el color de esa asignatura se mudan al código nuevo.
  const commitCode = (next?: string) => {
    const before = codeAtStart.current;
    const after = (next ?? subject.code).trim();
    if (!after || after === before) return;
    update(d => {
      d.evaluations.forEach(e => {
        if (e.code === before && e.careers.includes(career.id)) e.code = after;
      });
      if (d.colors[before] && !codeInUse(d, before) && !d.colors[after]) {
        d.colors[after] = d.colors[before];
        delete d.colors[before];
      }
    });
    codeAtStart.current = after;
  };

  // Elegir un código conocido completa lo que falte: asesor según la carga académica y,
  // si la asignatura ya está en otra carrera, su nombre, U.C., prelación, plan y corrector.
  const pickCode = (code: string) => {
    update(d => {
      const s = d.careers[careerIndex].semesters[semIndex].subjects[subIndex];
      s.code = code;
      const same = findSame(d, code, s);
      const owners = advisorsForCode(d.advisors, code);
      if (same) {
        if (same.name.trim()) s.name = same.name; // un solo nombre por código en todo el sitio
        if (!s.prereq && same.prereq) s.prereq = same.prereq;
        if (!s.plan && same.plan) s.plan = same.plan;
        if (!s.central && same.central) s.central = same.central;
        if (same.byLink) s.byLink = true;
        if (same.inPlan) s.inPlan = true;
        if (same.pubTp) s.pubTp = same.pubTp;
        if (same.pubTsp) s.pubTsp = same.pubTsp;
        s.uc = same.uc;
      }
      if (owners.length && !owners.some(o => o.id === s.advisor)) s.advisor = (owners.find(o => o.id === same?.advisor) ?? owners[0]).id;
      else if (!owners.length && same && !d.advisors.some(a => a.id === s.advisor)) s.advisor = same.advisor;
    });
    commitCode(code);
  };

  const code = subject.code.trim();
  const owners = advisorsForCode(draft.advisors, code);
  // Las otras carreras y semestres donde está este mismo código.
  const elsewhere = code
    ? draft.careers.flatMap((c, ci) =>
        c.semesters.flatMap((sem, si) =>
          sem.subjects.some((x, xi) => x.code.trim() === code && !(ci === careerIndex && si === semIndex && xi === subIndex))
            ? [`${c.id} · ${sem.id}`]
            : [],
        ),
      )
    : [];
  const nameHint = !code ? undefined : elsewhere.length ? (
    `Es el mismo nombre en ${elsewhere.join(', ')}: si lo corriges aquí, se corrige en todas.`
  ) : subject.name.trim() ? (
    `Al guardar, la ${code} queda con este nombre: si la agregas en otra carrera, sale sola.`
  ) : (
    <span className="text-amber-900">Código nuevo: escribe el nombre una vez y guarda. Después sale solo en las demás carreras.</span>
  );
  const chosen = draft.advisors.find(a => a.id === subject.advisor);
  const chosenCentral = chosen ? undefined : draft.central.find(p => p.id === subject.advisor);
  const advisorOptions = [
    ...owners.map(a => ({ value: a.id, label: a.name, hint: a.email ?? 'Correo por confirmar', group: `Dan la ${code} según su carga` })),
    ...draft.advisors
      .filter(a => !owners.includes(a))
      .map(a => ({
        value: a.id,
        label: a.name,
        hint: a.email ?? 'Correo por confirmar',
        group: owners.length ? 'Otros asesores' : 'Centro Local',
      })),
    ...draft.central.map(p => ({ value: p.id, label: p.name, hint: p.email ?? 'Correo por confirmar', group: 'Nivel central' })),
  ];
  const advisorHint = chosenCentral ? (
    'Sale con su nombre y la marca «Nivel central».'
  ) : !subject.advisor ? (
    'Así sale «Asesor aún no publicado». Cuando lo publiquen, lo eliges aquí.'
  ) : !code || !chosen ? (
    'Escribe el código y se sugiere el asesor según su carga académica.'
  ) : owners.some(o => o.id === chosen.id) ? (
    `Coincide con su carga académica. ${chosen.email ? `Correo: ${chosen.email}` : 'Correo por confirmar.'}`
  ) : owners.length ? (
    <span className="text-amber-900">
      Según la carga académica, la {code} la da {owners.map(o => o.name).join(' o ')}.{' '}
      <button
        type="button"
        className="font-bold text-brand-700 underline underline-offset-2"
        onClick={() =>
          set(s => {
            s.advisor = owners[0].id;
          })
        }
      >
        Usar a {owners[0].name}
      </button>
    </span>
  ) : (
    <span>
      Nadie tiene la {code} en su carga académica.{' '}
      <button
        type="button"
        className="font-bold text-brand-700 underline underline-offset-2"
        onClick={() =>
          update(d => {
            const a = d.advisors.find(x => x.id === chosen.id);
            if (a) a.codes = [...new Set([...(a.codes ?? []), code])].sort(byCode);
          })
        }
      >
        Agregarla a la carga de {chosen.name}
      </button>
    </span>
  );

  const planId = subject.plan ? driveId(subject.plan) : '';
  return (
    <div className="grid gap-4 rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200 sm:grid-cols-6">
      <CodeField
        careerId={career.id}
        semId={career.semesters[semIndex].id}
        semLabel={career.semesters[semIndex].label}
        value={subject.code}
        onChange={v =>
          set(s => {
            s.code = v;
          })
        }
        onPick={pickCode}
        onBlur={() => {
          // Escrito a mano un código conocido: se completa igual que si se eligiera de la lista.
          const typed = subject.code.trim();
          if (typed && typed !== codeAtStart.current && codeCatalog(draft).some(h => h.code === typed)) pickCode(typed);
          else commitCode();
        }}
      />
      <Text
        label="Nombre"
        className="sm:col-span-4"
        value={subject.name}
        hint={nameHint}
        onChange={v =>
          update(d => {
            const me = d.careers[careerIndex].semesters[semIndex].subjects[subIndex];
            me.name = v;
            // Mismo código, mismo nombre en todas las carreras.
            const c = me.code.trim();
            if (c)
              for (const k of d.careers) for (const sem of k.semesters) for (const x of sem.subjects) if (x.code.trim() === c) x.name = v;
          })
        }
        maxLength={120}
      />
      <NumberField
        label="U.C."
        className="sm:col-span-1"
        value={subject.uc}
        max={30}
        onChange={v =>
          set(s => {
            s.uc = v;
          })
        }
      />
      <div className="min-w-0 sm:col-span-3">
        <Select
          label="Asesor"
          value={subject.advisor ?? ''}
          onChange={v =>
            set(s => {
              if (v) s.advisor = v;
              else delete s.advisor;
            })
          }
          placeholder="Sin asesor publicado"
          options={advisorOptions}
          hint={advisorHint}
        />
        <div className="mt-1">
          <NewAdvisor
            code={code}
            onDone={id =>
              set(s => {
                s.advisor = id;
              })
            }
          />
        </div>
      </div>
      <Select
        label="Corrige en nivel central"
        className="sm:col-span-3"
        value={subject.central ?? ''}
        onChange={v =>
          set(s => {
            if (v) s.central = v;
            else delete s.central;
          })
        }
        placeholder="Nadie (corrige el asesor)"
        options={draft.central.map(p => ({ value: p.id, label: p.name }))}
      />
      <Text
        label="Requisito (prelación)"
        className="sm:col-span-2"
        value={subject.prereq}
        onChange={v =>
          set(s => {
            if (v) s.prereq = v;
            else delete s.prereq;
            delete s.prereqOk;
          })
        }
        placeholder="177 o 96 UC"
        maxLength={80}
      />
      <Text
        label="Plan de curso (Google Drive)"
        className="sm:col-span-4"
        value={subject.plan}
        onChange={v =>
          set(s => {
            const id = driveId(v);
            if (id) s.plan = id;
            else delete s.plan;
          })
        }
        placeholder="Pega el enlace del PDF"
        maxLength={300}
        hint={
          planId ? (
            <a
              href={planViewUrl(planId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline"
            >
              Probar el enlace <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : (
            'El PDF debe estar compartido como "Cualquier persona con el enlace".'
          )
        }
      />
      <LongText
        label="Nota para los estudiantes"
        className="sm:col-span-6"
        value={subject.note}
        onChange={v =>
          set(s => {
            if (v) s.note = v;
            else delete s.note;
          })
        }
        rows={2}
        maxLength={400}
        hint="Opcional. Sale en un recuadro azul bajo la asignatura."
      />
      <ColorPicker
        label="Color"
        className="sm:col-span-6"
        value={draft.colors[subject.code]}
        preview={subject.code}
        owners={colorOwners(draft, chosen?.id)}
        inherited={chosen?.color ? { color: chosen.color, from: chosen.name } : undefined}
        onClear={() =>
          update(d => {
            delete d.colors[subject.code];
          })
        }
        onChange={v =>
          update(d => {
            if (subject.code) d.colors[subject.code] = v;
          })
        }
        hint={
          subject.code
            ? 'Lo normal es dejar el color del asesor (se elige en Asesores). Uno propio aquí vale para esta asignatura en todas las carreras.'
            : 'Primero escribe el código de la asignatura.'
        }
      />
      <div className="sm:col-span-6">
        <Check
          label="El trabajo ya está en el plan de curso"
          hint={`Sale en «Para adelantar»: el estudiante puede ir haciéndolo sin esperar a que lo publiquen.${elsewhere.length ? ` Se marca también en ${elsewhere.join(', ')}.` : ''}${subject.plan ? '' : ' Falta pegar el plan de curso.'}`}
          checked={Boolean(subject.inPlan)}
          onChange={v =>
            setEverywhere(x => {
              if (v) x.inPlan = true;
              else delete x.inPlan;
            })
          }
        />
        <fieldset className="py-3">
          <legend className="sr-only">Trabajos por publicar</legend>
          <p className="text-sm font-bold text-slate-800">Trabajos por publicar</p>
          <p className="mb-2 text-xs text-slate-500">
            {works.count
              ? `El estudiante lee: «${works.text} ${works.count === 1 ? 'será publicado' : 'serán publicados'} según el cronograma».`
              : 'Marca los que saldrán en el cronograma, para no tener que escribirlo en la nota.'}
            {works.count > 0 && elsewhere.length ? ' Vale para todas las carreras que la tienen.' : ''}
          </p>
          <div className="space-y-2">
            {(['TP', 'TSP'] as const).map(kind => {
              const key = kind === 'TP' ? 'pubTp' : 'pubTsp';
              return (
                <Segmented
                  key={kind}
                  label={`${kind} por publicar`}
                  value={subject[key] ?? 0}
                  onChange={n =>
                    setEverywhere(x => {
                      if (n) x[key] = n;
                      else delete x[key];
                    })
                  }
                  options={[0, 1, 2, 3].map(n => ({ id: n, label: n ? workNames(kind, n).join(', ') : `Sin ${kind}` }))}
                />
              );
            })}
          </div>
        </fieldset>
        <Check
          label="Se entrega por enlace compartido"
          hint="Como en 116: Google Docs en vez de PDF."
          checked={Boolean(subject.byLink)}
          onChange={v =>
            set(s => {
              if (v) s.byLink = true;
              else delete s.byLink;
            })
          }
        />
      </div>
    </div>
  );
}

function SemesterBlock({
  careerIndex,
  semIndex,
  open,
  onToggle,
}: {
  careerIndex: number;
  semIndex: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { draft, update } = useDraft();
  const career = draft.careers[careerIndex];
  const semester = career.semesters[semIndex];
  const [editing, setEditing] = useState<number | null>(null);
  const uc = semester.subjects.reduce((n, s) => n + (Number.isFinite(s.uc) ? s.uc : 0), 0);
  const isActive = career.activeSemester === semester.id;
  const setSem = (recipe: (d: SiteContent) => void) => update(recipe);

  const addSubject = () => {
    update(d => {
      // Sin asesor: al escribir el código se sugiere el de la carga académica.
      d.careers[careerIndex].semesters[semIndex].subjects.push({ code: '', name: '', uc: 3 });
    });
    setEditing(semester.subjects.length);
  };

  return (
    <li className="rounded-xl ring-1 ring-slate-200">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-ink">{semester.label}</span>
            <span className="block text-xs tabular-nums text-slate-500">
              {semester.subjects.length} asignaturas, {uc} U.C.
            </span>
          </span>
          {isActive && <Badge tone="blue">En curso</Badge>}
        </button>
        <MoveButtons
          index={semIndex}
          total={career.semesters.length}
          onMove={(a, b) => update(d => move(d.careers[careerIndex].semesters, a, b))}
        />
        <DeleteButton
          what={semester.label}
          disabled={isActive || career.semesters.length === 1}
          reason={isActive ? 'No se puede eliminar el semestre en curso' : 'La carrera necesita al menos un semestre'}
          onConfirm={() =>
            update(d => {
              const sem = d.careers[careerIndex].semesters[semIndex];
              sem.subjects.forEach(s => dropCareerFromEvaluations(d, career.id, s.code));
              d.careers[careerIndex].semesters.splice(semIndex, 1);
            })
          }
        />
      </div>

      {open && (
        <div className="space-y-4 border-t border-slate-100 px-3 pb-4 pt-4 sm:px-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Text
              label="Nombre del semestre"
              className="sm:col-span-2"
              value={semester.label}
              onChange={v =>
                setSem(d => {
                  d.careers[careerIndex].semesters[semIndex].label = v;
                })
              }
              maxLength={60}
            />
            <Text
              label="Identificador corto"
              value={semester.id}
              maxLength={12}
              onChange={v =>
                setSem(d => {
                  const c = d.careers[careerIndex];
                  const old = c.semesters[semIndex].id;
                  const next = v.replace(/[^A-Za-z0-9-]/g, '');
                  c.semesters[semIndex].id = next;
                  if (c.activeSemester === old) c.activeSemester = next;
                })
              }
              hint="Ej.: I, II, ELE."
            />
          </div>
          <LongText
            label="Nota del semestre"
            value={semester.note}
            rows={2}
            maxLength={400}
            onChange={v =>
              setSem(d => {
                const s = d.careers[careerIndex].semesters[semIndex];
                if (v) s.note = v;
                else delete s.note;
              })
            }
            hint="Opcional. Ej.: cuántas electivas hay que aprobar."
          />

          {semester.subjects.length === 0 ? (
            <Empty
              action={
                <Button Icon={Plus} onClick={addSubject}>
                  Agregar asignatura
                </Button>
              }
            >
              Este semestre no tiene asignaturas.
            </Empty>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
              {semester.subjects.map((subject, i) => {
                const advisor = draft.advisors.find(a => a.id === subject.advisor) ?? draft.central.find(p => p.id === subject.advisor);
                const tagColor = colorFor(draft, subject.code, subject.advisor);
                const isOpen = editing === i;
                return (
                  <li key={i} className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(isOpen ? null : i)}
                        aria-expanded={isOpen}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`inline-flex min-w-11 justify-center rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset ${COLOR_CLASSES[tagColor ?? 'slate'].tag}`}
                        >
                          {subject.code || '¿?'}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-ink">{subject.name || 'Asignatura sin nombre'}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {Number.isFinite(subject.uc) ? subject.uc : '¿?'} U.C., {advisor?.name ?? 'sin asesor publicado'}
                            {subject.inPlan ? ', ya en el plan' : ''}
                            {worksToPublish(subject).count ? `, por publicar ${worksToPublish(subject).text}` : ''}
                            {subject.plan ? '' : ', sin plan de curso'}
                          </span>
                        </span>
                      </button>
                      <span className="hidden sm:inline-flex">
                        <Button small tone="ghost" Icon={Pencil} onClick={() => setEditing(isOpen ? null : i)}>
                          {isOpen ? 'Cerrar' : 'Editar'}
                        </Button>
                      </span>
                      <MoveButtons
                        index={i}
                        total={semester.subjects.length}
                        onMove={(a, b) => {
                          update(d => move(d.careers[careerIndex].semesters[semIndex].subjects, a, b));
                          setEditing(null);
                        }}
                      />
                      <DeleteButton
                        what={subject.code ? `la ${subject.code}` : 'la asignatura'}
                        onConfirm={() => {
                          update(d => {
                            if (isActive) dropCareerFromEvaluations(d, career.id, subject.code);
                            d.careers[careerIndex].semesters[semIndex].subjects.splice(i, 1);
                          });
                          setEditing(null);
                        }}
                      />
                    </div>
                    {isOpen && (
                      <div className="mt-2">
                        <SubjectForm key={`${careerIndex}-${semIndex}-${i}`} careerIndex={careerIndex} semIndex={semIndex} subIndex={i} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {semester.subjects.length > 0 && (
            <Button Icon={Plus} onClick={addSubject}>
              Agregar asignatura
            </Button>
          )}
          {isActive && (
            <p className="text-xs text-slate-500">
              Al eliminar una asignatura del semestre en curso también se quitan sus entregas de esta carrera.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function CareerEditor({ index }: { index: number }) {
  const { draft, update } = useDraft();
  const career = draft.careers[index];
  const idAtStart = useRef(career.id);
  const [openSem, setOpenSem] = useState<number | null>(() => career.semesters.findIndex(s => s.id === career.activeSemester));
  const set = (recipe: (c: Career) => void) => update(d => recipe(d.careers[index]));

  const commitId = () => {
    const before = idAtStart.current;
    const after = career.id.trim();
    if (!after || after === before) return;
    update(d =>
      d.evaluations.forEach(e => {
        e.careers = e.careers.map(c => (c === before ? after : c));
      }),
    );
    idAtStart.current = after;
  };

  const addSemester = () => {
    const ids = career.semesters.map(s => s.id);
    const id = ROMAN.find(r => !ids.includes(r)) ?? uniqueId('S', ids);
    update(d => {
      const list = d.careers[index].semesters;
      // Los semestres numerados van antes de Electivas y Extensión.
      const at = list.findIndex(s => !ROMAN.includes(s.id));
      list.splice(at === -1 ? list.length : at, 0, { id, label: ROMAN.includes(id) ? `Semestre ${id}` : 'Semestre nuevo', subjects: [] });
    });
    const at = career.semesters.findIndex(s => !ROMAN.includes(s.id));
    setOpenSem(at === -1 ? career.semesters.length : at);
  };

  const evalCount = draft.evaluations.filter(e => e.careers.includes(career.id)).length;
  const top = useRef<HTMLDivElement>(null);
  const goUp = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    top.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };
  return (
    <div ref={top} className="scroll-mt-20 space-y-5">
      <Panel
        title="Datos de la carrera"
        actions={
          <>
            <MoveButtons index={index} total={draft.careers.length} onMove={(a, b) => update(d => move(d.careers, a, b))} />
            <DeleteButton
              what={`la carrera ${career.id}${evalCount ? ` y sus ${evalCount} entregas` : ''}`}
              disabled={draft.careers.length === 1}
              reason="El sitio necesita al menos una carrera"
              onConfirm={() =>
                update(d => {
                  dropCareerFromEvaluations(d, career.id);
                  d.careers.splice(index, 1);
                })
              }
            />
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-6">
          <Text
            label="Código"
            className="sm:col-span-1"
            value={career.id}
            onChange={v =>
              set(c => {
                c.id = v.replace(/[^0-9A-Za-z-]/g, '');
              })
            }
            onBlur={commitId}
            maxLength={10}
          />
          <Text
            label="Nombre completo"
            className="sm:col-span-3"
            value={career.name}
            onChange={v =>
              set(c => {
                c.name = v;
              })
            }
            maxLength={120}
          />
          <Text
            label="Nombre corto"
            className="sm:col-span-2"
            value={career.short}
            onChange={v =>
              set(c => {
                c.short = v;
              })
            }
            maxLength={40}
            hint="Para el menú y los botones."
          />
          <Select
            label="Rama en el menú"
            className="sm:col-span-2"
            value={branchOf(career, branchList(draft))}
            onChange={v =>
              set(c => {
                c.group = v;
              })
            }
            options={branchList(draft).map(b => ({ value: b.id, label: b.label }))}
          />
          <NumberField
            label="U.C. de la carrera"
            className="sm:col-span-2"
            value={career.totalUC}
            max={400}
            onChange={v =>
              set(c => {
                c.totalUC = v;
              })
            }
          />
          <NumberField
            label="Máximo de U.C. por semestre"
            className="sm:col-span-2"
            value={career.maxUC}
            max={60}
            onChange={v =>
              set(c => {
                c.maxUC = v;
              })
            }
          />
          <Select
            label="Semestre en curso"
            className="sm:col-span-2"
            value={career.activeSemester}
            onChange={v =>
              set(c => {
                c.activeSemester = v;
              })
            }
            options={career.semesters.map(s => ({ value: s.id, label: s.label }))}
            hint="Sus asignaturas forman el cronograma."
          />
          <Text
            label="Carpeta con todos los planes (Drive)"
            type="url"
            inputMode="url"
            className="sm:col-span-4"
            value={career.plansFolder}
            onChange={v =>
              set(c => {
                if (v.trim()) c.plansFolder = v.trim();
                else delete c.plansFolder;
              })
            }
            placeholder="https://drive.google.com/drive/folders/..."
            maxLength={500}
          />
          <IconPicker
            className="sm:col-span-6"
            value={career.icon}
            name={career.name}
            onChange={v =>
              set(c => {
                c.icon = v;
              })
            }
          />
        </div>
      </Panel>

      <Panel title="Semestres y asignaturas" description="Toca un semestre para ver y editar sus asignaturas.">
        <ul className="space-y-2">
          {career.semesters.map((_, i) => (
            <SemesterBlock
              key={`${index}-${i}-${career.semesters.length}`}
              careerIndex={index}
              semIndex={i}
              open={openSem === i}
              onToggle={() => setOpenSem(openSem === i ? null : i)}
            />
          ))}
        </ul>
        {/* Abajo, donde aparece el semestre nuevo. */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${career.semesters.length ? 'mt-3 border-t border-slate-100 pt-3' : ''}`}
        >
          <Button Icon={Plus} onClick={addSemester}>
            Agregar semestre
          </Button>
          {career.semesters.length > 2 && (
            <Button tone="ghost" Icon={ArrowUp} onClick={goUp}>
              Subir
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}

export default function Careers() {
  const { draft, update } = useDraft();
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, draft.careers.length - 1);

  const addCareer = () => {
    const id = uniqueId(
      'nueva',
      draft.careers.map(c => c.id),
    );
    update(d => {
      d.careers.push({
        id,
        name: 'Carrera nueva',
        short: 'Nueva',
        icon: 'graduation',
        totalUC: 0,
        maxUC: 0,
        activeSemester: 'I',
        semesters: [{ id: 'I', label: 'Semestre I', subjects: [] }],
      });
    });
    setSelected(draft.careers.length);
  };

  const branches = useRef<HTMLDivElement>(null);
  const goBranches = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    branches.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <>
      <SectionTitle
        title="Carreras y asignaturas"
        description="Pensum, asesores, planes de curso y notas de cada carrera."
        actions={
          <>
            <Button Icon={ListTree} onClick={goBranches}>
              Ramas del menú
            </Button>
            <Button tone="primary" Icon={Plus} onClick={addCareer}>
              Agregar carrera
            </Button>
          </>
        }
      />
      <Select
        label="Carrera a editar"
        className="mb-5 w-full max-w-sm"
        value={String(index)}
        onChange={v => setSelected(Number(v))}
        options={groupCareers(draft).flatMap(g =>
          g.careers.map(c => ({ value: String(draft.careers.indexOf(c)), label: `${c.short || 'Sin nombre'} (${c.id})`, group: g.label })),
        )}
      />
      <CareerEditor key={`${index}-${draft.careers.length}`} index={index} />
      <div ref={branches} className="mt-5 scroll-mt-20">
        <Branches />
      </div>
    </>
  );
}
