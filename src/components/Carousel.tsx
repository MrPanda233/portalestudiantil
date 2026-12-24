// Carrusel de la portada. Pasa solo cada 6 segundos y se detiene al pasar el ratón, al usar el teclado,
// con el botón de pausa o si la pestaña no está a la vista. En el teléfono se desliza con el dedo.
// La imagen se ve completa siempre, sea ancha, cuadrada o vertical: el espacio que sobra lo llena ella misma, borrosa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { mediaUrl, type Slide } from '../../shared/content';

const EVERY = 6000;

const slideVariants = {
  enter: (dir: number) => ({ x: dir > 0 ? '100%' : '-100%' }),
  center: { x: 0 },
  exit: (dir: number) => ({ x: dir > 0 ? '-100%' : '100%' }),
};

function Picture({ slide, onError }: { slide: Slide; onError: () => void }) {
  const src = mediaUrl(slide.media);
  return (
    <>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl"
      />
      <img
        src={src}
        alt={slide.alt}
        width={slide.w}
        height={slide.h}
        draggable={false}
        onError={onError}
        className="relative h-full w-full object-contain"
      />
    </>
  );
}

export function Carousel({ slides }: { slides: Slide[] }) {
  // Una foto que no carga se salta, en vez de dejar un hueco.
  const [broken, setBroken] = useState<number[]>([]);
  const shown = slides.filter(s => !broken.includes(s.media));
  const [[current, dir], setCurrent] = useState([0, 1]);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const still = useReducedMotion();
  const dragged = useRef(false);
  const total = shown.length;
  const index = total ? ((current % total) + total) % total : 0;

  const go = useCallback((step: number) => setCurrent(([i]) => [i + step, step]), []);

  const running = total > 1 && !paused && !held && !still;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => !document.hidden && go(1), EVERY);
    return () => window.clearInterval(timer);
  }, [running, go, index]);

  // La siguiente se descarga antes de que le toque.
  const next = total > 1 ? shown[(index + 1) % total].media : 0;
  useEffect(() => {
    if (next) new Image().src = mediaUrl(next);
  }, [next]);

  if (total === 0) return null;
  const slide = shown[index];
  const arrow =
    'absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-brand-800 shadow-[0_4px_14px_-4px_rgba(8,34,56,0.5)] transition-colors hover:bg-white hover:text-brand-950 sm:flex';

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Destacados"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={e => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
      className="mb-6 md:mb-8"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-brand-950 ring-1 ring-slate-200 sm:aspect-auto sm:h-[20rem] lg:h-[22rem]">
        <AnimatePresence initial={false} custom={dir}>
          <m.div
            key={`${current}-${slide.media}`}
            custom={dir}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: 'spring', stiffness: 260, damping: 34 }}
            drag={total > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.6}
            onDragStart={() => {
              dragged.current = true;
            }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60 || info.velocity.x < -400) go(1);
              else if (info.offset.x > 60 || info.velocity.x > 400) go(-1);
              // El clic llega después de soltar: se espera para no abrir el enlace al deslizar.
              window.setTimeout(() => {
                dragged.current = false;
              }, 50);
            }}
            role="group"
            aria-roledescription="imagen"
            aria-label={`${index + 1} de ${total}`}
            className="absolute inset-0 touch-pan-y overflow-hidden"
          >
            {slide.url ? (
              <a
                href={slide.url}
                target="_blank"
                rel="noopener noreferrer"
                draggable={false}
                onClick={e => dragged.current && e.preventDefault()}
                className="block h-full w-full focus-visible:outline-offset-[-4px]"
              >
                <Picture slide={slide} onError={() => setBroken(list => [...list, slide.media])} />
              </a>
            ) : (
              <Picture slide={slide} onError={() => setBroken(list => [...list, slide.media])} />
            )}
          </m.div>
        </AnimatePresence>

        {total > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Imagen anterior" className={`${arrow} left-3`}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Imagen siguiente" className={`${arrow} right-3`}>
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="mt-1 flex items-center justify-center">
          {shown.map((s, i) => (
            <button
              key={s.media}
              type="button"
              onClick={() => i !== index && go(i - index)}
              aria-label={`Ver la imagen ${i + 1}`}
              aria-current={i === index}
              className="group flex h-11 w-7 items-center justify-center"
            >
              <span
                className={`h-2 rounded-full transition-[width,background-color] duration-200 ${i === index ? 'w-6 bg-brand-700' : 'w-2 bg-slate-400 group-hover:bg-slate-500'}`}
              />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPaused(p => !p)}
            aria-label={paused ? 'Pasar las imágenes solas' : 'Detener el carrusel'}
            className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-white hover:text-ink motion-reduce:hidden"
          >
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      )}
    </section>
  );
}
