import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  AlarmClock,
  Archive,
  BellRing,
  BookOpen,
  CalendarDays,
  CalendarX2,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  Laptop,
  Mail,
  Send,
  Upload,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { FeaturedIcon } from '../../shared/content';
import { useContent, type EvalView } from '../content/ContentContext';
import { daysBetween, dueDate, formatDate, formatWeekday, isPending, nextKeyDate } from '../lib/dates';
import { FilterPanel, fold, NoMatches, SearchField, SelectBox } from './FilterBar';
import { EASE_OUT, EmailLink, SectionHeading, StatusBadge, SubjectTag, useUi } from './ui';

type Filter = string; // 'todas' o el código de una carrera
type Evaluation = EvalView;

const FEATURED_ICON: Record<FeaturedIcon, LucideIcon> = {
  laptop: Laptop,
  book: BookOpen,
  globe: Globe,
  file: FileText,
  calendar: CalendarDays,
  video: Video,
};

const ALL = 'todas';

// Filtro opcional dentro de la carrera: una asignatura y un texto (código, asignatura, evaluación o asesor).
export type ScheduleQuery = { subject: string; text: string };

const matches = (ev: Evaluation, query: ScheduleQuery | undefined) => {
  if (!query) return true;
  if (query.subject !== ALL && ev.code !== query.subject) return false;
  const q = fold(query.text.trim());
  return !q || [ev.code, ev.subject, ev.evalType, ev.description, ev.advisor, ev.email ?? ''].some(field => fold(field).includes(q));
};

const forCareer = (evals: Evaluation[], career: Filter) => evals.filter(e => career === 'todas' || e.careers.includes(career));

const sortByNextDate = (evals: Evaluation[], today: string) =>
  [...evals].sort((a, b) => nextKeyDate(a, today).localeCompare(nextKeyDate(b, today)));

// En un TSP distingue si falta la publicación o ya corre el plazo para entregar.
const nextStep = (ev: Evaluation, today: string) => {
  if (ev.kind === 'TSP' && today <= ev.dateStr) return 'Se publica';
  return 'Entrega';
};

function DeliveryNote({ ev }: { ev: Evaluation }) {
  if (!ev.byLink) return null;
  return <p className="mt-0.5 text-xs font-bold text-brand-700">Se entrega por enlace compartido</p>;
}

function CareerNote({ ev }: { ev: Evaluation }) {
  const { careers } = useContent();
  if (ev.careers.length > 1 || careers.length < 2) return null;
  return <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">Solo {ev.careers[0]}</span>;
}

function DateCell({ ev }: { ev: Evaluation }) {
  if (ev.kind !== 'TSP') return <p className="font-bold tabular-nums">{formatDate(ev.dateStr)}</p>;
  return (
    <div className="space-y-0.5 tabular-nums">
      <p className="flex items-center gap-1.5 text-sm text-slate-700">
        <Upload className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" /> Publica SDA:{' '}
        <strong className="text-ink">{formatDate(ev.dateStr)}</strong>
      </p>
      <p className="flex items-center gap-1.5 text-sm text-slate-700">
        <Send className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" /> Entrega:{' '}
        <strong className="text-ink">{formatDate(dueDate(ev))}</strong>
      </p>
    </div>
  );
}

