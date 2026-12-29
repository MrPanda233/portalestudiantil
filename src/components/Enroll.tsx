// "¿Qué puedo inscribir?": el estudiante marca lo aprobado y ve qué se le abre, cuántas U.C. lleva y cuánto puede meter.
// Las prelaciones, el máximo y los textos se editan en el panel.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ChevronDown,
  CircleAlert,
  Copy,
  ExternalLink,
  Eye,
  FileDown,
  ListChecks,
  Lock,
  NotebookPen,
  Trash2,
} from 'lucide-react';
import { groupCareers, type Career } from '../../shared/content';
import { ENROLL_INTRO, ENROLL_NOTE, careerEntries, freeCodes, outlook, skipped, type Option } from '../../shared/enroll';
import { useContent } from '../content/ContentContext';
import { linkTo, ownSection } from '../lib/links';
import { useEnrollMarks, type Marks } from '../lib/enrollStore';
import { trackUse } from '../lib/metrics';
import type { Pdf } from '../lib/pdf';
import type { Sheet } from '../lib/pensumPdf';
import { Dropdown } from './Dropdown';
import type { PdfPreview } from './PdfPreview';
import { SheetPicker } from './SheetPicker';
import { EASE_OUT, SectionHeading, SubjectTag, useUi } from './ui';

const EMPTY: Marks = { done: [], pick: [] };
const NUMBERED = /^semestre\b/i;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const either = (codes: string[]) => (codes.length < 2 ? codes[0] : `${codes.slice(0, -1).join(', ')} o ${codes.at(-1)}`);

const both = (codes: string[]) => (codes.length < 2 ? codes[0] : `${codes.slice(0, -1).join(', ')} y ${codes.at(-1)}`);

const quietButton =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 ring-1 ring-inset ring-blue-200 transition-colors hover:bg-blue-50 disabled:text-slate-500 disabled:ring-slate-200 disabled:hover:bg-transparent';

const pdfButton = `${quietButton} min-h-13 flex-1 justify-center whitespace-nowrap sm:flex-none`;

function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0, transition: { duration: 0.14 } }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}

const Chevron = ({ open }: { open: boolean }) => (
  <ChevronDown
    className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
    aria-hidden="true"
  />
);

// Una asignatura con su casilla. Toda la fila se puede tocar.
function CheckRow({
  code,
  advisor,
  name,
  detail,
  checked,
  disabled,
  onChange,
  children,
}: {
  code: string;
  advisor?: string;
  name: string;
  detail: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <li>
      <label
        className={`flex min-h-12 items-start gap-3 px-4 py-2.5 transition-colors ${disabled ? 'cursor-not-allowed bg-slate-50' : 'cursor-pointer hover:bg-blue-50/60'} ${checked ? 'bg-blue-50/70' : ''}`}
      >
        <input
          type="checkbox"
          data-m={checked ? 'Desmarcar asignatura' : 'Marcar asignatura'}
          checked={checked}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-brand-700"
        />
        <SubjectTag code={code} advisor={advisor} />
        <span className="min-w-0 flex-1">
          <span className={`block text-sm font-bold leading-snug ${disabled ? 'text-slate-600' : 'text-ink'}`}>{name}</span>
          <span className="block text-xs text-slate-600">{detail}</span>
          {children}
        </span>
      </label>
    </li>
  );
}

