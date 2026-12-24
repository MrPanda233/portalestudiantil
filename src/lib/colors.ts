import type { ColorName } from '../../shared/content';

// Clases completas escritas a mano: Tailwind solo incluye las que encuentra tal cual en el código.
export const COLOR_CLASSES: Record<ColorName, { tag: string; label: string }> = {
  slate: { tag: 'bg-slate-200 text-slate-800 ring-slate-400', label: 'Gris' },
  red: { tag: 'bg-red-200 text-red-950 ring-red-400', label: 'Rojo' },
  rose: { tag: 'bg-rose-200 text-rose-950 ring-rose-400', label: 'Frambuesa' },
  pink: { tag: 'bg-pink-200 text-pink-950 ring-pink-400', label: 'Rosado' },
  fuchsia: { tag: 'bg-fuchsia-200 text-fuchsia-950 ring-fuchsia-400', label: 'Fucsia' },
  purple: { tag: 'bg-purple-200 text-purple-950 ring-purple-400', label: 'Morado' },
  violet: { tag: 'bg-violet-200 text-violet-950 ring-violet-400', label: 'Violeta' },
  indigo: { tag: 'bg-indigo-200 text-indigo-950 ring-indigo-400', label: 'Índigo' },
  blue: { tag: 'bg-blue-200 text-blue-950 ring-blue-400', label: 'Azul' },
  sky: { tag: 'bg-sky-200 text-sky-950 ring-sky-400', label: 'Azul cielo' },
  cyan: { tag: 'bg-cyan-200 text-cyan-950 ring-cyan-500', label: 'Celeste' },
  teal: { tag: 'bg-teal-200 text-teal-950 ring-teal-500', label: 'Verde azulado' },
  emerald: { tag: 'bg-emerald-200 text-emerald-950 ring-emerald-500', label: 'Esmeralda' },
  green: { tag: 'bg-green-200 text-green-950 ring-green-500', label: 'Verde' },
  lime: { tag: 'bg-lime-200 text-lime-950 ring-lime-500', label: 'Lima' },
  yellow: { tag: 'bg-yellow-200 text-yellow-950 ring-yellow-500', label: 'Amarillo' },
  amber: { tag: 'bg-amber-200 text-amber-950 ring-amber-500', label: 'Ámbar' },
  orange: { tag: 'bg-orange-200 text-orange-950 ring-orange-400', label: 'Naranja' },

  black: { tag: 'bg-slate-900 text-white ring-slate-900', label: 'Negro' },
  wine: { tag: 'bg-rose-900 text-white ring-rose-900', label: 'Vino' },
  crimson: { tag: 'bg-red-600 text-white ring-red-600', label: 'Rojo vivo' },
  coral: { tag: 'bg-rose-400 text-rose-950 ring-rose-500', label: 'Coral' },
  magenta: { tag: 'bg-fuchsia-700 text-white ring-fuchsia-700', label: 'Magenta' },
  plum: { tag: 'bg-purple-900 text-white ring-purple-900', label: 'Ciruela' },
  grape: { tag: 'bg-violet-600 text-white ring-violet-600', label: 'Uva' },
  navy: { tag: 'bg-blue-900 text-white ring-blue-900', label: 'Azul marino' },
  royal: { tag: 'bg-blue-600 text-white ring-blue-600', label: 'Azul rey' },
  petrol: { tag: 'bg-cyan-800 text-white ring-cyan-800', label: 'Petróleo' },
  turquoise: { tag: 'bg-teal-400 text-teal-950 ring-teal-500', label: 'Turquesa' },
  forest: { tag: 'bg-green-900 text-white ring-green-900', label: 'Verde bosque' },
  grass: { tag: 'bg-green-700 text-white ring-green-700', label: 'Verde hoja' },
  olive: { tag: 'bg-lime-800 text-white ring-lime-800', label: 'Oliva' },
  gold: { tag: 'bg-yellow-400 text-yellow-950 ring-yellow-600', label: 'Dorado' },
  tangerine: { tag: 'bg-orange-400 text-orange-950 ring-orange-600', label: 'Mandarina' },
  brown: { tag: 'bg-amber-900 text-white ring-amber-900', label: 'Marrón' },
};

export const DEFAULT_COLOR = COLOR_CLASSES.slate;
