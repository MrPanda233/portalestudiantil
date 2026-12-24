// Grupo de secciones en la barra de computadora ("Mi semestre", "Más"). Si la sección abierta es del grupo,
// el botón lleva su nombre.
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { MENU_MOTION, MENU_PANEL, useNavMenu } from '../lib/useNavMenu';

interface Item {
  id: string;
  label: string;
  bar?: string;
  Icon: LucideIcon;
}

export function TabMenu<T extends Item>({
  label,
  Icon,
  items,
  activeId,
  onSelect,
  underline,
}: {
  label: string;
  Icon: LucideIcon;
  items: T[];
  activeId: string;
  onSelect: (item: T) => void;
  underline: ReactNode;
}) {
  const { open, setOpen, pos, buttonRef, menuRef, closeToButton } = useNavMenu(264, '[aria-current="page"]');
  const active = items.find(t => t.id === activeId);
  const ButtonIcon = active?.Icon ?? Icon;

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => buttons[(i + buttons.length) % buttons.length]?.focus();
    const keys: Record<string, () => void> = {
      ArrowDown: () => go(index + 1),
      ArrowUp: () => go(index - 1),
      Home: () => go(0),
      End: () => go(buttons.length - 1),
      Escape: closeToButton,
    };
    if (e.key === 'Tab') setOpen(false);
    else if (keys[e.key]) {
      e.preventDefault();
      keys[e.key]();
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={active ? `${label}: ${active.label}` : undefined}
        aria-current={active ? 'page' : undefined}
        className={`relative flex min-h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm font-bold transition-colors sm:px-3 ${active || open ? 'text-brand-800' : 'text-slate-500 hover:text-slate-900'}`}
      >
        <ButtonIcon className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden="true" />
        {active ? (active.bar ?? active.label) : label}
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
        {active && underline}
      </button>

      {/* Va directo en <body>: la barra tiene desenfoque de fondo y eso movería un menú fijo. */}
      {createPortal(
        <AnimatePresence>
          {open && (
            <m.div
              ref={menuRef}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKey}
              {...MENU_MOTION}
              style={{ top: pos.top, left: pos.left, width: pos.width, transformOrigin: 'top left' }}
              className={`${MENU_PANEL} p-1.5`}
            >
              {items.map(t => {
                const on = t.id === activeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitem"
                    aria-current={on ? 'page' : undefined}
                    onClick={() => {
                      setOpen(false);
                      onSelect(t);
                    }}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-bold transition-colors focus-visible:outline-offset-0 ${on ? 'bg-blue-50 text-brand-800' : 'text-ink hover:bg-slate-50'}`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'}`}
                    >
                      <t.Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    {t.label}
                  </button>
                );
              })}
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
