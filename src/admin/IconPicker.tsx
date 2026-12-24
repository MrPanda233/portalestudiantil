// Icono de una carrera: se eligen viéndolos. Primero los que van con el nombre de la carrera.
import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { CAREER_ICONS, type CareerIcon } from '../../shared/content';
import { CAREER_ICON, suggestedIcons } from '../lib/icons';

export function IconPicker({
  value,
  name,
  onChange,
  className = '',
}: {
  value: CareerIcon;
  name: string;
  onChange: (icon: CareerIcon) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const suggested = suggestedIcons(name);
  const groups: [string, CareerIcon[]][] = [
    ...(suggested.length ? ([['Van con esta carrera', suggested]] as [string, CareerIcon[]][]) : []),
    [suggested.length ? 'Los demás' : 'Todos', CAREER_ICONS.filter(i => !suggested.includes(i))],
  ];
  const { Icon: Current, label } = CAREER_ICON[value];
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl text-left text-sm font-bold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        Icono
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-white">
          <Current className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="text-xs font-normal text-slate-500">{label}</span>
        <span className="ml-auto flex items-center gap-1 text-xs font-bold text-brand-700">
          {open ? 'Listo' : 'Cambiar'}
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>
      <div id={listId} hidden={!open} className="mt-1 space-y-2">
        {groups.map(([title, icons]) => (
          <div key={title} role="group" aria-label={title}>
            <p className="mb-1 text-xs font-bold text-slate-500">{title}</p>
            <div className="flex flex-wrap gap-1.5">
              {icons.map(i => {
                const { Icon, label: text } = CAREER_ICON[i];
                const on = i === value;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onChange(i)}
                    aria-pressed={on}
                    aria-label={text}
                    title={text}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 ${on ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:text-brand-800 hover:ring-blue-300'}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
