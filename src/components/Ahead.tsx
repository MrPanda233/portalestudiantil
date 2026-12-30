// Asignaturas cuyo trabajo ya viene en el plan de curso: se pueden ir haciendo sin esperar a que lo publiquen.
// Se marcan en el panel (Carreras, asignatura, "El trabajo ya está en el plan de curso").
import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ChevronDown, Download, Eye, Info, ListChecks, NotebookPen } from 'lucide-react';
import { planDownloadUrl, planViewUrl, worksToPublish, type Career, type Subject } from '../../shared/content';
import { careerEntries, validPicks } from '../../shared/enroll';
import { NO_ADVISOR, useContent, type EvalView } from '../content/ContentContext';
import { formatWeekday } from '../lib/dates';
import { useEnrollMarks, type Marks } from '../lib/enrollStore';
import { WorkStatus } from './WorkStatus';
import { EASE_OUT, SectionHeading, SubjectTag } from './ui';

interface Item {
  subject: Subject;
  semester: string;
  next?: EvalView; // la próxima entrega cargada en el cronograma, si hay
}

// Hay algo que mostrar: la pestaña solo aparece entonces.
export const hasAhead = (careers: { semesters: { subjects: Subject[] }[] }[]) =>
  careers.some(c => c.semesters.some(s => s.subjects.some(x => x.inPlan)));

const nextFor = (evaluations: EvalView[], code: string, career: string, today: string) =>
  evaluations.filter(e => e.code === code && e.careers.includes(career) && e.due >= today).sort((a, b) => a.due.localeCompare(b.due))[0];

const enrollLink =
  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-brand-700 ring-1 ring-inset ring-blue-200 transition-colors hover:bg-blue-50';

