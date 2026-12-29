// Gráficas de las métricas: línea en el tiempo, barras y mapa. SVG propio, sin librerías.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { COUNTRIES, MAP_HEIGHT, MAP_WIDTH, place } from './worldMap';

const LINE = '#1565c0';
const GRID = '#e2e8f0';
const HOUR = 3_600_000;

const caracas = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', ...options });
  return (at: number) => format.format(at);
};
const clock = caracas({ hour: 'numeric', minute: '2-digit' });
const day = caracas({ day: 'numeric', month: 'short' });
const weekday = caracas({ weekday: 'short', day: 'numeric', month: 'short' });

// "2:10 p. m. a 2:15 p. m." o "lun, 4 ene, de 8:00 a. m. a 12:00 m."
export function spanText(at: number, step: number) {
  const hours = `${clock(at)} a ${clock(at + step)}`;
  return step >= HOUR ? `${weekday(at)}, ${hours}` : hours;
}

// Tope redondo del eje: 1, 2, 5, 10, 20, 50…
function niceTop(max: number, whole: boolean) {
  if (max <= 0) return whole ? 4 : 1;
  const raw = max / 4;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find(m => m * base >= raw) ?? 10) * base;
  const clean = whole ? Math.max(1, Math.ceil(step)) : step;
  return clean * Math.ceil(max / clean);
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface Point {
  at: number;
  value: number | null; // null: en ese rato no hubo con qué promediar
  note?: string; // segunda línea del recuadro
}

