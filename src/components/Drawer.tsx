// Menú lateral que se desliza desde la izquierda (teléfono y tableta). Lo usan el sitio y el panel,
// así los dos se ven y se comportan igual. Se cierra con la X, tocando fuera, con Escape o al crecer
// la pantalla hasta `closeFrom` píxeles. Al abrir, el foco va a la X; al cerrar, vuelve a `returnFocus`.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';
import { m } from 'motion/react';

export function Drawer({
  id,
  open,
  onClose,
  label,
  header,
  footer,
  children,
  returnFocus,
  closeFrom,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  label: string;
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  returnFocus: RefObject<HTMLElement | null>;
  closeFrom: number;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      closeButton.current?.focus({ preventScroll: true });
      const before = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = before;
      };
    }
    if (wasOpen.current) returnFocus.current?.focus({ preventScroll: true });
  }, [open, returnFocus]);

  useEffect(() => {
    const wide = window.matchMedia(`(min-width: ${closeFrom}px)`);
    const close = () => wide.matches && onClose();
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [closeFrom, onClose]);

  return (
    <div className={`fixed inset-0 z-[150] ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open} inert={!open}>
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-ink/40 transition-opacity duration-200 motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onKeyDown={e => e.key === 'Escape' && onClose()}
        className={`absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] flex-col bg-canvas transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${open ? 'translate-x-0 shadow-[0_18px_40px_-12px_rgba(15,34,58,0.45)]' : '-translate-x-full'}`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 pt-[env(safe-area-inset-top)]">
          <div className="min-w-0">{header}</div>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Cerrar el menú"
            className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <nav aria-label={label} className="flex-1 overflow-y-auto overscroll-contain px-3 py-4">
          {children}
        </nav>
        {footer && (
          <div className="flex shrink-0 gap-2 border-t border-slate-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// Una fila del menú. La activa se marca con fondo blanco y el ícono azul.
export function DrawerItem({
  active,
  onClick,
  icon,
  children,
  badge,
  indicator,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
  badge?: ReactNode;
  // Con un nombre, el fondo de la opción activa se desliza de una a otra (Motion, layoutId).
  indicator?: string;
}) {
  const card = 'bg-white shadow-[0_1px_2px_rgba(15,34,58,0.08)] ring-1 ring-slate-200';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative isolate flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-bold transition-colors duration-200 ${active ? `text-brand-800 ${indicator ? '' : card}` : 'text-slate-600 hover:bg-white/70 hover:text-ink'}`}
    >
      {active && indicator && (
        <m.span
          layoutId={indicator}
          aria-hidden="true"
          className={`absolute inset-0 -z-10 rounded-lg ${card}`}
          transition={{ type: 'spring', stiffness: 520, damping: 40, mass: 0.8 }}
        />
      )}
      <span className={`flex shrink-0 transition-colors duration-200 ${active ? 'text-brand-700' : 'text-slate-500'}`}>{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {badge}
    </button>
  );
}

export function DrawerGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      {title && <p className="mb-1 px-3 text-xs font-bold text-slate-500">{title}</p>}
      {children}
    </div>
  );
}
