// "Nota final": con los objetivos evaluados y los logrados se ve la calificación definitiva y si se aprueba.
// Se puede usar con los botones o tocando la tabla. Los textos se editan en el panel.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { CircleCheck, CircleX, ClipboardCheck, Minus, Plus } from 'lucide-react';
import { GRADES_INTRO, GRADES_NOTE, MAX_GOALS, PASS_GRADE, goalsToPass, gradeOf } from '../../shared/grades';
import { trackUse } from '../lib/metrics';
import { useContent } from '../content/ContentContext';
import { EASE_OUT, SectionHeading } from './ui';

const NUMBERS = Array.from({ length: MAX_GOALS }, (_, i) => i + 1);
const clamp = (n: number, max: number) => Math.min(max, Math.max(1, n));

const stepButton =
  'inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-brand-700 ring-1 ring-inset ring-blue-200 transition-[background-color,scale] duration-150 hover:bg-blue-50 active:scale-[0.97] disabled:cursor-not-allowed disabled:text-slate-400 disabled:ring-slate-200 disabled:hover:bg-transparent disabled:active:scale-100';

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (n: number) => void }) {
  const id = useId();
  // Mientras se escribe puede quedar vacío; al salir vuelve al último número bueno.
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={stepButton}
          aria-label={`Quitar uno a ${label.toLowerCase()}`}
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={text ?? value}
          onFocus={e => e.target.select()}
          onChange={e => {
            const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
            setText(raw);
            if (Number(raw) >= 1) onChange(clamp(Number(raw), max));
          }}
          onBlur={() => setText(null)}
          onKeyDown={e => {
            const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            setText(null);
            onChange(clamp(value + step, max));
          }}
          className="h-12 w-14 rounded-xl bg-white text-center text-lg font-bold tabular-nums text-ink ring-1 ring-inset ring-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600"
        />
        <button
          type="button"
          className={stepButton}
          aria-label={`Sumar uno a ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function Result({ done, total }: { done: number; total: number }) {
  const grade = gradeOf(done, total) ?? 0;
  const passed = grade >= PASS_GRADE;
  const need = goalsToPass(total);
  const missing = need - done;
  const Icon = passed ? CircleCheck : CircleX;
  return (
    <div
      role="status"
      className={`mt-5 flex items-center gap-4 rounded-xl px-4 py-3.5 transition-colors duration-200 ${passed ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950'}`}
    >
      <span className="relative inline-flex h-12 min-w-12 items-center justify-center overflow-hidden text-4xl font-bold tabular-nums leading-none">
        <span className="sr-only">Nota {grade}. </span>
        <AnimatePresence mode="popLayout" initial={false}>
          <m.span
            key={grade}
            aria-hidden="true"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            {grade}
          </m.span>
        </AnimatePresence>
      </span>
      <div className="min-w-0 text-sm leading-relaxed">
        <p className="flex items-center gap-1.5 font-bold">
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {passed ? 'Aprobada' : 'No aprobada'}
        </p>
        <p>
          {passed
            ? `Se aprueba desde ${need} ${need === 1 ? 'logrado' : 'logrados'}.`
            : `Te ${missing === 1 ? 'falta 1 objetivo' : `faltan ${missing} objetivos`} para aprobar.`}
        </p>
      </div>
    </div>
  );
}

function GradeTable({ done, total, onPick }: { done: number; total: number; onPick: (done: number, total: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cell = useRef<HTMLButtonElement>(null);
  const focusNext = useRef(false);

  // En el teléfono la tabla se corre de lado: la casilla elegida queda siempre a la vista, sin mover la página.
  useEffect(() => {
    const wrap = box.current;
    const target = cell.current;
    if (!wrap || !target) return;
    const a = wrap.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    if (b.left < a.left + 56 || b.right > a.right - 8) wrap.scrollLeft += b.left - a.left - a.width / 2;
    if (focusNext.current) {
      focusNext.current = false;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [done, total]);

  const onKey = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const step = moves[e.key];
    if (!step) return;
    e.preventDefault();
    const nextDone = done + step[0];
    const nextTotal = total + step[1];
    if (gradeOf(nextDone, nextTotal) === undefined) return;
    focusNext.current = true;
    onPick(nextDone, nextTotal);
  };

  const head = (on: boolean) => (on ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700');
  return (
    <div className="min-w-0 rounded-2xl bg-white p-3 ring-1 ring-slate-200 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-600">
        <p>
          Arriba, los <strong className="text-ink">evaluados</strong>. A la izquierda, los <strong className="text-ink">logrados</strong>.
        </p>
        <p className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded bg-emerald-100 ring-1 ring-inset ring-emerald-300" aria-hidden="true" /> Aprueba
        </p>
      </div>
      <div ref={box} className="relative overflow-x-auto overscroll-x-contain">
        <table
          role="grid"
          aria-label="Nota según los objetivos evaluados y logrados"
          onKeyDown={onKey}
          className="w-full min-w-[44rem] table-fixed border-separate border-spacing-0.5 text-center text-sm tabular-nums"
        >
          <thead>
            <tr>
              <td className="sticky left-0 z-10 w-10 bg-white" />
              {NUMBERS.map(n => (
                <th
                  key={n}
                  scope="col"
                  aria-label={`${n} evaluados`}
                  className={`h-8 rounded-md font-bold transition-colors duration-150 ${head(n === total)}`}
                >
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody data-m="Casilla de la tabla de notas">
            {NUMBERS.map(row => (
              <tr key={row}>
                <th scope="row" aria-label={`${row} logrados`} className="sticky left-0 z-10 bg-white p-0">
                  <span
                    className={`flex h-8 items-center justify-center rounded-md font-bold transition-colors duration-150 ${head(row === done)}`}
                  >
                    {row}
                  </span>
                </th>
                {NUMBERS.map(col => {
                  const grade = gradeOf(row, col);
                  if (grade === undefined) return <td key={col} />;
                  const on = row === done && col === total;
                  const inPath = (row === done && col < total) || (col === total && row < done);
                  const pass = grade >= PASS_GRADE;
                  const tone = on
                    ? 'bg-brand-700 font-bold text-white'
                    : pass
                      ? `text-emerald-950 hover:bg-emerald-200 ${inPath ? 'bg-emerald-200' : 'bg-emerald-100'}`
                      : `text-slate-700 hover:bg-blue-100 ${inPath ? 'bg-blue-100' : 'bg-white'}`;
                  return (
                    <td key={col} aria-selected={on} className="p-0">
                      <button
                        ref={on ? cell : undefined}
                        type="button"
                        tabIndex={on ? 0 : -1}
                        onClick={() => onPick(row, col)}
                        aria-label={`${row} de ${col}, nota ${grade}`}
                        className={`h-8 w-full rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600 ${tone}`}
                      >
                        {grade}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Grade() {
  const { content } = useContent();
  const [{ done, total }, setPick] = useState({ done: 6, total: 10 });
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pick = (d: number, t: number) => {
    setPick({ done: d, total: t });
    // Varios toques seguidos hasta llegar a la nota cuentan como una prueba.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => trackUse('Tabla de notas'), 1500);
  };
  return (
    <>
      <SectionHeading Icon={ClipboardCheck} title="Nota final" />
      <p className="mb-5 max-w-2xl text-sm leading-relaxed text-slate-600">{content.grades?.intro ?? GRADES_INTRO}</p>
      <div className="grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5 lg:sticky lg:top-20">
          <div className="space-y-3">
            <Stepper label="Objetivos evaluados" value={total} max={MAX_GOALS} onChange={t => pick(Math.min(done, t), t)} />
            <Stepper label="Objetivos logrados" value={done} max={total} onChange={d => pick(d, total)} />
          </div>
          <Result done={done} total={total} />
          <p className="mt-4 text-xs leading-relaxed text-slate-600">{content.grades?.note ?? GRADES_NOTE}</p>
        </div>
        <GradeTable done={done} total={total} onPick={pick} />
      </div>
    </>
  );
}
