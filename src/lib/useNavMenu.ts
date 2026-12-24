// Menú que cuelga de un botón de la barra: posición, foco al abrir y cierre al tocar fuera.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const MENU_PANEL =
  'fixed z-50 overflow-hidden rounded-2xl bg-white shadow-[0_2px_6px_rgba(15,34,58,0.08),0_18px_40px_-16px_rgba(15,34,58,0.35)] ring-1 ring-slate-200';

export const MENU_MOTION = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.1 } },
  transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
};

export function useNavMenu(menuWidth: number, firstItem: string) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: menuWidth });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Va con posición fija: así no lo recorta la barra, que se desliza de lado.
  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Sin contar la barra de desplazamiento, que taparía el borde del menú.
    const screen = document.documentElement.clientWidth;
    const width = Math.min(menuWidth, screen - 16);
    const left = Math.min(Math.max(8, rect.left), screen - width - 8);
    setPos({ top: rect.bottom + 6, left, width });
  }, [menuWidth]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const first =
      menuRef.current?.querySelector<HTMLButtonElement>(firstItem) ?? menuRef.current?.querySelector<HTMLButtonElement>('button');
    first?.focus();
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', place);
    };
  }, [open, place, firstItem]);

  const closeToButton = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return { open, setOpen, pos, buttonRef, menuRef, closeToButton };
}
