// Botón para volver arriba. Sale solo cuando ya se bajó más de una pantalla, en cualquier página que sea larga.
import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export function BackToTop() {
  const mark = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  // Una marca invisible ocupa la primera pantalla: cuando deja de verse, aparece el botón.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setShown(!entry.isIntersecting));
    observer.observe(mark.current!);
    return () => observer.disconnect();
  }, []);

  const goUp = () => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: calm ? 'instant' : 'smooth' });
  };

  return (
    <>
      <span ref={mark} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-screen w-px" />
      <button
        type="button"
        onClick={goUp}
        inert={!shown}
        data-m="Volver arriba"
        className={`back-to-top group fixed left-1/2 z-20 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-800 py-2 pl-2 pr-4 text-sm font-bold text-white shadow-[0_10px_28px_-8px_rgba(8,34,56,0.55)] ring-1 ring-white/20 hover:bg-brand-700 ${shown ? 'is-shown' : ''}`}
      >
        <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-white/15">
          <ArrowUp
            className="h-4 w-4 transition-transform duration-200 ease-out group-hover:-translate-y-0.5 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </span>
        Volver arriba
      </button>
    </>
  );
}