function Planner({ career, marks, onMarks }: { career: Career; marks: Marks; onMarks: (next: Marks) => void }) {
  const { content } = useContent();
  const { copy, notify } = useUi();
  const entries = useMemo(() => careerEntries(career), [career]);
  const free = useMemo(() => new Set(freeCodes(content)), [content]);
  const closed = useMemo(() => new Set(content.enroll?.closed), [content.enroll?.closed]);

  const done = useMemo(() => new Set(marks.done.filter(c => entries.has(c))), [marks.done, entries]);
  const now = useMemo(() => outlook(entries, done), [entries, done]);
  const gaps = useMemo(() => skipped(entries, done), [entries, done]);

  // Si se desmarca una aprobada, lo elegido que ya no se abre deja de contar.
  const canPick = new Set(now.open.map(o => o.subject.code).filter(c => !closed.has(c)));
  const pick = marks.pick.filter(c => canPick.has(c));
  const load = pick.reduce((sum, c) => sum + (free.has(c) ? 0 : entries.get(c)!.subject.uc), 0);
  const extra = pick.filter(c => free.has(c)).length;
  const over = career.maxUC > 0 ? Math.max(0, load - career.maxUC) : 0;

  // Lo que queda del máximo decide cuáles se pueden seguir marcando.
  const left = career.maxUC > 0 ? Math.max(0, career.maxUC - load) : Infinity;
  const rest = now.open.filter(o => canPick.has(o.subject.code) && !pick.includes(o.subject.code) && !free.has(o.subject.code));
  const full = new Set(rest.filter(o => o.subject.uc > left).map(o => o.subject.code));
  const last = new Set(pick.length > 0 ? rest.filter(o => o.subject.uc > 0 && o.subject.uc === left).map(o => o.subject.code) : []);
  const room =
    left === 0
      ? 'Ya completaste el máximo.'
      : `Te ${left === 1 ? 'queda' : 'quedan'} ${left} U.C.${full.size > 0 && full.size === rest.length ? ' y ninguna otra cabe.' : ''}`;

  const pickKey = pick.join(' ');
  const next = useMemo(() => {
    if (!pickKey) return [];
    const before = new Set(now.open.map(o => o.subject.code));
    return outlook(entries, new Set([...done, ...pickKey.split(' ')])).open.filter(o => !before.has(o.subject.code));
  }, [entries, done, now, pickKey]);

  const [openSem, setOpenSem] = useState<string | null>(() => career.semesters[0]?.id ?? null);
  const [showLocked, setShowLocked] = useState(false);
  const [asking, setAsking] = useState(false);

  const setDone = (codes: Iterable<string>) => onMarks({ done: [...codes], pick: marks.pick });
  const toggle = (codes: string[], on: boolean) => {
    const set = new Set(done);
    for (const c of codes)
      if (on) set.add(c);
      else set.delete(c);
    setDone(set);
  };
  const setPick = (code: string, on: boolean) => onMarks({ done: [...done], pick: on ? [...pick, code] : pick.filter(c => c !== code) });

  const numbered = career.semesters.filter(s => NUMBERED.test(s.label.trim()));
  const markUntil = (id: string) => {
    const last = numbered.findIndex(s => s.id === id);
    toggle(
      numbered.slice(0, last + 1).flatMap(s => s.subjects.map(x => x.code)),
      true,
    );
    setOpenSem(numbered[last + 1]?.id ?? id);
  };

  // En el teléfono los resultados quedan abajo: una barra fija los resume mientras no se ven.
  const results = useRef<HTMLDivElement>(null);
  const [resultsSeen, setResultsSeen] = useState(true);
  useEffect(() => {
    const el = results.current;
    if (!el) return;
    const watch = new IntersectionObserver(([e]) => setResultsSeen(e.isIntersecting || e.boundingClientRect.top < 0), {
      rootMargin: '0px 0px -96px 0px',
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const goResults = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    results.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };

  const available = now.open.length - now.open.filter(o => closed.has(o.subject.code)).length;
  const percent = career.totalUC > 0 ? Math.min(100, Math.round((now.uc / career.totalUC) * 100)) : 0;

  // Separada por semestre y con renglones en blanco, para que se lea bien al pegarla en WhatsApp o en un correo.
  const copyList = () => {
    const bySemester = new Map<string, string[]>();
    for (const [code, { subject, semester }] of entries) {
      if (!pick.includes(code)) continue;
      const uc = subject.uc ? ` (${subject.uc} U.C.${free.has(code) ? ', no cuenta para el máximo' : ''})` : '';
      bySemester.set(semester, [...(bySemester.get(semester) ?? []), `• ${code} - ${subject.name}${uc}`]);
    }
    const blocks = [
      `ASIGNATURAS POR INSCRIBIR\n${career.name} (${career.id})`,
      ...[...bySemester].map(([semester, lines]) => [semester.toUpperCase(), ...lines].join('\n')),
      `TOTAL: ${plural(pick.length, 'asignatura', 'asignaturas')}, ${load} U.C.`,
    ];
    trackUse('Lista de inscripción copiada');
    copy(blocks.join('\n\n'), 'Lista copiada', `${plural(pick.length, 'asignatura', 'asignaturas')}, ${load} U.C.`);
  };

  const [making, setMaking] = useState(false);
  const [sheet, setSheet] = useState<Sheet>('vertical');
  const previewButton = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<{ View: typeof PdfPreview; make: (sheet: Sheet) => Pdf } | null>(null);
  const withPdf = async (use: (tools: typeof import('../lib/pensumPdf')) => void | Promise<void>) => {
    setMaking(true);
    try {
      await use(await import('../lib/pensumPdf'));
    } catch {
      notify('No se pudo crear el PDF', 'Recarga la página e inténtalo otra vez.');
    } finally {
      setMaking(false);
    }
  };
  const openPreview = async ({ pensumPdf }: typeof import('../lib/pensumPdf')) => {
    const { PdfPreview: View } = await import('./PdfPreview');
    setPreview({ View, make: at => pensumPdf(content, career, { done, pick }, at) });
    trackUse('Vista previa del pensum');
  };
  const download = ({ pensumPdf, savePensum }: typeof import('../lib/pensumPdf')) => {
    savePensum(pensumPdf(content, career, { done, pick }, sheet), career);
    trackUse(`PDF del pensum ${sheet}`);
    notify('PDF listo', 'Búscalo en tus descargas.');
  };

  // De las que piensa inscribir, las que ya tienen el trabajo en el plan de curso.
  const ahead = [...entries.keys()].filter(c => pick.includes(c) && entries.get(c)!.subject.inPlan);

  const optionNotes = (o: Option) => (
    <>
      {closed.has(o.subject.code) && <span className="block text-xs font-bold text-amber-900">No se ofrece en este lapso</span>}
      {free.has(o.subject.code) && o.subject.uc > 0 && (
        <span className="block text-xs text-slate-600">No cuenta para el máximo de U.C.</span>
      )}
      {o.outside.length > 0 && (
        <span className="block text-xs text-amber-900">
          También la prela {o.outside.join(' y ')}, que no está en esta carrera. Pregúntale a tu asesor.
        </span>
      )}
      {o.unsure && <span className="block text-xs text-amber-900">Su prelación está por confirmar. Pregúntale a tu asesor.</span>}
    </>
  );

  return (
    <>
      <div className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm text-slate-700">
            <strong className="text-base tabular-nums text-ink">
              {now.uc} de {career.totalUC} U.C.
            </strong>{' '}
            aprobadas
          </p>
          <p className="text-sm tabular-nums text-slate-600">
            {career.maxUC > 0 ? `Puedes inscribir hasta ${career.maxUC} U.C. por semestre` : ''}
          </p>
        </div>
        <div
          role="progressbar"
          aria-label="Avance de la carrera"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${now.uc} de ${career.totalUC} U.C.`}
          className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full origin-left rounded-full bg-brand-700 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-64 text-sm text-slate-600">
            Pensum completo con lo aprobado en verde y lo que piensas inscribir.
          </p>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <SheetPicker value={sheet} onChange={setSheet} className="w-full sm:w-auto" />
            <button ref={previewButton} type="button" onClick={() => void withPdf(openPreview)} disabled={making} className={pdfButton}>
              <Eye className="h-4 w-4" aria-hidden="true" /> Vista previa
            </button>
            <button type="button" onClick={() => void withPdf(download)} disabled={making} className={pdfButton}>
              <FileDown className="h-4 w-4" aria-hidden="true" /> Descargar PDF
            </button>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section aria-labelledby="aprobadas">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 id="aprobadas" className="text-base font-bold text-ink">
              Lo que ya aprobaste
            </h3>
            {numbered.length > 1 && (
              <Dropdown
                className="w-56"
                label="Marcar todo hasta"
                value=""
                placeholder="Marcar todo hasta…"
                options={numbered.map(s => ({ value: s.id, label: s.label }))}
                onChange={markUntil}
              />
            )}
          </div>

          {gaps.length > 0 && (
            <div className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  Marcaste asignaturas preladas por <strong className="tabular-nums">{gaps.join(', ')}</strong>. ¿También{' '}
                  {gaps.length === 1 ? 'la aprobaste' : 'las aprobaste'}?
                </span>
              </p>
              <button
                type="button"
                onClick={() => toggle(gaps, true)}
                className="ml-6 mt-1 min-h-11 font-bold text-amber-950 underline decoration-amber-700/40 underline-offset-4 hover:decoration-amber-900"
              >
                Sí, {gaps.length === 1 ? 'marcarla' : 'marcarlas'}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {career.semesters.map(s => {
              const codes = [...new Set(s.subjects.map(x => x.code))];
              const count = codes.filter(c => done.has(c)).length;
              const all = codes.length > 0 && count === codes.length;
              const isOpen = openSem === s.id;
              if (!codes.length) return null;
              return (
                <section key={s.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                  <h4>
                    <button
                      type="button"
                      onClick={() => setOpenSem(isOpen ? null : s.id)}
                      aria-expanded={isOpen}
                      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-bold text-slate-700 transition-colors ${isOpen ? 'border-b border-slate-100 bg-slate-50' : 'hover:bg-blue-50/60'}`}
                    >
                      <span className="min-w-0 flex-1">{s.label}</span>
                      <span
                        className={`shrink-0 text-xs tabular-nums ${all ? 'font-bold text-emerald-800' : 'font-normal text-slate-600'}`}
                      >
                        {all ? 'Completo' : `${count} de ${codes.length}`}
                      </span>
                      <Chevron open={isOpen} />
                    </button>
                  </h4>
                  <Fold open={isOpen}>
                    {s.note && <p className="whitespace-pre-line px-4 pt-3 text-xs leading-relaxed text-slate-600">{s.note}</p>}
                    <div className="px-4 pt-1">
                      <button
                        type="button"
                        onClick={() => toggle(codes, !all)}
                        className="min-h-11 text-sm font-bold text-brand-700 hover:underline"
                      >
                        {all ? 'Quitar todas' : 'Marcar todas'}
                      </button>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {codes.map(c => {
                        const x = s.subjects.find(y => y.code === c)!;
                        return (
                          <CheckRow
                            key={c}
                            code={c}
                            advisor={x.advisor}
                            name={x.name}
                            detail={x.uc ? `${x.uc} U.C.` : 'Sin U.C.'}
                            checked={done.has(c)}
                            onChange={on => toggle([c], on)}
                          />
                        );
                      })}
                    </ul>
                  </Fold>
                </section>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <p className="min-w-0 flex-1">Lo que marcas se guarda solo en este equipo.</p>
            {done.size > 0 &&
              (asking ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-700">¿Borrar todo lo marcado?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAsking(false);
                      onMarks(EMPTY);
                    }}
                    className="min-h-11 rounded-lg px-2 font-bold text-red-700 hover:bg-red-50"
                  >
                    Sí, borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAsking(false)}
                    className="min-h-11 rounded-lg px-2 font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Cancelar
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setAsking(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Empezar de nuevo
                </button>
              ))}
          </div>
        </section>

        <section ref={results} aria-labelledby="disponibles" className="scroll-mt-16">
          <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-2">
            <h3 id="disponibles" className="text-base font-bold text-ink">
              Lo que puedes inscribir
            </h3>
            <p className="text-sm tabular-nums text-slate-600" aria-live="polite">
              {plural(available, 'asignatura', 'asignaturas')}
            </p>
          </div>

          {now.open.length === 0 ? (
            <p className="rounded-2xl bg-white px-6 py-8 text-center text-sm text-slate-600 ring-1 ring-slate-200">
              {now.locked.length === 0 ? 'Marcaste todo el pensum. ¡Felicidades!' : 'Con lo que marcaste todavía no se abre ninguna.'}
            </p>
          ) : (
            <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
                <p className={`text-sm font-bold tabular-nums ${over ? 'text-red-800' : 'text-ink'}`} aria-live="polite">
                  {pick.length === 0
                    ? 'Marca las que piensas inscribir'
                    : `Llevas ${load}${career.maxUC > 0 ? ` de ${career.maxUC}` : ''} U.C. en ${plural(pick.length, 'asignatura', 'asignaturas')}`}
                </p>
                {over > 0 && (
                  <p className="mt-0.5 flex items-start gap-1.5 text-sm text-red-800">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Te pasas por {over} U.C. Quita alguna.
                  </p>
                )}
                {pick.length > 0 && !over && career.maxUC > 0 && (
                  <p className={`mt-0.5 text-sm tabular-nums ${left === 0 ? 'text-emerald-800' : 'text-slate-600'}`}>{room}</p>
                )}
                {extra > 0 && !over && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    {extra === 1 ? 'Una no cuenta' : `${extra} no cuentan`} para el máximo (Inglés, Extensión o Servicio Comunitario).
                  </p>
                )}
                {pick.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button type="button" onClick={copyList} className={`${quietButton} bg-white`}>
                      <Copy className="h-4 w-4" aria-hidden="true" /> Copiar lista
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarks({ done: [...done], pick: [] })}
                      className="min-h-11 rounded-xl px-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Quitar todas
                    </button>
                  </div>
                )}
                <Fold open={ahead.length > 0}>
                  <a
                    href="#adelantar"
                    className="group mt-2.5 flex min-h-11 items-center gap-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-950 ring-1 ring-inset ring-emerald-200 transition-colors hover:bg-emerald-100"
                  >
                    <NotebookPen className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      Puedes ir adelantando <strong className="tabular-nums">{both(ahead)}</strong>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-bold">
                      Ver
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </span>
                  </a>
                </Fold>
              </div>
              <ul className="divide-y divide-slate-100">
                {now.open.map(o => (
                  <CheckRow
                    key={o.subject.code}
                    code={o.subject.code}
                    advisor={o.subject.advisor}
                    name={o.subject.name}
                    detail={
                      <>
                        {o.semester}
                        {o.subject.uc ? `, ${o.subject.uc} U.C.` : ''}
                        {full.has(o.subject.code) && ' · no cabe'}
                        {last.has(o.subject.code) && <span className="font-bold text-emerald-800"> · con esta completas</span>}
                      </>
                    }
                    checked={pick.includes(o.subject.code)}
                    disabled={closed.has(o.subject.code) || full.has(o.subject.code)}
                    onChange={on => setPick(o.subject.code, on)}
                  >
                    {optionNotes(o)}
                  </CheckRow>
                ))}
              </ul>
            </div>
          )}

          {next.length > 0 && (
            <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200">
              <p className="text-sm font-bold text-emerald-950">
                Si {pick.length === 1 ? 'la apruebas' : 'las apruebas'}, después {next.length === 1 ? 'se te abre' : 'se te abren'}:
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {next.map(o => (
                  <li key={o.subject.code} className="flex items-start gap-2 text-sm text-emerald-950">
                    <SubjectTag code={o.subject.code} advisor={o.subject.advisor} />
                    <span className="min-w-0">{o.subject.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {now.locked.length > 0 && (
            <section className="mt-4 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              <h4>
                <button
                  type="button"
                  onClick={() => setShowLocked(v => !v)}
                  aria-expanded={showLocked}
                  className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-bold text-slate-700 transition-colors ${showLocked ? 'border-b border-slate-100 bg-slate-50' : 'hover:bg-blue-50/60'}`}
                >
                  <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1">Todavía no, y qué te falta</span>
                  <span className="shrink-0 text-xs font-normal tabular-nums text-slate-600">{now.locked.length}</span>
                  <Chevron open={showLocked} />
                </button>
              </h4>
              <Fold open={showLocked}>
                <ul className="divide-y divide-slate-100">
                  {now.locked.map(o => (
                    <li key={o.subject.code} className="flex items-start gap-3 px-4 py-2.5">
                      <SubjectTag code={o.subject.code} advisor={o.subject.advisor} />
                      <div className="min-w-0 text-sm">
                        <p className="font-bold leading-snug text-slate-700">{o.subject.name}</p>
                        {o.missing.map(g => (
                          <p key={g.join('-')} className="text-xs text-slate-600">
                            Falta aprobar <strong className="tabular-nums text-slate-800">{either(g)}</strong>
                            {g.length === 1 && ` ${entries.get(g[0])!.subject.name}`}
                          </p>
                        ))}
                        {o.shortUC > 0 && (
                          <p className="text-xs tabular-nums text-slate-600">
                            {o.shortUC === 1 ? 'Falta 1 U.C.' : `Faltan ${o.shortUC} U.C.`} (prela: {o.need.uc} U.C. aprobadas)
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Fold>
            </section>
          )}
        </section>
      </div>

      {preview && (
        <preview.View
          make={preview.make}
          sheet={sheet}
          onSheet={setSheet}
          onDownload={pdf =>
            void withPdf(({ savePensum }) => {
              savePensum(pdf, career);
              trackUse(`PDF del pensum ${sheet}`);
            })
          }
          onClose={() => {
            setPreview(null);
            previewButton.current?.focus({ preventScroll: true });
          }}
        />
      )}

      {createPortal(
        <AnimatePresence>
          {!resultsSeen && (
            <m.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 80, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] font-sans shadow-[0_-8px_24px_-12px_rgba(15,34,58,0.3)] lg:hidden"
            >
              <button
                type="button"
                onClick={goResults}
                data-m="Puedes inscribir"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-800"
              >
                Puedes inscribir {plural(available, 'asignatura', 'asignaturas')}
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

export function Enroll() {
  const { content, careers } = useContent();
  const { saved, change } = useEnrollMarks();
  const settings = content.enroll;
  const career = careers.find(c => c.id === saved.career) ?? (careers.length === 1 ? careers[0] : undefined);

  return (
    <section className="mb-10">
      <SectionHeading Icon={ListChecks} title="¿Qué puedo inscribir?" />
      <p className="mb-5 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-600">{settings?.intro ?? ENROLL_INTRO}</p>

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="w-full max-w-md">
          <span id="carrera-inscribir" className="mb-1 block text-xs font-bold text-slate-600">
            Tu carrera
          </span>
          <Dropdown
            labelledBy="carrera-inscribir"
            value={career?.id ?? ''}
            placeholder="Elige tu carrera"
            onChange={id => change(prev => ({ ...prev, career: id }))}
            options={groupCareers(content).flatMap(g =>
              g.careers.map(c => ({ value: c.id, label: `${c.name} (${c.id})`, group: g.label })),
            )}
          />
        </div>
        {settings?.link && (
          <a {...linkTo(settings.link.url)} className={quietButton}>
            {settings.link.label}{' '}
            {ownSection(settings.link.url) ? (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            )}
          </a>
        )}
      </div>

      {career ? (
        <Planner
          key={career.id}
          career={career}
          marks={saved.marks[career.id] ?? EMPTY}
          onMarks={next => change(prev => ({ ...prev, career: career.id, marks: { ...prev.marks, [career.id]: next } }))}
        />
      ) : (
        <p className="rounded-2xl bg-white px-6 py-10 text-center text-sm text-slate-600 ring-1 ring-slate-200">
          Elige tu carrera para ver sus asignaturas.
        </p>
      )}

      <p className="mt-6 max-w-3xl whitespace-pre-line text-xs leading-relaxed text-slate-600">{settings?.note ?? ENROLL_NOTE}</p>
    </section>
  );
}