// Lo que marcó en "¿Qué puedo inscribir?": de esas, cuáles puede ir haciendo ya.
function Mine({ career, marks, today }: { career?: Career; marks?: Marks; today: string }) {
  const { evaluations, content } = useContent();
  const closed = content.enroll?.closed;
  const picked = useMemo(() => {
    if (!career || !marks) return [];
    const entries = careerEntries(career);
    return validPicks(entries, marks, closed).map((code): Item => {
      const { subject, semester } = entries.get(code)!;
      return { subject, semester, next: nextFor(evaluations, code, career.id, today) };
    });
  }, [career, marks, evaluations, closed, today]);

  if (!career || picked.length === 0)
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50 px-4 py-3 ring-1 ring-blue-200">
        <p className="min-w-0 flex-1 basis-60 text-sm leading-relaxed text-blue-950">
          {marks?.done.length
            ? 'Ya marcaste lo que aprobaste. Marca también lo que vas a inscribir y aquí te salen las que puedes adelantar.'
            : 'Marca lo que vas a inscribir y aquí te salen las tuyas de primeras.'}
        </p>
        <a href="#inscribir" className={enrollLink}>
          <ListChecks className="h-4 w-4" aria-hidden="true" /> Marcarlas
        </a>
      </div>
    );

  const ready = picked.filter(i => i.subject.inPlan);
  const rest = picked.filter(i => !i.subject.inPlan);
  const title =
    ready.length === 0
      ? 'De lo que vas a inscribir todavía no hay nada para adelantar'
      : rest.length === 0
        ? ready.length === 1
          ? 'Ya puedes adelantar la que vas a inscribir'
          : `Ya puedes adelantar las ${ready.length} que vas a inscribir`
        : `Ya puedes adelantar ${ready.length} de las ${picked.length} que vas a inscribir`;
  return (
    <section aria-labelledby="lo-tuyo" className="mb-6 overflow-hidden rounded-2xl bg-white ring-2 ring-brand-600">
      <div className="flex flex-wrap items-center gap-3 bg-blue-50 px-4 py-3.5">
        <m.span
          initial={{ scale: 0.8, rotate: -14 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 14, delay: 0.15 }}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white"
        >
          <NotebookPen className="h-5 w-5" aria-hidden="true" />
        </m.span>
        <div className="min-w-0 flex-1 basis-52">
          <h3 id="lo-tuyo" className="font-bold leading-snug text-ink">
            {title}
          </h3>
          <p className="text-sm text-slate-700">
            {career.short} ({career.id}), por lo que marcaste.
          </p>
        </div>
        <a href="#inscribir" className={enrollLink}>
          Cambiar
        </a>
      </div>
      {ready.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {ready.map((item, i) => (
            <Row key={item.subject.code} item={item} order={i} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <p className="border-t border-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-600">
          {rest.length === 1 ? 'Esta espera' : 'Estas esperan'} por el cronograma:{' '}
          {rest.map(i => `${i.subject.code} ${i.subject.name}`).join(', ')}.
        </p>
      )}
    </section>
  );
}

// Con `order` la fila entra una detrás de otra (las del aviso de arriba).
function Row({ item, order, tag }: { item: Item; order?: number; tag?: string }) {
  const api = useContent();
  const { subject, semester, next } = item;
  const who = api.who(subject.advisor);
  return (
    <m.li
      initial={order === undefined ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT, delay: 0.12 + (order ?? 0) * 0.05 }}
      className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6"
    >
      <div className="flex min-w-0 items-start gap-3">
        <SubjectTag code={subject.code} advisor={subject.advisor} />
        <div className="min-w-0">
          <p className="font-bold leading-snug text-ink">
            {subject.name}
            {tag && <span className="ml-2 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{tag}</span>}
          </p>
          <p className="text-sm text-slate-600">
            {semester}, {who ? `${who.person.name}${who.central ? ' (nivel central)' : ''}` : NO_ADVISOR}
          </p>
          <WorkStatus subject={subject} />
          {next && (
            <p className="mt-1 text-xs text-slate-600">
              Próxima entrega: <strong className="text-slate-800">{next.evalType}</strong>, {formatWeekday(next.due)}
            </p>
          )}
          {subject.note && (
            <p className="mt-1.5 flex max-w-2xl items-start gap-1.5 rounded-lg bg-blue-50 px-2.5 py-2 text-xs leading-relaxed text-blue-950">
              <Info className="mt-px h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" /> {subject.note}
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
            aria-label={`Vista previa del plan de curso de ${subject.name}`}
            data-title={`${subject.code} ${subject.name}`}
          >
            <Eye className="h-4 w-4" aria-hidden="true" /> Vista previa
          </a>
        </div>
      ) : (
        <p className="pl-11 text-sm text-slate-500 lg:pl-0">Plan de curso por cargar</p>
      )}
    </m.li>
  );
}

export function Ahead({ today }: { today: string }) {
  const { careers, evaluations, content } = useContent();
  const { saved } = useEnrollMarks();
  const enrollOn = !content.enroll?.hidden;
  const mine = enrollOn ? careers.find(c => c.id === saved.career) : undefined;
  const marks = mine && saved.marks[mine.id];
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
                next: nextFor(evaluations, s.code, c.id, today),
              })),
          ),
        }))
        .filter(g => g.items.length > 0)
        // La carrera del estudiante va de primera.
        .sort((a, b) => Number(b.id === mine?.id) - Number(a.id === mine?.id)),
    [careers, evaluations, today, mine?.id],
  );

  return (
    <section className="mb-10">
      <SectionHeading Icon={NotebookPen} title="Para adelantar" />
      <p className="mb-5 max-w-3xl text-sm leading-relaxed text-slate-600">
        Descarga el plan de curso y ve haciendo lo que ya está. Se entrega igual en la fecha del cronograma.
      </p>

      {enrollOn && <Mine career={mine} marks={marks} today={today} />}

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
                      {[
                        { title: 'Puedes hacerla completa', items: g.items.filter(i => !worksToPublish(i.subject).count) },
                        { title: 'Adelantas una parte y esperas la otra', items: g.items.filter(i => worksToPublish(i.subject).count) },
                      ]
                        .filter(part => part.items.length > 0)
                        .map(part => (
                          <div key={part.title} className="border-b border-slate-100 last:border-b-0">
                            <h4 className="px-4 pt-4 text-sm font-bold text-brand-800">
                              {part.title} <span className="font-normal tabular-nums text-slate-500">({part.items.length})</span>
                            </h4>
                            <ul className="divide-y divide-slate-100">
                              {part.items.map(item => (
                                <Row
                                  key={`${item.semester}-${item.subject.code}`}
                                  item={item}
                                  tag={g.id === mine?.id && marks?.done.includes(item.subject.code) ? 'Ya la aprobaste' : undefined}
                                />
                              ))}
                            </ul>
                          </div>
                        ))}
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