export function TimeChart({
  title,
  points,
  step,
  format,
  whole = true,
}: {
  title: string;
  points: Point[];
  step: number;
  format: (n: number) => string;
  whole?: boolean;
}) {
  const [box, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const HEIGHT = 240;
  const PAD = { top: 12, right: 12, bottom: 26, left: 52 };
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = HEIGHT - PAD.top - PAD.bottom;
  const max = niceTop(Math.max(0, ...points.map(p => p.value ?? 0)), whole);
  const x = (i: number) => PAD.left + (points.length < 2 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v: number) => PAD.top + h - (v / max) * h;

  // Tramos seguidos: donde falta el dato, la línea se corta.
  const runs: number[][] = [];
  points.forEach((p, i) => {
    if (p.value === null) return;
    if (i === 0 || points[i - 1].value === null) runs.push([]);
    runs.at(-1)!.push(i);
  });
  const path = (run: number[]) => run.map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(points[i].value!).toFixed(1)}`).join('');

  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 92))));
  const labels = points.map((_, i) => i).filter(i => i % every === 0 && x(i) < width - 40);
  const daily = step >= 2 * HOUR;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left;
    setActive(Math.min(points.length - 1, Math.max(0, Math.round((left / Math.max(1, w)) * (points.length - 1)))));
  };
  const onKey = (e: KeyboardEvent) => {
    const go = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (go === undefined) return;
    e.preventDefault();
    setActive(now => Math.min(points.length - 1, Math.max(0, (now ?? points.length - 1) + go)));
  };

  // Al cambiar de rango puede quedar señalado un punto que ya no existe.
  const index = active !== null && active < points.length ? active : null;
  const shown = index === null ? null : points[index];
  return (
    <div ref={box} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          tabIndex={0}
          role="img"
          aria-label={`${title}. Con las flechas se recorre punto por punto.`}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          className="block touch-pan-y select-none"
        >
          {[0, 1, 2, 3, 4].map(k => {
            const v = (max / 4) * k;
            if (whole && !Number.isInteger(v)) return null;
            return (
              <g key={k}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} />
                <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-600 text-xs tabular-nums">
                  {format(v)}
                </text>
              </g>
            );
          })}
          {labels.map(i => (
            <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor="middle" className="fill-slate-600 text-xs">
              {daily ? day(points[i].at) : clock(points[i].at)}
            </text>
          ))}
          {runs.map(run =>
            run.length === 1 ? (
              <circle key={run[0]} cx={x(run[0])} cy={y(points[run[0]].value!)} r={4} fill={LINE} />
            ) : (
              <g key={run[0]}>
                <path d={`${path(run)}L${x(run.at(-1)!)} ${y(0)}L${x(run[0])} ${y(0)}Z`} fill={LINE} opacity={0.1} />
                <path d={path(run)} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            ),
          )}
          {index !== null && (
            <>
              <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={PAD.top + h} stroke="#64748b" />
              {shown!.value !== null && <circle cx={x(index)} cy={y(shown!.value)} r={5} fill={LINE} stroke="#fff" strokeWidth={2} />}
            </>
          )}
        </svg>
      )}
      {shown && index !== null && (
        <Tip x={x(index)} width={width} top={PAD.top}>
          <span className="block text-base font-bold text-ink">{shown.value === null ? 'Sin datos' : format(shown.value)}</span>
          <span className="block text-xs text-slate-600">{spanText(shown.at, step)}</span>
          {shown.note && <span className="block text-xs text-slate-600">{shown.note}</span>}
        </Tip>
      )}
      <span className="sr-only" aria-live="polite">
        {shown && `${spanText(shown.at, step)}: ${shown.value === null ? 'sin datos' : format(shown.value)}`}
      </span>
    </div>
  );
}

// Recuadro que sigue al cursor sin salirse de la gráfica.
function Tip({ x, width, top, children }: { x: number; width: number; top: number; children: ReactNode }) {
  const right = x > width / 2;
  return (
    <div
      className="pointer-events-none absolute z-10 w-max max-w-56 rounded-xl bg-white px-3 py-2 shadow-[0_8px_24px_-8px_rgba(15,34,58,0.35)] ring-1 ring-slate-200"
      style={right ? { right: width - x + 12, top } : { left: x + 12, top }}
    >
      {children}
    </div>
  );
}

export interface BarRow {
  key: string;
  label: ReactNode;
  value: number;
  text: string;
  title?: string;
}

// Lista ordenada con barras. El largo se compara con el mayor de la lista.
export function BarList({ rows }: { rows: BarRow[] }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map(r => (
        <li key={r.key} title={r.title}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words text-slate-800">{r.label}</span>
            <span className="shrink-0 tabular-nums text-slate-700">{r.text}</span>
          </div>
          <div className="mt-1 h-2 rounded-r bg-slate-100">
            <div
              className="h-full origin-left rounded-r bg-brand-700 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ transform: `scaleX(${r.value / max})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// Un solo tono, de claro a oscuro.
const SHADES = ['#bbdefb', '#7ab8f0', '#3d8bd9', '#1565c0', '#0a3a80'];
const EMPTY_LAND = '#e2e8f0';

export interface MapPlace {
  key: string;
  name: string;
  lat: number;
  lon: number;
  n: number;
}

type View = 'mundo' | 'venezuela';
// Recorte del mapa: [izquierda, arriba, ancho, alto].
const VIEWS: Record<View, [number, number, number, number]> = {
  mundo: [0, 0, MAP_WIDTH, MAP_HEIGHT],
  venezuela: (() => {
    const [cx, cy] = place(6.8, -66.5);
    const w = 62;
    const h = (w * MAP_HEIGHT) / MAP_WIDTH;
    return [cx - w / 2, cy - h / 2, w, h];
  })(),
};

export function WorldMap({
  countries,
  places,
  countryName,
  format,
}: {
  countries: Record<string, number>;
  places: MapPlace[];
  countryName: (code: string) => string;
  format: (n: number) => string;
}) {
  const [box, width] = useWidth();
  const [view, setView] = useState<View>('mundo');
  const [tip, setTip] = useState<{ x: number; y: number; name: string; n: number } | null>(null);
  const [vx, vy, vw, vh] = VIEWS[view];
  const scale = vw / Math.max(1, width); // unidades del mapa por píxel
  const max = Math.max(1, ...Object.values(countries));
  const shade = (n: number) => SHADES[Math.min(SHADES.length - 1, Math.floor((Math.log(n + 1) / Math.log(max + 1)) * SHADES.length))];
  const biggest = Math.max(1, ...places.map(p => p.n));

  const show = (name: string, n: number) => (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, name, n });
  };

  return (
    <div>
      <div ref={box} className="relative overflow-hidden rounded-xl bg-slate-50" onPointerLeave={() => setTip(null)}>
        <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} className="block w-full" role="img" aria-label="Mapa de donde vienen las visitas">
          {COUNTRIES.map(([code, d], i) => {
            const n = countries[code] ?? 0;
            return (
              <path
                key={i}
                d={d}
                fill={n ? shade(n) : EMPTY_LAND}
                stroke="#f8fafc"
                strokeWidth={scale * 0.8}
                onPointerMove={show(countryName(code), n)}
                className="transition-opacity hover:opacity-80"
              />
            );
          })}
          {places.map(p => {
            const [x, y] = place(p.lat, p.lon);
            const r = (4 + 7 * Math.sqrt(p.n / biggest)) * scale;
            return (
              <g key={p.key} onPointerMove={show(p.name, p.n)}>
                <circle cx={x} cy={y} r={Math.max(r, 12 * scale)} fill="transparent" />
                <circle cx={x} cy={y} r={r} fill="#c2410c" fillOpacity={0.85} stroke="#fff" strokeWidth={2 * scale} />
              </g>
            );
          })}
        </svg>
        {tip && (
          <Tip x={tip.x} width={width} top={Math.max(4, tip.y - 30)}>
            <span className="block text-sm font-bold text-ink">{format(tip.n)}</span>
            <span className="block text-xs text-slate-600">{tip.name}</span>
          </Tip>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Zona del mapa" className="flex rounded-xl bg-slate-100 p-1">
          {(['mundo', 'venezuela'] as const).map(id => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
                setTip(null);
              }}
              className={`min-h-9 rounded-lg px-3 text-sm font-bold transition-colors ${view === id ? 'bg-white text-brand-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-ink'}`}
            >
              {id === 'mundo' ? 'Mundo' : 'Venezuela'}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-slate-600">
          Menos
          <span className="flex" aria-hidden="true">
            {SHADES.map(c => (
              <span key={c} className="h-2.5 w-5" style={{ background: c }} />
            ))}
          </span>
          Más visitas
          <span className="ml-3 h-2.5 w-2.5 rounded-full bg-[#c2410c]" aria-hidden="true" /> Ciudad
        </p>
      </div>
    </div>
  );
}
