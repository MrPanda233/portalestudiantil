// Asesores del Centro Local y correctores de nivel central. Las asignaturas los eligen de estas listas.
// Cada asesor guarda su carga académica (los códigos que da). Con ella el panel sugiere el asesor al
// crear una asignatura y avisa cuando el sitio no coincide con la carga.
import { useState, type KeyboardEvent } from 'react';
import { AlertTriangle, ChevronDown, Palette, Plus, Search, X } from 'lucide-react';
import { byCode, colorFor, COLOR_NAMES, parseCodes, type ColorName, type Person, type SiteContent } from '../../../shared/content';
import { colorOwners } from '../../lib/colorOwners';
import { COLOR_CLASSES } from '../../lib/colors';
import { Badge, Button, ColorPicker, DeleteButton, Empty, Panel, SectionTitle, Text, inputClass, slugify, useDraft } from '../ui';

type ListKey = 'advisors' | 'central';

// Con más carreras que estas, la fila cerrada dice solo cuántas son. El detalle está al abrirla.
const MAX_CAREER_BADGES = 2;

interface Use {
  career: string; // id de la carrera
  short: string;
  code: string;
  name: string;
}

// Asignaturas del sitio que tienen a esta persona, una vez por carrera.
function usage(d: SiteContent, key: ListKey, id: string): Use[] {
  const field = key === 'advisors' ? 'advisor' : 'central';
  const seen = new Set<string>();
  const out: Use[] = [];
  for (const c of d.careers)
    for (const s of c.semesters)
      for (const x of s.subjects) {
        const k = `${c.id}|${x.code}`;
        // Alguien de nivel central también puede estar puesto como asesor cuando no se publicó uno.
        if ((x[field] === id || (key === 'central' && x.advisor === id)) && !seen.has(k)) {
          seen.add(k);
          out.push({ career: c.id, short: c.short, code: x.code, name: x.name });
        }
      }
  return out;
}

// Agrupa por carrera, por ejemplo "280: 177, 179, 733".
function byCareer(uses: Use[]) {
  const groups = new Map<string, { career: string; short: string; items: Use[] }>();
  for (const u of uses) {
    const g = groups.get(u.career) ?? { career: u.career, short: u.short, items: [] };
    g.items.push(u);
    groups.set(u.career, g);
  }
  return [...groups.values()].map(g => ({ ...g, items: g.items.sort((a, b) => byCode(a.code, b.code)) }));
}

// Asignaturas del sitio con un código de su carga, pero asignadas a otro asesor que no lo tiene en la suya.
function heldByOthers(d: SiteContent, p: Person) {
  const out: (Use & { holder: string })[] = [];
  if (!p.codes?.length) return out;
  for (const c of d.careers)
    for (const s of c.semesters)
      for (const x of s.subjects) {
        if (!p.codes.includes(x.code) || x.advisor === p.id) continue;
        const holder = d.advisors.find(a => a.id === x.advisor);
        if (holder?.codes?.includes(x.code)) continue; // los dos la tienen en su carga: no es un error
        if (!out.some(o => o.career === c.id && o.code === x.code))
          out.push({ career: c.id, short: c.short, code: x.code, name: x.name, holder: holder?.name ?? 'nadie' });
      }
  return out;
}

const tagClass = (d: SiteContent, code: string, advisorId?: string) => COLOR_CLASSES[colorFor(d, code, advisorId) ?? 'slate'].tag;

// Da un color a cada asesor que no tiene, empezando por los que nadie usa. Si se acaban, repite el menos usado.
function shareColors(d: SiteContent) {
  const count = new Map<ColorName, number>(COLOR_NAMES.filter(c => c !== 'slate').map(c => [c, 0]));
  for (const a of d.advisors) if (a.color) count.set(a.color, (count.get(a.color) ?? 0) + 1);
  for (const a of d.advisors) {
    if (a.color) continue;
    const [least] = [...count.entries()].sort((x, y) => x[1] - y[1]);
    a.color = least[0];
    count.set(least[0], least[1] + 1);
  }
}

