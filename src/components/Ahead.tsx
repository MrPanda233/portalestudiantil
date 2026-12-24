// Asignaturas cuyo trabajo ya viene en el plan de curso: se pueden ir haciendo sin esperar a que lo publiquen.
// Se marcan en el panel (Carreras, asignatura, "El trabajo ya está en el plan de curso").
import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ChevronDown, Download, Eye, NotebookPen } from 'lucide-react';
import { planDownloadUrl, planViewUrl, worksToPublish, type Subject } from '../../shared/content';
import { NO_ADVISOR, useContent, type EvalView } from '../content/ContentContext';
import { formatWeekday } from '../lib/dates';
import { EASE_OUT, SectionHeading, SubjectTag } from './ui';

interface Item {
  subject: Subject;
  semester: string;
  next?: EvalView; // la próxima entrega cargada en el cronograma, si hay
}

// Hay algo que mostrar: la pestaña solo aparece entonces.
export const hasAhead = (careers: { semesters: { subjects: Subject[] }[] }[]) =>
  careers.some(c => c.semesters.some(s => s.subjects.some(x => x.inPlan)));

function Row({ item }: { item: Item }) {
  const api = useContent();
  const { subject, semester, next } = item;
  const who = api.who(subject.advisor);
  const works = worksToPublish(subject);
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
      <div className="flex min-w-0 items-start gap-3">
        <SubjectTag code={subject.code} advisor={subject.advisor} />
        <div className="min-w-0">
          <p className="font-bold leading-snug text-ink">{subject.name}</p>
          <p className="text-sm text-slate-600">
            {semester}, {who ? `${who.person.name}${who.central ? ' (nivel central)' : ''}` : NO_ADVISOR}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {next ? (
              <>
                Próxima entrega: <strong className="text-slate-800">{next.evalType}</strong>, {formatWeekday(next.due)}
              </>
            ) : (
              'Todavía sin fecha en el cronograma.'
            )}
          </p>
          {works.count > 0 && (
            <p className="mt-0.5 text-xs text-slate-600">
              <strong className="text-slate-800">{works.text}</strong>{' '}
              {works.count === 1 ? 'no está en el plan: será publicado' : 'no están en el plan: serán publicados'} según el cronograma.
            </p>
          )}
        </div>
      </div>
      {subject.plan ? (
        <div className="flex shrink-0 flex-wrap gap-2 pl-11 lg:pl-0">
          <a
            href={planDownloadUrl(subject.plan)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-800"
            aria-label={`Descargar plan de curso de ${subject.name}`}
          >
            <Download className="h-4 w-4" aria-hidden="true" /> Plan de curso
          </a>
          <a
            href={planViewUrl(subject.plan)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 ring-1 ring-inset ring-blue-200 transition-colors hover:bg-blue-50"
            aria-label={`Ver plan de curso de ${subject.name}`}
          >
            <Eye className="h-4 w-4" aria-hidden="true" /> Ver
          </a>
        </div>
      ) : (
        <p className="pl-11 text-sm text-slate-500 lg:pl-0">Plan de curso por cargar</p>
      )}
    </li>
  );
}

export function Ahead({ today }: { today: string }) {
  const { careers, evaluations } = useContent();
  const [openId, setOpenId] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      careers
        .map(c => ({
          id: c.id,
          title: `${c.name} (${c.id})`,
          items: c.semesters.flatMap(sem =>
            sem.subjects
              .filter(s => s.inPlan)
              .map((s): Item => ({
                subject: s,
                semester: sem.label,
                next: evaluations
                  .filter(e => e.code === s.code && e.careers.includes(c.id) && e.due >= today)
                  .sort((a, b) => a.due.localeCompare(b.due))[0],
              })),
          ),
        }))
        .filter(g => g.items.length > 0),
    [careers, evaluations, today],
  );

  return (
    <section className="mb-10">
      <SectionHeading Icon={NotebookPen} title="Para adelantar" />
      <p className="mb-5 max-w-3xl text-sm leading-relaxed text-slate-600">
        En estas asignaturas el trabajo ya viene en el plan de curso. No hace falta esperar a que lo publiquen: descarga el plan y ve
        avanzando. Entrega en la fecha del cronograma.
      </p>

      {groups.length === 0 ? (
        <p className="rounded-2xl bg-white px-6 py-8 text-center text-sm text-slate-600 ring-1 ring-slate-200">
          Por ahora ninguna asignatura tiene el trabajo en el plan de curso.
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map(g => {
            const isOpen = groups.length === 1 || openId === g.id;
            return (
              <section key={g.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                <h3>
                  <button
                    type="button"
                    onClick={() => setOpenId(prev => (prev === g.id ? null : g.id))}
                    aria-expanded={isOpen}
                    className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-bold text-slate-700 transition-colors ${
                      isOpen ? 'border-b border-slate-100 bg-slate-50' : 'hover:bg-blue-50/60'
                    }`}
                  >
                    <span className="min-w-0 flex-1">{g.title}</span>
                    <span className="shrink-0 text-xs font-normal tabular-nums text-slate-500">
                      {g.items.length} {g.items.length === 1 ? 'asignatura' : 'asignaturas'}
                    </span>
                    {groups.length > 1 && (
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
                        {g.items.map(item => (
                          <Row key={`${item.semester}-${item.subject.code}`} item={item} />
                        ))}
                      </ul>
                    </m.div>
                  )}
                </AnimatePresence>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
