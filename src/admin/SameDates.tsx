// Asignaturas que cambian de código según la carrera pero comparten fechas (175, 176 y 177).
import { useId, useState, type FormEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { byCode, careersWith, findSubject, parseCodes, sameDatesList, type SiteContent } from '../../shared/content';
import { Button, Panel, inputClass, useDraft } from './ui';

// Junta los códigos en un grupo; si alguno ya estaba en otro, los grupos se unen.
function join(groups: string[][], codes: string[]) {
  const touched = groups.filter(g => g.some(c => codes.includes(c)));
  const merged = [...new Set([...touched.flat(), ...codes])].sort(byCode);
  return [...groups.filter(g => !touched.includes(g)), merged];
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

// Códigos distintos con el mismo nombre que todavía no están juntos.
function sameName(d: SiteContent) {
  const names = new Map<string, { name: string; codes: Set<string> }>();
  for (const c of d.careers)
    for (const s of c.semesters)
      for (const x of s.subjects) {
        if (!x.code || !x.name) continue;
        const item = names.get(plain(x.name)) ?? { name: x.name, codes: new Set<string>() };
        item.codes.add(x.code);
        names.set(plain(x.name), item);
      }
  const groups = sameDatesList(d);
  return [...names.values()]
    .map(n => ({ name: n.name, codes: [...n.codes].sort(byCode) }))
    .filter(n => n.codes.length > 1 && !groups.some(g => n.codes.every(c => g.includes(c))));
}

export function SameDates() {
  const { draft, update } = useDraft();
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const groups = sameDatesList(draft);
  const similar = sameName(draft);
  const save = (next: string[][]) => update(d => void (d.sameDates = next));
  const careersOf = (code: string) =>
    careersWith({ careers: draft.careers, sameDates: [] }, code)
      .map(c => c.career)
      .join(', ');

  const add = (e: FormEvent) => {
    e.preventDefault();
    const codes = [...new Set(parseCodes(text))];
    const unknown = codes.filter(c => !findSubject(draft, c));
    if (unknown.length) return setError(`No ${unknown.length === 1 ? 'está' : 'están'} en ninguna carrera: ${unknown.join(', ')}.`);
    if (codes.length < 2) return setError('Escribe al menos dos códigos.');
    save(join(groups, codes));
    setText('');
    setError('');
  };

  return (
    <Panel
      className="mt-4"
      title="La misma asignatura con otro código"
      description="Carga la entrega en uno solo de los códigos y sale en las carreras de todos."
    >
      {groups.length > 0 && (
        <ul className="mb-4 divide-y divide-slate-100">
          {groups.map(g => (
            <li key={g.join()} className="flex items-start gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">
                  <span className="tabular-nums">{g.join(', ')}</span> {findSubject(draft, g[0])?.name}
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  {g.map(c => `${c} en ${careersOf(c) || 'ninguna carrera'}`).join('; ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => save(groups.filter(x => x !== g))}
                aria-label={`Separar ${g.join(', ')}`}
                title="Separar"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="max-w-md">
        <label htmlFor={id} className="mb-1 block text-sm font-bold text-slate-800">
          Unir códigos
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            value={text}
            onChange={e => {
              setText(e.target.value);
              setError('');
            }}
            placeholder="Separados por coma"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            className={inputClass}
          />
          <Button type="submit" disabled={!text.trim()}>
            Unir
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-700">
            {error}
          </p>
        )}
      </form>
      {similar.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand-700 hover:text-brand-800"
          >
            {similar.length} con el mismo nombre y código distinto
            <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {open && (
            <ul className="divide-y divide-slate-100">
              {similar.map(s => (
                <li key={s.codes.join()} className="flex items-center gap-3 py-1.5">
                  <p className="min-w-0 flex-1 text-sm text-slate-700">
                    <span className="font-bold tabular-nums text-ink">{s.codes.join(', ')}</span> {s.name}
                  </p>
                  <Button small onClick={() => save(join(groups, s.codes))} aria-label={`Unir ${s.codes.join(', ')}`}>
                    Unir
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