function CodeChip({ d, use, advisorId }: { d: SiteContent; use: Use; advisorId?: string }) {
  return (
    <span
      title={use.name}
      className={`inline-flex min-w-10 justify-center rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset ${tagClass(d, use.code, advisorId)}`}
    >
      {use.code}
    </span>
  );
}

// Lista editable de códigos: se escriben o se pegan varios de una vez ("175-177-179").
function CodeEditor({ codes, onChange, onSite }: { codes: string[]; onChange: (codes: string[]) => void; onSite: Set<string> }) {
  const [text, setText] = useState('');
  const merge = (raw: string) => {
    const more = parseCodes(raw);
    if (more.length) onChange([...new Set([...codes, ...more])].sort(byCode));
    setText('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      merge(text);
    } else if (e.key === 'Backspace' && !text && codes.length) {
      onChange(codes.slice(0, -1));
    }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white p-2 ring-1 ring-inset ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
        {codes.map(code => (
          <span
            key={code}
            className={`inline-flex items-center gap-0.5 rounded-md py-0.5 pl-2 pr-0.5 text-xs font-bold tabular-nums ring-1 ring-inset ${
              onSite.has(code) ? 'bg-blue-50 text-blue-900 ring-blue-200' : 'bg-slate-50 text-slate-700 ring-slate-200'
            }`}
          >
            {code}
            <button
              type="button"
              onClick={() => onChange(codes.filter(c => c !== code))}
              aria-label={`Quitar ${code} de su carga`}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-white hover:text-red-700"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => merge(text)}
          onPaste={e => {
            e.preventDefault();
            merge(`${text} ${e.clipboardData.getData('text')}`);
          }}
          inputMode="numeric"
          maxLength={400}
          placeholder={codes.length ? 'Agregar código' : 'Escribe o pega: 175-177-179'}
          aria-label="Agregar códigos a su carga académica"
          className="min-h-9 min-w-32 flex-1 bg-transparent px-1 text-sm text-ink placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        Puedes pegar la lista completa. En azul salen las que ya están en el sitio.
      </p>
    </div>
  );
}

function PersonRow({
  listKey,
  index,
  open,
  onToggle,
  withLink,
}: {
  listKey: ListKey;
  index: number;
  open: boolean;
  onToggle: () => void;
  withLink?: boolean;
}) {
  const { draft, update } = useDraft();
  const p = draft[listKey][index];
  const isAdvisor = listKey === 'advisors';
  const used = usage(draft, listKey, p.id);
  const groups = byCareer(used);
  const codes = p.codes ?? [];
  const onSite = new Set(used.map(u => u.code));
  // Asignaturas que le pusiste en el sitio pero no están en su carga.
  const notInLoad = isAdvisor && codes.length ? used.filter(u => !codes.includes(u.code)) : [];
  const others = isAdvisor ? heldByOthers(draft, p) : [];
  const warnings = notInLoad.length + others.length;
  // Códigos suyos que tienen un color elegido en la asignatura: ese manda sobre el del asesor.
  const ownColor = isAdvisor ? [...new Set([...codes, ...used.map(u => u.code)])].filter(c => draft.colors[c]).sort(byCode) : [];
  const set = (recipe: (x: Person) => void) => update(d => recipe(d[listKey][index]));

  const summary = (
    <>
      {groups.length > MAX_CAREER_BADGES ? (
        <span className="inline-flex" title={groups.map(g => `${g.career}: ${g.items.length}`).join(', ')}>
          <Badge tone="blue">En {groups.length} carreras</Badge>
        </span>
      ) : (
        groups.map(g => (
          <Badge key={g.career} tone="blue">
            {g.career} · {g.items.length}
          </Badge>
        ))
      )}
      {isAdvisor && codes.length > 0 && <Badge>{codes.length} en su carga</Badge>}
      {used.length === 0 && codes.length === 0 && <Badge>Sin uso</Badge>}
    </>
  );

  return (
    <li className="@container py-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-1 text-left hover:bg-slate-50"
        >
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink wrap-anywhere">{p.name || 'Sin nombre'}</span>
            <span className="block text-xs text-slate-500 wrap-anywhere">{p.email ?? 'Correo por confirmar'}</span>
          </span>
          <span className="hidden shrink-0 items-center justify-end gap-1 @lg:flex">{summary}</span>
          {warnings > 0 && (
            <span title="Hay diferencias entre su carga académica y el sitio">
              <Badge tone="amber">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {warnings}
              </Badge>
            </span>
          )}
        </button>
        <DeleteButton
          what={p.name || 'este registro'}
          disabled={used.length > 0}
          reason={`Está asignado a ${used.map(u => `${u.code} (${u.career})`).join(', ')}. Cámbialo primero en Carreras.`}
          onConfirm={() =>
            update(d => {
              d[listKey].splice(index, 1);
            })
          }
        />
      </div>

      {/* Si la fila es angosta, el resumen va debajo del nombre. */}
      {!open && <div className="flex flex-wrap gap-1 pb-2 pl-8 empty:hidden @lg:hidden">{summary}</div>}

      {open && (
        <div className="mb-3 mt-1 space-y-4 rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
          <div className="grid gap-3 sm:grid-cols-2">
            <Text
              label="Nombre"
              value={p.name}
              maxLength={100}
              onChange={v =>
                set(x => {
                  x.name = v;
                })
              }
              onBlur={() => {
                // Una persona nueva toma su identificador del nombre la primera vez.
                if (p.id.startsWith('nuevo') && p.name.trim() && used.length === 0) {
                  update(d => {
                    d[listKey][index].id = slugify(
                      p.name,
                      d[listKey].filter((_, j) => j !== index).map(x => x.id),
                    );
                  });
                }
              }}
            />
            <Text
              label="Correo"
              type="email"
              inputMode="email"
              value={p.email}
              maxLength={120}
              onChange={v =>
                set(x => {
                  if (v.trim()) x.email = v.trim();
                  else delete x.email;
                })
              }
            />
            {withLink && (
              <Text
                label="Sitio web o blog (opcional)"
                type="url"
                inputMode="url"
                className="sm:col-span-2"
                value={p.link}
                maxLength={500}
                placeholder="https://"
                onChange={v =>
                  set(x => {
                    if (v.trim()) x.link = v.trim();
                    else delete x.link;
                  })
                }
                hint="Sale el botón «Blog del asesor» en sus asignaturas."
              />
            )}
          </div>

          {isAdvisor && (
            <div>
              <ColorPicker
                label="Color de sus asignaturas"
                value={p.color}
                preview={codes[0] ?? used[0]?.code ?? 'Aa'}
                owners={colorOwners(draft, p.id)}
                onClear={() =>
                  set(x => {
                    delete x.color;
                  })
                }
                onChange={v =>
                  set(x => {
                    if (v === 'slate') delete x.color;
                    else x.color = v;
                  })
                }
                hint="Sus asignaturas salen de este color en todo el sitio."
              />
              {ownColor.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>Con color propio, no cambian: {ownColor.join(', ')}.</span>
                  <button
                    type="button"
                    className="font-bold text-brand-700 underline underline-offset-2"
                    onClick={() =>
                      update(d => {
                        for (const c of ownColor) delete d.colors[c];
                      })
                    }
                  >
                    Que usen el de este asesor
                  </button>
                </div>
              )}
            </div>
          )}

          {isAdvisor && (
            <div>
              <p className="mb-1 text-sm font-bold text-slate-800">Carga académica ({codes.length})</p>
              <CodeEditor
                codes={codes}
                onSite={onSite}
                onChange={next =>
                  set(x => {
                    if (next.length) x.codes = next;
                    else delete x.codes;
                  })
                }
              />
            </div>
          )}

          <div>
            <p className="mb-1.5 text-sm font-bold text-slate-800">En el sitio</p>
            {groups.length === 0 ? (
              <p className="text-sm text-slate-600">Todavía no tiene asignaturas en ninguna carrera.</p>
            ) : (
              <dl className="space-y-1.5">
                {groups.map(g => (
                  <div key={g.career} className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-start">
                    <dt className="pt-0.5 text-xs font-bold text-slate-600">
                      {g.career} · {g.short} ({g.items.length})
                    </dt>
                    <dd className="flex flex-wrap gap-1">
                      {g.items.map(u => (
                        <CodeChip key={u.code} d={draft} use={u} advisorId={isAdvisor ? p.id : undefined} />
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {notInLoad.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-200">
              <p className="min-w-0 flex-1 text-sm text-amber-950">
                <span className="font-bold">Le asignaste en el sitio, pero no están en su carga:</span>{' '}
                {notInLoad.map(u => `${u.code} (${u.career})`).join(', ')}.
              </p>
              <Button
                small
                onClick={() =>
                  set(x => {
                    x.codes = [...new Set([...(x.codes ?? []), ...notInLoad.map(u => u.code)])].sort(byCode);
                  })
                }
              >
                Agregarlas a su carga
              </Button>
            </div>
          )}
          {others.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-200">
              <p className="min-w-0 flex-1 text-sm text-amber-950">
                <span className="font-bold">Están en su carga, pero en el sitio las tiene otro asesor:</span>{' '}
                {others.map(o => `${o.code} (${o.career}, ${o.holder})`).join('; ')}.
              </p>
              <Button
                small
                onClick={() =>
                  update(d => {
                    for (const o of others)
                      d.careers
                        .find(c => c.id === o.career)
                        ?.semesters.forEach(s =>
                          s.subjects.forEach(x => {
                            if (x.code === o.code) x.advisor = p.id;
                          }),
                        );
                  })
                }
              >
                Pasárselas
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function PersonList({
  listKey,
  title,
  description,
  withLink,
}: {
  listKey: ListKey;
  title: string;
  description: string;
  withLink?: boolean;
}) {
  const { draft, update } = useDraft();
  const [query, setQuery] = useState('');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const people = draft[listKey];
  const q = query.trim().toLowerCase();
  const shown = people
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p }) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.email ?? '').includes(q) ||
        Boolean(p.codes?.includes(q)) ||
        usage(draft, listKey, p.id).some(u => u.code === q),
    );

  const add = () => {
    update(d => {
      d[listKey].unshift({
        id: slugify(
          'nuevo',
          d[listKey].map(p => p.id),
        ),
        name: '',
      });
    });
    setQuery('');
    setOpenIndex(0);
  };

  const withoutColor = listKey === 'advisors' ? people.filter(p => !p.color).length : 0;

  return (
    <Panel
      title={title}
      description={description}
      actions={
        <>
          {withoutColor > 0 && (
            <Button
              Icon={Palette}
              onClick={() =>
                update(d => {
                  shareColors(d);
                })
              }
            >
              Dar color a {withoutColor === 1 ? '1 asesor' : `${withoutColor} asesores`}
            </Button>
          )}
          <Button Icon={Plus} onClick={add}>
            Agregar
          </Button>
        </>
      }
    >
      {people.length > 6 && (
        <div className="relative mb-2 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={listKey === 'advisors' ? 'Buscar por nombre, correo o código' : 'Buscar por nombre o correo'}
            maxLength={60}
            aria-label={`Buscar en ${title}`}
            className={`${inputClass} pl-9`}
          />
        </div>
      )}
      {people.length === 0 ? (
        <Empty>Lista vacía.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map(({ i }) => (
            <PersonRow
              key={i}
              listKey={listKey}
              index={i}
              withLink={withLink}
              open={openIndex === i}
              onToggle={() => setOpenIndex(openIndex === i ? null : i)}
            />
          ))}
          {shown.length === 0 && <li className="py-6 text-center text-sm text-slate-600">Nadie coincide con "{query}".</li>}
        </ul>
      )}
    </Panel>
  );
}

export default function People() {
  return (
    <>
      <SectionTitle title="Asesores" description="Si no tiene correo, sale «Correo por confirmar»." />
      <div className="space-y-5">
        <PersonList
          listKey="advisors"
          title="Asesores del Centro Local"
          description="La carga académica sirve para sugerirlo cuando agregas asignaturas."
          withLink
        />
        <PersonList listKey="central" title="Correctores de nivel central" description="Corrigen TP y TSP de algunas asignaturas." />
      </div>
    </>
  );
}