// Asignaturas sin fechas todavía. Una o dos salen en una línea; más de dos, en un solo aviso que se abre.
function MissingNotice({ items }: { items: { career: string; code: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const box = 'mb-4 rounded-xl bg-blue-50 text-sm text-blue-950 ring-1 ring-inset ring-blue-200';
  if (items.length <= 2)
    return (
      <>
        {items.map(item => (
          <p key={`${item.career}-${item.code}`} className={`${box} px-4 py-3`}>
            Las fechas de {item.code} {item.name} ({item.career}) aún no están en este cronograma. Consúltalas con tu asesor.
          </p>
        ))}
      </>
    );
  const groups = new Map<string, typeof items>();
  for (const item of items) groups.set(item.career, [...(groups.get(item.career) ?? []), item]);
  return (
    <div className={box}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2.5 text-left"
      >
        <CalendarX2 className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <strong>{items.length} asignaturas</strong> todavía sin fechas en este cronograma. Consúltalas con tu asesor.
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-brand-700">
          {open ? 'Ocultar' : 'Ver cuáles'}
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <dl className="space-y-2 border-t border-blue-200 px-4 py-3">
          {[...groups].map(([career, list]) => (
            <div key={career}>
              <dt className="text-xs font-bold text-blue-900">Carrera {career}</dt>
              <dd className="mt-0.5 text-sm leading-relaxed">{list.map(i => `${i.code} ${i.name}`).join(' · ')}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function NextAlert({ career, today }: { career: Filter; today: string }) {
  const { evaluations, careers } = useContent();
  // Para quién es el aviso: sigue a la carrera elegida (o a todas).
  const chosen = careers.find(c => c.id === career);
  const scope = chosen ? `${chosen.short} (${chosen.id})` : careers.length === 2 ? 'Ambas carreras' : 'Todas las carreras';
  const pending = sortByNextDate(
    forCareer(evaluations, career).filter(e => isPending(e, today)),
    today,
  );
  if (pending.length === 0) return null;
  const nextDate = nextKeyDate(pending[0], today);
  const items = pending.filter(e => nextKeyDate(e, today) === nextDate);
  const days = daysBetween(today, nextDate);
  const delivery = items.some(e => nextStep(e, today) === 'Entrega');
  const title =
    days === 0
      ? delivery
        ? '¡Hoy es día de entrega!'
        : '¡Hoy se publica un TSP!'
      : days === 1
        ? 'Próxima fecha: mañana'
        : `Próxima fecha en ${days} días`;
  return (
    <m.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
      aria-labelledby="proxima-fecha"
      className={`mb-6 rounded-2xl p-4 text-white sm:p-5 md:mb-8 ${days === 0 ? 'alerta-hoy bg-red-700' : 'bg-orange-700 shadow-[0_10px_30px_-12px_rgba(194,65,12,0.55)]'}`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
          {days === 0 ? <AlarmClock className="h-5 w-5" aria-hidden="true" /> : <BellRing className="h-5 w-5" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="proxima-fecha" className="text-base font-extrabold leading-snug sm:text-lg">
            {title}
          </h2>
          <p className="text-sm text-orange-50">
            <span className="inline-block first-letter:uppercase">{formatWeekday(nextDate)}</span>
            {careers.length > 1 && <span className="font-bold"> · {scope}</span>}
          </p>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {items.map(e => (
              <li key={e.id} className="rounded-xl bg-black/15 p-3 text-sm">
                <p className="font-bold">
                  {nextStep(e, today)}: {e.code} {e.evalType}
                  {!chosen && careers.length > 1 && e.careers.length === 1 && (
                    <span className="ml-1.5 rounded bg-white/20 px-1.5 py-0.5 text-xs">Solo {e.careers[0]}</span>
                  )}
                </p>
                <p className="text-orange-50">{e.description}</p>
                {e.email && (
                  <a
                    href={`mailto:${e.email}`}
                    className="mt-1 inline-flex items-center gap-1.5 text-amber-100 underline decoration-amber-100/40 underline-offset-2 [overflow-wrap:anywhere] hover:decoration-amber-100"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {e.email}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </m.section>
  );
}

export function ScheduleList({
  career,
  today,
  query,
  onClearText,
  lapso,
}: {
  career: Filter;
  today: string;
  query?: ScheduleQuery;
  onClearText?: () => void;
  lapso?: string; // otro lapso distinto al que está en curso
}) {
  const { content, evaluations: current, allEvaluations, missing: currentMissing } = useContent();
  const other = Boolean(lapso && lapso !== content.lapso.id);
  const evaluations = other ? allEvaluations.filter(e => e.lapso === lapso) : current;
  const allMissing = other ? [] : currentMissing;
  const filtering = Boolean(query && (query.subject !== ALL || query.text.trim()));
  const searching = Boolean(query?.text.trim());
  const evals = forCareer(evaluations, career).filter(e => matches(e, query));
  const upcoming = sortByNextDate(
    evals.filter(e => isPending(e, today)),
    today,
  );
  const past = evals.filter(e => !isPending(e, today)).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  const missing = searching
    ? []
    : allMissing.filter(
        item => (career === ALL || item.career === career) && (!query || query.subject === ALL || item.code === query.subject),
      );
  const [showPastState, setShowPast] = useState(false);
  // En un lapso que ya terminó, las entregas se muestran abiertas: es justo lo que se vino a consultar.
  const showPast = showPastState || (other && upcoming.length === 0);

  return (
    <>
      {/* Celular: tarjetas */}
      <ol className="mb-4 space-y-3 sm:hidden">
        {upcoming.map(ev => {
          const days = daysBetween(today, nextKeyDate(ev, today));
          return (
            <li key={ev.id} className={`rounded-2xl bg-white p-4 ring-1 ${days === 0 ? 'ring-2 ring-red-500' : 'ring-slate-200'}`}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <DateCell ev={ev} />
                <StatusBadge days={days} verb={ev.kind === 'TSP' ? nextStep(ev, today) : undefined} />
              </div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <SubjectTag code={ev.code} advisor={ev.advisorId} />
                <span className="text-sm font-bold">{ev.subject}</span>
                <CareerNote ev={ev} />
              </div>
              <p className="text-sm leading-relaxed text-slate-700">
                <strong className="text-ink">{ev.evalType}:</strong> {ev.description}
              </p>
              <DeliveryNote ev={ev} />
              <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-600">
                <p className="font-bold text-slate-800">{ev.advisor}</p>
                <EmailLink email={ev.email} />
              </div>
            </li>
          );
        })}
      </ol>

      {/* Computadora: tabla (sin entregas próximas no se muestra: quedaría solo el encabezado) */}
      <div
        className={`mb-4 w-full overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,34,58,0.06),0_8px_24px_-12px_rgba(15,34,58,0.15)] ring-1 ring-slate-200 ${upcoming.length > 0 ? 'hidden sm:block' : 'hidden'}`}
      >
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-brand-700 text-white">
                <th scope="col" className="px-4 py-3 font-bold">
                  Fecha
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Asignatura
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Evaluación
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Asesor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {upcoming.map(ev => {
                const days = daysBetween(today, nextKeyDate(ev, today));
                return (
                  <tr key={ev.id} className={`align-top transition-colors hover:bg-blue-50/50 ${days === 0 ? 'bg-red-50' : ''}`}>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <DateCell ev={ev} />
                      <p className="mb-1.5 text-xs text-slate-500">{ev.week}</p>
                      <StatusBadge days={days} verb={ev.kind === 'TSP' ? nextStep(ev, today) : undefined} />
                    </td>
                    <td className="px-4 py-3.5">
                      <SubjectTag code={ev.code} advisor={ev.advisorId} />
                      <CareerNote ev={ev} />
                      <p className="mt-1 max-w-[12rem] text-sm font-bold leading-snug">{ev.subject}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-bold">{ev.evalType}</p>
                      <p className="max-w-md leading-relaxed text-slate-700">{ev.description}</p>
                      <DeliveryNote ev={ev} />
                    </td>
                    <td className="px-4 py-3.5 text-sm">
                      <p className="font-bold text-slate-800">{ev.advisor}</p>
                      <EmailLink email={ev.email} className="whitespace-nowrap text-xs" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {searching && evals.length === 0 && query && (
        <NoMatches
          query={query.text}
          hint="Prueba con el código, la asignatura o el apellido del asesor."
          onClear={() => onClearText?.()}
        />
      )}

      {upcoming.length === 0 && !(searching && evals.length === 0) && (
        <p className="mb-4 rounded-2xl bg-white p-6 text-center text-sm text-slate-600 ring-1 ring-slate-200">
          {other
            ? evals.length === 0
              ? filtering
                ? `Esta asignatura no tiene entregas guardadas del lapso ${lapso}.`
                : `No hay entregas guardadas del lapso ${lapso}.`
              : `Estas son las entregas del lapso ${lapso}, que ya pasaron.`
            : content.lapso.end && today > content.lapso.end
              ? `El lapso ${content.lapso.id} terminó. El próximo cronograma se publicará cuando salgan las fechas.`
              : evals.length === 0
                ? filtering
                  ? 'Esta asignatura todavía no tiene entregas cargadas.'
                  : 'Todavía no hay entregas cargadas.'
                : filtering
                  ? 'Ya pasaron todas las entregas de esta búsqueda. Míralas abajo, en entregas pasadas.'
                  : `Ya pasaron todas las entregas cargadas. El lapso ${content.lapso.id} sigue en curso.`}
        </p>
      )}

      <MissingNotice items={missing} />

      {/* ENTREGAS PASADAS */}
      {past.length > 0 && (other || content.site.showPast !== false) && (
        <div className="mb-10 w-full">
          <button
            onClick={() => setShowPast(v => !v)}
            aria-expanded={showPast}
            className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm font-bold text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <Archive className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
              {other
                ? `Entregas del lapso ${lapso} (${past.length})`
                : showPast
                  ? 'Ocultar entregas pasadas'
                  : `Ver entregas pasadas (${past.length})`}
            </span>
            <m.span animate={{ rotate: showPast ? 180 : 0 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
              <ChevronDown className="h-5 w-5 shrink-0" aria-hidden="true" />
            </m.span>
          </button>

          <AnimatePresence initial={false}>
            {showPast && (
              <m.ul
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200"
              >
                {past.map(ev => (
                  <li key={ev.id} className="flex flex-col gap-1 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:gap-4">
                    <span className="w-24 shrink-0 tabular-nums text-slate-500">{formatDate(dueDate(ev))}</span>
                    <span className="flex min-w-0 items-center gap-2">
                      <SubjectTag code={ev.code} advisor={ev.advisorId} />
                      <span>
                        <strong className="text-slate-700">{ev.evalType}:</strong> {ev.description}
                      </span>
                    </span>
                  </li>
                ))}
              </m.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}

export function ScheduleView({ today }: { today: string }) {
  const { notify } = useUi();
  const { content, careers, allEvaluations, lapsos } = useContent();
  const [lapso, setLapso] = useState(content.lapso.id);
  const activeLapso = lapsos.some(l => l.id === lapso) ? lapso : content.lapso.id;
  const evaluations = useMemo(() => allEvaluations.filter(e => e.lapso === activeLapso), [allEvaluations, activeLapso]);
  const lapsoOptions = lapsos.map(l => ({
    value: l.id,
    label: l.id,
    hint: l.id === content.lapso.id ? 'En curso' : undefined,
  }));
  const [filter, setFilter] = useState<Filter>(ALL);
  const [subject, setSubject] = useState(ALL);
  const [text, setText] = useState('');
  const careerOptions = [
    { value: ALL, label: careers.length === 2 ? 'Ambas carreras' : 'Todas las carreras' },
    ...careers.map(c => ({ value: c.id, label: `${c.short} (${c.id})` })),
  ];
  const active = careerOptions.some(o => o.value === filter) ? filter : ALL;

  // Solo las asignaturas que tienen entregas en la carrera elegida, ordenadas por código.
  const subjectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const e of forCareer(evaluations, active)) if (!seen.has(e.code)) seen.set(e.code, e.subject);
    return [
      { value: ALL, label: 'Todas las asignaturas' },
      ...[...seen].sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => ({ value: code, label: `${code} ${name}` })),
    ];
  }, [evaluations, active]);
  const activeSubject = subjectOptions.some(o => o.value === subject) ? subject : ALL;
  return (
    <>
      <NextAlert career={active} today={today} />

      {content.featured.length > 0 && (
        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          {content.featured.map(({ url: href, icon, title, detail }) => {
            const Icon = FEATURED_ICON[icon] ?? Globe;
            return (
              <a
                key={href + title}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex w-full items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(15,34,58,0.06),0_4px_12px_-6px_rgba(15,34,58,0.12)] ring-1 ring-slate-200 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(15,34,58,0.06),0_12px_24px_-12px_rgba(13,71,161,0.35)] hover:ring-blue-300"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold leading-snug text-brand-800 sm:text-base">{title}</span>
                    <span className="block truncate text-xs text-slate-600 sm:text-sm">{detail}</span>
                  </span>
                </span>
                <ExternalLink
                  className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700"
                  aria-label="Abre en otra pestaña"
                />
              </a>
            );
          })}
        </div>
      )}

      <SectionHeading Icon={CalendarDays} title="Cronograma general" />
      <FilterPanel
        wide
        search={<SearchField id="cronograma-buscar" value={text} onChange={setText} placeholder="Asignatura, evaluación o asesor" />}
      >
        <SelectBox
          label="Lapso"
          value={activeLapso}
          options={lapsoOptions}
          onChange={id => {
            setLapso(id);
            setSubject(ALL);
            notify('Lapso seleccionado', lapsoOptions.find(o => o.value === id)!.label);
          }}
        />
        <SelectBox
          label="Carrera"
          value={active}
          options={careerOptions}
          onChange={id => {
            setFilter(id);
            setSubject(ALL);
            notify('Carrera seleccionada', careerOptions.find(o => o.value === id)!.label);
          }}
        />
        <SelectBox label="Asignatura" value={activeSubject} options={subjectOptions} onChange={setSubject} />
      </FilterPanel>
      <div aria-live="polite">
        <ScheduleList
          career={active}
          today={today}
          lapso={activeLapso}
          query={{ subject: activeSubject, text }}
          onClearText={() => setText('')}
        />
      </div>
    </>
  );
}
