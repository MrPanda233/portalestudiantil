// Directorio de asesores agrupado por carrera: en cada una, los asesores con los códigos que dan en ella.
// Los códigos de la carga que no están en ninguna carrera del sitio van en "Otras asignaturas".
// Un solo buscador por nombre, correo, código o asignatura.
import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { Building2, ChevronDown, Users } from 'lucide-react';
import type { Person } from '../../shared/content';
import { useContent } from '../content/ContentContext';
import { Blogs } from './Blogs';
import { fold, NoMatches, SearchField } from './FilterBar';
import { CopyButton, EASE_OUT, EmailLink, SectionHeading, SubjectTag } from './ui';

interface AdvisorEntry {
  advisor: Person;
  // Una por código, ordenadas. Los códigos de la carga que no están en ninguna carrera del sitio van sin nombre.
  subjects: { code: string; name: string }[];
}

function AdvisorRow({ entry, q }: { entry: AdvisorEntry; q: string }) {
  const { advisor, subjects } = entry;
  return (
    <li className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <p className="text-sm font-bold leading-snug text-ink">{advisor.name}</p>
        <ul className="mt-1.5 flex max-w-xl flex-wrap gap-1.5" aria-label={`Asignaturas de ${advisor.name}`}>
          {subjects.map(s => (
            <li
              key={s.code}
              title={s.name || undefined}
              className={
                q && (fold(s.code).includes(q) || (s.name && fold(s.name).includes(q)))
                  ? 'rounded-md ring-2 ring-brand-700 ring-offset-1'
                  : undefined
              }
            >
              <SubjectTag code={s.code} advisor={advisor.id} />
              {s.name && <span className="sr-only"> {s.name}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-w-0 items-center sm:justify-end">
        {advisor.email ? (
          <span className="flex min-w-0 items-center">
            <EmailLink email={advisor.email} className="text-sm" />
            <CopyButton text={advisor.email} />
          </span>
        ) : (
          <span className="text-xs text-slate-500">Correo por confirmar en la Unidad Académica</span>
        )}
      </div>
    </li>
  );
}

// "Prof. Elisa Mora" se ordena por "Elisa Mora".
const sortName = (name: string) => name.replace(/^((prof|profa|ing|lic|msc|mgs|dr|dra|abg|econ)\.?\s+)+/i, '');

export function Directory() {
  const api = useContent();
  const { careers, content } = api;
  const [query, setQuery] = useState('');
  // Una carrera abierta a la vez: abrir otra cierra la anterior.
  const [openId, setOpenId] = useState<string | null>(null);
  const toggle = (id: string) => setOpenId(prev => (prev === id ? null : id));
  const q = fold(query.trim());

  // Cada asesor con su carga académica (Asesores en el panel) más lo que tenga asignado en las carreras del sitio.
  const entries = useMemo(() => {
    const names = new Map<string, string>();
    const onSite = new Map<string, Set<string>>();
    for (const c of careers)
      for (const sem of c.semesters)
        for (const sub of sem.subjects) {
          if (!names.has(sub.code)) names.set(sub.code, sub.name);
          if (!sub.advisor) continue;
          const codes = onSite.get(sub.advisor) ?? new Set<string>();
          codes.add(sub.code);
          onSite.set(sub.advisor, codes);
        }
    return content.advisors
      .map(a => ({
        advisor: a,
        subjects: [...new Set([...(a.codes ?? []), ...(onSite.get(a.id) ?? [])])]
          .sort((x, y) => x.localeCompare(y, 'es', { numeric: true }))
          .map(code => ({ code, name: names.get(code) ?? '' })),
      }))
      .filter(e => e.subjects.length > 0)
      .sort((x, y) => sortName(x.advisor.name).localeCompare(sortName(y.advisor.name), 'es'));
  }, [careers, content.advisors]);

  const groups = useMemo(() => {
    const placed = new Set<string>();
    const byCareer = careers.map(c => {
      const codes = new Set(c.semesters.flatMap(sem => sem.subjects.map(s => s.code)));
      codes.forEach(code => placed.add(code));
      return {
        id: c.id,
        title: `${c.name} (${c.id})`,
        rows: entries.map(e => ({ ...e, subjects: e.subjects.filter(s => codes.has(s.code)) })).filter(e => e.subjects.length > 0),
      };
    });
    const others = entries.map(e => ({ ...e, subjects: e.subjects.filter(s => !placed.has(s.code)) })).filter(e => e.subjects.length > 0);
    return others.length ? [...byCareer, { id: 'otras', title: 'Otras asignaturas', rows: others }] : byCareer;
  }, [careers, entries]);

  // Al buscar se filtra con toda la carga del asesor, así sale en cada carrera donde da clases.
  const matches = new Set(
    entries
      .filter(({ advisor, subjects }) =>
        [advisor.name, advisor.email ?? '', ...subjects.flatMap(s => [s.code, s.name])].some(field => fold(field).includes(q)),
      )
      .map(e => e.advisor.id),
  );
  const shownGroups = groups
    .map(g => ({ ...g, rows: q ? g.rows.filter(r => matches.has(r.advisor.id)) : g.rows }))
    .filter(g => g.rows.length > 0);
  const sedeTitle = content.site.sedeName.split(',')[0];
  const sedePlace = content.site.sedeName.split(',').slice(1).join(',').trim();

  return (
    <>
      <Blogs />
      <section className="mb-10">
        <SectionHeading Icon={Users} title="Directorio de asesores" />

        <div className="mb-5 rounded-2xl bg-white p-3 ring-1 ring-slate-200 sm:p-4">
          <SearchField id="directorio-buscar" value={query} onChange={setQuery} placeholder="Asesor, correo, código o asignatura" />
        </div>

        <div className="space-y-4" aria-live="polite">
          {q && shownGroups.length === 0 ? (
            <NoMatches query={query} hint="Prueba con el código de la asignatura o el apellido del asesor." onClear={() => setQuery('')} />
          ) : shownGroups.length === 0 ? (
            <p className="rounded-2xl bg-white px-6 py-8 text-center text-sm text-slate-600 ring-1 ring-slate-200">
              Todavía no hay asesores con asignaturas cargadas.
            </p>
          ) : (
            shownGroups.map(g => {
              // Al buscar se abren solas las carreras con resultados.
              const isOpen = q ? true : openId === g.id;
              return (
                <section key={g.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                  <h3>
                    <button
                      type="button"
                      onClick={() => !q && toggle(g.id)}
                      aria-expanded={isOpen}
                      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-bold text-slate-700 transition-colors ${
                        isOpen ? 'border-b border-slate-100 bg-slate-50' : 'hover:bg-blue-50/60'
                      }`}
                    >
                      <span className="min-w-0 flex-1">{g.title}</span>
                      <span className="shrink-0 text-xs font-normal tabular-nums text-slate-500">
                        {g.rows.length} {g.rows.length === 1 ? 'asesor' : 'asesores'}
                      </span>
                      {!q && (
                        <m.span
                          animate={{ rotate: isOpen ? 180 : 0 }}
                          transition={{ duration: 0.2, ease: EASE_OUT }}
                          className="shrink-0 text-slate-500"
                        >
                          <ChevronDown className="h-5 w-5" aria-hidden="true" />
                        </m.span>
                      )}
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <m.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0, transition: { duration: 0.14 } }}
                        transition={{ duration: 0.24, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <ul className="divide-y divide-slate-100">
                          {g.rows.map(entry => (
                            <AdvisorRow key={entry.advisor.id} entry={entry} q={q} />
                          ))}
                        </ul>
                      </m.div>
                    )}
                  </AnimatePresence>
                </section>
              );
            })
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 grow basis-48">
              <p className="text-sm font-bold text-ink">{sedeTitle}</p>
              {sedePlace && <p className="text-xs text-slate-600">{sedePlace}. Contacto institucional.</p>}
            </div>
            <span className="flex min-w-0 items-center">
              <EmailLink email={content.site.sedeEmail} className="text-sm" />
              <CopyButton text={content.site.sedeEmail} />
            </span>
          </div>
        </div>
      </section>
    </>
  );
}
