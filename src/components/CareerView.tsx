import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  CalendarClock,
  CalendarDays,
  Download,
  Eye,
  FolderDown,
  Globe,
  GraduationCap,
  Info,
  Link2,
  ListChecks,
  NotebookPen,
} from 'lucide-react';
import { planDownloadUrl, planViewUrl, worksToPublish, type Career, type Subject } from '../../shared/content';
import { NO_ADVISOR, useContent } from '../content/ContentContext';
import { rememberCareer } from '../lib/enrollStore';
import { NextAlert, ScheduleList } from './Schedule';
import { Chips, CopyButton, EASE_OUT, EmailLink, SectionHeading, SubjectTag, useUi } from './ui';

function SubjectRow({ subject }: { subject: Subject }) {
  const api = useContent();
  const who = api.who(subject.advisor);
  const advisor = who?.person;
  const central = api.central(subject.central);
  const works = worksToPublish(subject);
  return (
    <li className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
      <div className="flex min-w-0 items-start gap-3">
        <SubjectTag code={subject.code} advisor={subject.advisor} />
        <div className="min-w-0">
          <p className="font-bold leading-snug text-ink">{subject.name}</p>
          <p className="text-sm text-slate-600">
            {subject.uc} U.C.{subject.prereq ? `, requiere ${subject.prereq}` : ''}
          </p>
          {advisor ? (
            <div className="mt-1 text-sm text-slate-700">
              <span className="font-bold">{advisor.name}</span>
              {who.central && (
                <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] font-bold text-slate-600 ring-1 ring-inset ring-slate-200">
                  Nivel central
                </span>
              )}
              {advisor.email ? (
                <span className="ml-1 inline-flex items-center">
                  <EmailLink email={advisor.email} className="text-xs" />
                  <CopyButton text={advisor.email} />
                </span>
              ) : (
                <span className="ml-1 text-xs text-slate-500">(correo por confirmar)</span>
              )}
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-500">{NO_ADVISOR}</p>
          )}
          {subject.inPlan && (
            <a
              href="#adelantar"
              className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" /> El trabajo ya está en el plan: puedes adelantarlo
            </a>
          )}
          {works.count > 0 && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-700">
              <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
              <span>
                <strong className="text-ink">{works.text}</strong> {works.count === 1 ? 'será publicado' : 'serán publicados'} según el
                cronograma
              </span>
            </p>
          )}
          {subject.note && (
            <p className="mt-1.5 flex max-w-2xl items-start gap-1.5 rounded-lg bg-blue-50 px-2.5 py-2 text-xs leading-relaxed text-blue-950">
              <Info className="mt-px h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" /> {subject.note}
            </p>
          )}
          {subject.byLink && (
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700">
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Se entrega por enlace compartido
            </p>
          )}
          {central && (
            <p className="text-xs text-slate-600">
              Corrige TP y TSP en nivel central: <span className="font-bold">{central.name}</span>
              {central.email && (
                <>
                  , <EmailLink email={central.email} />
                </>
              )}
            </p>
          )}
        </div>
      </div>
      {subject.plan ? (
        <div className="flex shrink-0 flex-wrap gap-2 pl-11 lg:pl-0">
          {advisor?.link && (
            <a
              href={advisor.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-800"
            >
              <Globe className="h-4 w-4" aria-hidden="true" /> Blog del asesor
            </a>
          )}
          <a
            href={planDownloadUrl(subject.plan)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-sm font-bold transition-colors ${advisor?.link ? 'text-brand-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-50' : 'bg-brand-700 text-white hover:bg-brand-800'}`}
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
        <p className="pl-11 text-sm text-slate-500 lg:pl-0">Sin plan de curso</p>
      )}
    </li>
  );
}

export function CareerView({ career, today }: { career: Career; today: string }) {
  const { notify } = useUi();
  const { content } = useContent();
  const careerId = career.id;
  const lapso = content.lapso.id;
  const [semesterId, setSemesterId] = useState(career.activeSemester);
  const semester = career.semesters.find(s => s.id === semesterId) ?? career.semesters[0];
  const isActive = semester.id === career.activeSemester;
  const totalUC = semester.subjects.reduce((sum, s) => sum + s.uc, 0);

  return (
    <>
      <NextAlert career={careerId} today={today} />

      <section className="mb-6 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink sm:text-xl">
              <GraduationCap className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
              {career.name} ({career.id})
            </h2>
            <p className="text-sm text-slate-600">
              {career.totalUC} U.C. en total. Máximo {career.maxUC} U.C. por semestre.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!content.enroll?.hidden && (
              <a
                href="#inscribir"
                onClick={() => rememberCareer(careerId)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 ring-1 ring-inset ring-blue-200 transition-colors hover:bg-blue-50"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" /> ¿Qué puedo inscribir?
              </a>
            )}
            {career.plansFolder && (
              <a
                href={career.plansFolder}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 ring-1 ring-inset ring-blue-200 transition-colors hover:bg-blue-50"
              >
                <FolderDown className="h-4 w-4" aria-hidden="true" /> Todos los planes
              </a>
            )}
          </div>
        </div>
      </section>

      <div className="mb-4">
        <Chips
          id={`semestre-${careerId}`}
          label="Elegir semestre"
          value={semester.id}
          options={career.semesters.map(s => ({
            id: s.id,
            label: s.label,
            hint: s.id === career.activeSemester ? lapso : undefined,
          }))}
          onChange={id => {
            setSemesterId(id);
            notify('Semestre seleccionado', career.semesters.find(s => s.id === id)!.label);
          }}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={semester.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-bold text-ink">
              {semester.label}
              {isActive ? `, lapso ${lapso}` : ''}
            </h3>
            <p className="text-sm tabular-nums text-slate-600">
              {semester.subjects.length} asignaturas, {totalUC} U.C.
            </p>
          </div>
          {semester.note && <p className="mb-3 max-w-3xl text-sm text-slate-600">{semester.note}</p>}

          {semester.subjects.length > 0 ? (
            <ul className="mb-8 divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              {semester.subjects.map(subject => (
                <SubjectRow key={subject.code} subject={subject} />
              ))}
            </ul>
          ) : (
            <p className="mb-8 rounded-2xl bg-white p-6 text-center text-sm text-slate-600 ring-1 ring-slate-200">
              Este semestre todavía no tiene asignaturas cargadas.
            </p>
          )}

          {isActive && (
            <>
              <SectionHeading Icon={CalendarDays} title={`Entregas de la carrera ${career.id}`} />
              <ScheduleList career={careerId} today={today} />
            </>
          )}
        </m.div>
      </AnimatePresence>
    </>
  );
}
