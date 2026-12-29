// Una prelación en el panel: qué tiene escrito, cómo la entiende el sitio y, si algo no cuadra, por qué.
// "Corregir" la cambia; "Está bien así" la confirma y no se vuelve a avisar.
import { useState } from 'react';
import { Check as CheckIcon, Pencil, RotateCcw } from 'lucide-react';
import { colorFor, type SiteContent, type Subject } from '../../shared/content';
import { needText, prereqProblems, readPrereq } from '../../shared/enroll';
import { COLOR_CLASSES } from '../lib/colors';
import { Button, Text, useDraft } from './ui';

export interface PrereqPlace {
  careerIndex: number;
  semIndex: number;
  subIndex: number;
}

const at = (d: SiteContent, p: PrereqPlace) => d.careers[p.careerIndex].semesters[p.semIndex].subjects[p.subIndex];

export function PrereqRow({ place, showCareer = false }: { place: PrereqPlace; showCareer?: boolean }) {
  const { draft, update } = useDraft();
  const career = draft.careers[place.careerIndex];
  const subject = at(draft, place);
  const [value, setValue] = useState<string | null>(null);
  const problems = prereqProblems(career, place.semIndex, subject);
  const set = (recipe: (s: Subject) => void) => update(d => recipe(at(d, place)));

  const save = () => {
    const text = (value ?? '').trim();
    set(s => {
      if (text) s.prereq = text;
      else delete s.prereq;
      delete s.prereqOk;
    });
    setValue(null);
  };
  const typed = value === null ? '' : needText(readPrereq(value, subject.code));
  const understood = needText(readPrereq(subject.prereq, subject.code));

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span
          className={`mt-0.5 inline-flex min-w-11 shrink-0 justify-center rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ring-1 ring-inset ${COLOR_CLASSES[colorFor(draft, subject.code, subject.advisor) ?? 'slate'].tag}`}
        >
          {subject.code}
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-sm font-bold text-ink">
            {subject.name}
            {showCareer && <span className="font-normal text-slate-500"> · carrera {career.id}</span>}
          </p>
          {problems.length > 0 ? (
            problems.map(p => (
              <p key={p} className="text-sm text-amber-900">
                {p}
              </p>
            ))
          ) : (
            <p className="text-sm text-slate-600">
              {understood ? `Prela: ${understood}.` : subject.prereq ? `Dice «${subject.prereq}».` : 'Sin prelación.'}
              {subject.prereqOk && ' Confirmada.'}
            </p>
          )}
        </div>
        {value === null && (
          <div className="flex flex-wrap gap-2">
            <Button small Icon={Pencil} onClick={() => setValue(subject.prereq ?? '')}>
              {problems.length > 0 ? 'Corregir' : 'Cambiar'}
            </Button>
            {problems.length > 0 && (
              <Button small tone="ghost" Icon={CheckIcon} onClick={() => set(s => void (s.prereqOk = true))}>
                Está bien así
              </Button>
            )}
            {subject.prereqOk && (
              <Button small tone="ghost" Icon={RotateCcw} onClick={() => set(s => void delete s.prereqOk)}>
                Volver a revisar
              </Button>
            )}
          </div>
        )}
      </div>
      {value !== null && (
        <form
          className="mt-3 flex flex-wrap items-start gap-2"
          onSubmit={e => {
            e.preventDefault();
            save();
          }}
        >
          <Text
            label="¿Qué hay que tener aprobado antes?"
            className="w-full max-w-sm"
            value={value}
            onChange={setValue}
            maxLength={80}
            placeholder="177"
            hint={typed ? `Prela: ${typed}.` : 'Se escribe así: 177; 116 y 177; 811 o 814; 96 UC. Vacío si no tiene prelación.'}
          />
          <div className="flex gap-2 sm:pt-6">
            <Button tone="primary" type="submit">
              Listo
            </Button>
            <Button tone="ghost" onClick={() => setValue(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
