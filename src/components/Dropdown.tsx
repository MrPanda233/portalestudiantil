// Lista desplegable propia: la del navegador no se puede estilizar. La usan el sitio y el panel.
// Se abre en una capa sobre la página (portal), así no la corta ningún contenedor.
// Teclado: flechas, Inicio/Fin, Enter o Espacio para elegir, Escape para cerrar, y una letra salta a esa opción.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';

export type DropdownOption = { value: string; label: string; hint?: string; group?: string; Icon?: LucideIcon };

type Place = { left: number; top: number; width: number; up: boolean; maxHeight: number };

const MAX = 320;

export function Dropdown({
  value,
  options,
  onChange,
  placeholder = 'Elegir',
  label,
  labelledBy,
  id,
  className = '',
  triggerClassName = '',
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string; // nombre accesible si no hay etiqueta visible
  labelledBy?: string;
  id?: string;
  className?: string;
  triggerClassName?: string;
}) {
  const auto = useId();
  const triggerId = id ?? `${auto}-boton`;
  const listId = `${auto}-lista`;
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const selected = options.find(o => o.value === value);

  const measure = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < Math.min(MAX, 220) && above > below;
    setPlace({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up, maxHeight: Math.min(MAX, up ? above : below) });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  // La lista aparece cuando ya se midió dónde ponerla; recién ahí puede recibir el foco.
  const shown = open && place !== null;
  useEffect(() => {
    if (shown) list.current?.focus({ preventScroll: true });
  }, [shown]);

  useEffect(() => {
    if (shown) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [shown, active]);

  const show = () => {
    setActive(
      Math.max(
        0,
        options.findIndex(o => o.value === value),
      ),
    );
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (i: number) => {
    const o = options[i];
    if (o) onChange(o.value);
    close();
  };

  const onTriggerKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };
  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(i => Math.min(last, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(i => Math.max(0, i - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(last);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const start = active + 1;
      const order = [...options.slice(start), ...options.slice(0, start)];
      const hit = order.findIndex(o => o.label.toLowerCase().startsWith(k));
      if (hit >= 0) setActive((start + hit) % options.length);
    }
  };

  let lastGroup: string | undefined;
  const items: ReactNode[] = [];
  options.forEach((o, i) => {
    if (o.group && o.group !== lastGroup) {
      items.push(
        <li
          key={`g-${o.group}`}
          role="presentation"
          className="px-3 pb-1 pt-2.5 text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500"
        >
          {o.group}
        </li>,
      );
    }
    lastGroup = o.group;
    const on = o.value === value;
    const hot = i === active;
    items.push(
      <li
        key={o.value || `vacio-${i}`}
        id={`${listId}-${i}`}
        data-i={i}
        role="option"
        aria-selected={on}
        onPointerMove={() => setActive(i)}
        onClick={() => choose(i)}
        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${hot ? 'bg-blue-50' : ''} ${on ? 'font-bold text-brand-800' : 'text-ink'}`}
      >
        {o.Icon && <o.Icon className={`mr-1 h-[18px] w-[18px] shrink-0 ${on ? 'text-brand-700' : 'text-slate-600'}`} aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{o.label}</span>
          {o.hint && <span className="block truncate text-xs font-normal text-slate-500">{o.hint}</span>}
        </span>
        <Check className={`h-4 w-4 shrink-0 text-brand-700 ${on ? '' : 'invisible'}`} aria-hidden="true" />
      </li>,
    );
  });

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={trigger}
        id={triggerId}
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onTriggerKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label ? `${label}: ${selected?.label ?? placeholder}` : undefined}
        aria-labelledby={labelledBy ? `${labelledBy} ${triggerId}` : undefined}
        className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl bg-white py-2 pl-3 pr-2.5 text-left text-sm ring-1 ring-inset transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${open ? 'ring-2 ring-brand-600' : 'ring-slate-300 hover:ring-slate-400'} ${triggerClassName}`}
      >
        {selected?.Icon && <selected.Icon className="mr-1 h-[18px] w-[18px] shrink-0 text-brand-700" aria-hidden="true" />}
        <span className={`min-w-0 flex-1 truncate ${selected ? 'font-bold text-ink' : 'text-slate-500'}`}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open &&
        place &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={labelledBy ?? triggerId}
            aria-activedescendant={`${listId}-${active}`}
            onKeyDown={onListKey}
            style={{
              position: 'fixed',
              left: place.left,
              width: Math.max(place.width, 200),
              maxHeight: place.maxHeight,
              ...(place.up ? { bottom: window.innerHeight - place.top } : { top: place.top }),
            }}
            className={`dropdown-pop z-[200] overflow-y-auto overscroll-contain rounded-2xl bg-white p-1.5 shadow-[0_1px_2px_rgba(15,34,58,0.08),0_18px_40px_-12px_rgba(15,34,58,0.35)] ring-1 ring-slate-200 focus:outline-none ${place.up ? 'origin-bottom' : 'origin-top'}`}
          >
            {items}
          </ul>,
          document.body,
        )}
    </div>
  );
}
