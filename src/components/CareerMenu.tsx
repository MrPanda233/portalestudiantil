// Menú "Carreras" de la barra de pestañas. A la izquierda los grupos (Ingeniería, Licenciatura, TSU) y al lado
// las carreras del grupo marcado. Con un solo grupo se muestra directamente la lista.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { Check, ChevronDown, ChevronRight, GraduationCap } from 'lucide-react';
import { branchList, branchOf, groupCareers, type Career, type SiteContent } from '../../shared/content';
import { careerIcon } from '../lib/icons';
import { MENU_MOTION, MENU_PANEL, useNavMenu } from '../lib/useNavMenu';

const LIST_WIDTH = 340;
const GROUPS_WIDTH = 224;
// Espera antes de cambiar de grupo al pasar el ratón: si solo va de paso hacia la lista, no cambia.
const HOVER_WAIT = 120;

export function CareerMenu({
  content,
  activeId,
  onSelect,
  underline,
}: {
  content: Pick<SiteContent, 'careers' | 'branches'>;
  activeId: string | null;
  onSelect: (career: Career) => void;
  underline: React.ReactNode;
}) {
  const hover = useRef(0);
  const active = content.careers.find(c => c.id === activeId) ?? null;
  const ActiveIcon = active ? careerIcon(active.icon) : GraduationCap;

  const groups = groupCareers(content);
  const [groupId, setGroupId] = useState<string | null>(null);
  const group = groups.find(g => g.id === groupId) ?? groups[0];
  const split = groups.length > 1;

  const { open, setOpen, pos, buttonRef, menuRef, closeToButton } = useNavMenu(
    split ? GROUPS_WIDTH + LIST_WIDTH : LIST_WIDTH,
    '[role="menuitemradio"][aria-checked="true"]',
  );
  useEffect(() => () => window.clearTimeout(hover.current), [open]);

  const show = () => {
    if (active) setGroupId(branchOf(active, branchList(content)));
    setOpen(true);
  };

  // Arriba y abajo se mueven dentro de la columna; derecha e izquierda pasan de una a otra.
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const focused = document.activeElement as HTMLElement;
    const column = focused.closest<HTMLElement>('[data-column]');
    const items = [...(column?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const index = items.indexOf(focused as HTMLButtonElement);
    const inGroups = column?.dataset.column === 'groups';
    const go = (i: number) => {
      const at = (i + items.length) % items.length;
      items[at]?.focus();
      if (inGroups) setGroupId(groups[at].id);
    };
    const jump = (name: string, selector: string) =>
      menuRef.current?.querySelector<HTMLButtonElement>(`[data-column="${name}"] ${selector}`)?.focus();
    const keys: Record<string, () => void> = {
      ArrowDown: () => go(index + 1),
      ArrowUp: () => go(index - 1),
      Home: () => go(0),
      End: () => go(items.length - 1),
      Escape: closeToButton,
      ...(split && inGroups ? { ArrowRight: () => jump('careers', 'button') } : {}),
      ...(split && !inGroups ? { ArrowLeft: () => jump('groups', '[aria-expanded="true"]') } : {}),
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
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            show();
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current={active ? 'page' : undefined}
        data-active-tab={active ? '' : undefined}
        className={`relative flex min-h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm font-bold transition-colors sm:px-3 ${active || open ? 'text-brand-800' : 'text-slate-500 hover:text-slate-900'}`}
      >
        <ActiveIcon className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden="true" />
        {active ? (
          <>
            <span className="lg:hidden">{active.id}</span>
            <span className="hidden max-w-[11rem] truncate lg:inline">
              {active.short} ({active.id})
            </span>
          </>
        ) : (
          'Carreras'
        )}
        <m.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.18 }} className="flex">
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </m.span>
        {active && underline}
      </button>

      {/* Va directo en <body>: la barra tiene desenfoque de fondo y eso movería un menú fijo. */}
      {createPortal(
        <AnimatePresence>
          {open && group && (
            <m.div
              ref={menuRef}
              role="menu"
              aria-label="Carreras"
              onKeyDown={onMenuKey}
              {...MENU_MOTION}
              style={{ top: pos.top, left: pos.left, width: pos.width, transformOrigin: 'top left' }}
              className={`${MENU_PANEL} flex max-h-[min(70vh,30rem)]`}
            >
              {split && (
                <div
                  data-column="groups"
                  role="group"
                  aria-label="Grupos de carreras"
                  className="shrink-0 space-y-0.5 overflow-y-auto border-r border-slate-200 bg-slate-50 p-1.5"
                  style={{ width: GROUPS_WIDTH }}
                >
                  {groups.map(g => {
                    const Icon = careerIcon(g.icon);
                    const on = g.id === group.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={on}
                        onClick={() => setGroupId(g.id)}
                        onMouseEnter={() => {
                          window.clearTimeout(hover.current);
                          hover.current = window.setTimeout(() => setGroupId(g.id), HOVER_WAIT);
                        }}
                        onMouseLeave={() => window.clearTimeout(hover.current)}
                        className={`flex min-h-12 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-bold transition-colors focus-visible:outline-offset-0 ${on ? 'bg-white text-brand-800 shadow-[0_1px_2px_rgba(15,34,58,0.1)] ring-1 ring-slate-200' : 'text-slate-700 hover:bg-white/70'}`}
                      >
                        <Icon className={`h-[18px] w-[18px] shrink-0 ${on ? 'text-brand-700' : 'text-slate-500'}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 leading-snug">{g.label}</span>
                        <span className="text-xs font-normal tabular-nums text-slate-500">{g.careers.length}</span>
                        <ChevronRight className={`h-4 w-4 shrink-0 ${on ? 'text-brand-700' : 'text-slate-400'}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}
              <div
                data-column="careers"
                role="group"
                aria-label={group.label}
                className="min-w-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
              >
                {group.careers.map(c => {
                  const Icon = careerIcon(c.icon);
                  const checked = c.id === activeId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={checked}
                      onClick={() => {
                        setOpen(false);
                        onSelect(c);
                      }}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-offset-0 ${checked ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${checked ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'}`}
                      >
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-bold leading-snug ${checked ? 'text-brand-800' : 'text-ink'}`}>{c.name}</span>
                        <span className="block text-xs tabular-nums text-slate-500">
                          Código {c.id}, {c.totalUC} U.C.
                        </span>
                      </span>
                      {checked && <Check className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
