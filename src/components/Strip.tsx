// Cinta de avisos que corre bajo el menú. Se detiene al pasar el ratón, al llegar con el teclado o con el botón.
// Quien tiene desactivadas las animaciones la ve quieta y la desliza con el dedo.
import { useState } from 'react';
import { Bell, CalendarDays, FileText, Link2, Megaphone, Pause, Play, Video, type LucideIcon } from 'lucide-react';
import type { StripIcon, StripItem, StripSpeed } from '../../shared/content';

export const STRIP_ICON: Record<StripIcon, { Icon: LucideIcon; label: string }> = {
  megaphone: { Icon: Megaphone, label: 'Megáfono' },
  bell: { Icon: Bell, label: 'Campana' },
  calendar: { Icon: CalendarDays, label: 'Calendario' },
  file: { Icon: FileText, label: 'Documento' },
  link: { Icon: Link2, label: 'Enlace' },
  video: { Icon: Video, label: 'Video' },
};

const PIXELS_PER_SECOND: Record<StripSpeed, number> = { slow: 35, normal: 55, fast: 85 };

function Items({ items, copy = false }: { items: StripItem[]; copy?: boolean }) {
  return (
    <ul
      className={`strip-run flex min-w-full shrink-0 items-center justify-around ${copy ? 'strip-copy' : ''}`}
      aria-hidden={copy || undefined}
    >
      {items.map((item, i) => {
        const { Icon } = STRIP_ICON[item.icon] ?? STRIP_ICON.megaphone;
        const body = (
          <>
            <Icon className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>{item.text}</span>
          </>
        );
        const box = 'flex min-h-11 items-center gap-2 whitespace-nowrap px-6 text-sm font-bold';
        return (
          <li key={i}>
            {item.url ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={copy ? -1 : undefined}
                className={`${box} underline decoration-white/40 underline-offset-4 hover:decoration-white focus-visible:outline-offset-[-4px] focus-visible:outline-white`}
              >
                {body}
              </a>
            ) : (
              <span className={box}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Strip({ items, speed = 'normal' }: { items: StripItem[]; speed?: StripSpeed }) {
  const [paused, setPaused] = useState(false);
  if (items.length === 0) return null;
  // Largo aproximado de la cinta: 8 px por letra y 72 de icono y márgenes. Con eso todas corren a la misma velocidad.
  const width = items.reduce((sum, i) => sum + i.text.length * 8 + 72, 0);
  const seconds = Math.round(Math.max(width, 1100) / PIXELS_PER_SECOND[speed]);
  return (
    <section aria-label="Avisos" className="flex w-full items-center bg-brand-950 text-white">
      <div
        className={`strip scrollbar-none flex min-w-0 flex-1 overflow-hidden ${paused ? 'strip-paused' : ''}`}
        style={{ '--strip-time': `${seconds}s` } as React.CSSProperties}
      >
        <Items items={items} />
        <Items items={items} copy />
      </div>
      <button
        type="button"
        onClick={() => setPaused(p => !p)}
        aria-label={paused ? 'Mover la cinta de avisos' : 'Detener la cinta de avisos'}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-blue-100 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-offset-[-4px] focus-visible:outline-white motion-reduce:hidden"
      >
        {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
      </button>
    </section>
  );
}
