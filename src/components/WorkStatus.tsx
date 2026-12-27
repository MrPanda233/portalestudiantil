// Qué trabajo de una asignatura ya está en el plan de curso y cuál falta que publiquen.
import { CalendarClock, CircleCheck } from 'lucide-react';
import { workInPlan, worksToPublish, type Subject } from '../../shared/content';

export function WorkStatus({ subject, link = false }: { subject: Subject; link?: boolean }) {
  const ready = workInPlan(subject);
  const wait = worksToPublish(subject);
  if (!ready && !wait.count) return null;
  const readyText = (
    <>
      <strong>{ready}</strong> ya está en el plan de curso: puedes adelantarlo
    </>
  );
  return (
    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed">
      {ready && (
        <li className="flex items-start gap-1.5 text-emerald-800">
          <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {link ? (
            <a href="#adelantar" className="underline decoration-emerald-800/30 underline-offset-2 hover:decoration-emerald-800">
              {readyText}
            </a>
          ) : (
            <span>{readyText}</span>
          )}
        </li>
      )}
      {wait.count > 0 && (
        <li className="flex items-start gap-1.5 text-slate-700">
          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
          <span>
            <strong className="text-ink">{wait.text}</strong> {wait.count === 1 ? 'será publicado' : 'serán publicados'} según el cronograma
          </span>
        </li>
      )}
    </ul>
  );
}
