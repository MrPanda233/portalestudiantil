// "Consulta de notas": dónde se consultan y las listas que entregan los profesores. Se edita en el panel.
import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ChevronDown, Eye, FileText, Files, Image, ScrollText } from 'lucide-react';
import { RESULTS_NOTE, lapsoOf, type ResultFile, type ResultsSettings, type Subject } from '../../shared/content';
import { useContent } from '../content/ContentContext';
import { fileSize } from '../lib/fileSize';
import { LinkCards } from './Blogs';
import { FilePreview } from './FilePreview';
import { fold, NoMatches, SearchField } from './FilterBar';
import { EASE_OUT, SectionHeading, SubjectTag } from './ui';

const SEARCH_FROM = 9; // con menos archivos se ven todos de un vistazo

export const hasResults = (r?: ResultsSettings) => Boolean(r && !r.hidden && (r.links.length || r.files.length));

const shortDate = (key: string) =>
  new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${key}T12:00:00Z`),
  );

function FileList({ files, subjects }: { files: ResultFile[]; subjects: Map<string, Subject> }) {
  const [shown, setShown] = useState<ResultFile | null>(null);
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {files.map(f => {
          const Icon = f.kind === 'pdf' ? FileText : Image;
          const subject = subjects.get(f.code ?? '');
          return (
            <li key={f.file}>
              <button
                type="button"
                onClick={() => setShown(f)}
                aria-haspopup="dialog"
                data-m="Lista de notas"
                className="group flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-blue-50/60"
              >
                <Icon className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold leading-snug text-ink [overflow-wrap:anywhere] group-hover:text-brand-800">
                    {f.title}
                  </span>
                  {subject && fold(subject.name) !== fold(f.title) && <span className="block text-sm text-slate-600">{subject.name}</span>}
                  <span className="block text-xs tabular-nums text-slate-600">
                    {shortDate(f.date)} · {f.kind === 'pdf' ? 'PDF' : 'Imagen'}, {fileSize(f.bytes)}
                  </span>
                </span>
                {f.code && <SubjectTag code={f.code} advisor={subject?.advisor} />}
                <Eye className="h-5 w-5 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {shown && <FilePreview key={shown.file} file={shown} onClose={() => setShown(null)} />}
    </>
  );
}

function ResultFiles({ files, note }: { files: ResultFile[]; note?: string }) {
  const { content, careers } = useContent();
  const [query, setQuery] = useState('');
  const subjects = new Map(careers.flatMap(c => c.semesters.flatMap(s => s.subjects.map(x => [x.code, x] as const))));
  const q = fold(query.trim());
  const found = files.filter(
    f => !q || [f.title, f.code ?? '', subjects.get(f.code ?? '')?.name ?? ''].some(text => fold(text).includes(q)),
  );

  // Por lapso, del más nuevo al más viejo; dentro, la más reciente primero.
  const byLapso = new Map<string, ResultFile[]>();
  for (const f of [...found].sort((a, b) => b.date.localeCompare(a.date))) {
    const id = lapsoOf(content, f.date);
    byLapso.set(id, [...(byLapso.get(id) ?? []), f]);
  }
  const groups = [...byLapso];
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const openId = picked === undefined ? groups[0]?.[0] : picked;

  return (
    <section>
      <SectionHeading Icon={Files} title="Listas de los profesores" />
      <p className="-mt-2 mb-4 max-w-2xl whitespace-pre-line text-sm text-slate-600">{note ?? RESULTS_NOTE}</p>
      {files.length >= SEARCH_FROM && (
        <div className="mb-4 rounded-2xl bg-white p-3 ring-1 ring-slate-200 sm:p-4">
          <SearchField id="notas-buscar" value={query} onChange={setQuery} placeholder="Código o asignatura" />
        </div>
      )}
      <div className="space-y-3">
        {groups.length === 0 && <NoMatches query={query} hint="Prueba con el código de la asignatura." onClear={() => setQuery('')} />}
        {groups.length === 1 && (
          <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            <FileList files={groups[0][1]} subjects={subjects} />
          </div>
        )}
        {groups.length > 1 &&
          groups.map(([id, items]) => {
            const isOpen = q ? true : openId === id;
            return (
              <section key={id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                <h3>
                  <button
                    type="button"
                    onClick={() => !q && setPicked(isOpen ? null : id)}
                    aria-expanded={isOpen}
                    className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-bold text-slate-700 transition-colors ${isOpen ? 'border-b border-slate-100 bg-slate-50' : 'hover:bg-blue-50/60'}`}
                  >
                    <span className="min-w-0 flex-1">Lapso {id}</span>
                    <span className="shrink-0 text-xs font-normal tabular-nums text-slate-600">
                      {items.length} {items.length === 1 ? 'lista' : 'listas'}
                    </span>
                    {!q && (
                      <ChevronDown
                        className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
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
                      <FileList files={items} subjects={subjects} />
                    </m.div>
                  )}
                </AnimatePresence>
              </section>
            );
          })}
      </div>
    </section>
  );
}

export function Results() {
  const { content } = useContent();
  const r = content.results;
  if (!r) return null;
  return (
    <div className="mb-10 space-y-10">
      <section>
        <SectionHeading Icon={ScrollText} title="Consulta de notas" />
        {r.intro && <p className="-mt-2 mb-4 max-w-2xl whitespace-pre-line text-sm text-slate-600">{r.intro}</p>}
        {r.links.length > 0 && <LinkCards items={r.links} />}
      </section>
      {r.files.length > 0 && <ResultFiles files={r.files} note={r.note} />}
    </div>
  );
}
