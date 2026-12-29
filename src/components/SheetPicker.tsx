import { RectangleHorizontal, RectangleVertical } from 'lucide-react';
import type { Sheet } from '../lib/pensumPdf';

const SHEETS = [
  { id: 'vertical', label: 'Vertical', Icon: RectangleVertical },
  { id: 'horizontal', label: 'Horizontal', Icon: RectangleHorizontal },
] as const;

export function SheetPicker({ value, onChange, className = '' }: { value: Sheet; onChange: (sheet: Sheet) => void; className?: string }) {
  return (
    <div role="group" aria-label="Posición de la hoja" className={`flex rounded-xl bg-slate-100 p-1 ${className}`}>
      {SHEETS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-bold transition-colors sm:flex-none ${
            value === id ? 'bg-white text-brand-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-ink'
          }`}
        >
          <Icon className="hidden h-4 w-4 min-[430px]:block" aria-hidden="true" /> {label}
        </button>
      ))}
    </div>
  );
}
