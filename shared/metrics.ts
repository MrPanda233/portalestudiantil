// Métricas del sitio: lo que manda el navegador (/api/metrics) y lo que lee el panel (/api/admin/metrics).

export const METRICS_DAYS = 31; // cuánto se guarda

export type RangeId = '1h' | '6h' | '12h' | '24h' | '7d' | '15d' | '30d';

const MIN = 60_000;
const H = 60 * MIN;

// `step`: cuánto abarca cada punto de la gráfica. `every`: cada cuánto se refresca el panel.
export const RANGES: { id: RangeId; label: string; span: number; step: number; every: number }[] = [
  { id: '1h', label: 'Última hora', span: H, step: MIN, every: 15_000 },
  { id: '6h', label: 'Últimas 6 horas', span: 6 * H, step: 5 * MIN, every: 30_000 },
  { id: '12h', label: 'Últimas 12 horas', span: 12 * H, step: 10 * MIN, every: 30_000 },
  { id: '24h', label: 'Últimas 24 horas', span: 24 * H, step: 20 * MIN, every: 60_000 },
  { id: '7d', label: 'Últimos 7 días', span: 7 * 24 * H, step: 2 * H, every: 180_000 },
  { id: '15d', label: 'Últimos 15 días', span: 15 * 24 * H, step: 4 * H, every: 600_000 },
  { id: '30d', label: 'Últimos 30 días', span: 30 * 24 * H, step: 6 * H, every: 900_000 },
];

// Lo que hace el visitante: [segundo de la visita, tipo, nombre, milisegundos, sección]
//   s  abrió una sección        d  tiempo que estuvo en ella
//   b  tocó un botón            u  usó una herramienta (tabla de notas, PDF…)
//   x  error en la página
export type VisitEvent = [number, 's' | 'd' | 'b' | 'u' | 'x', string, number, string];

export interface PageLoad {
  server: number; // primera respuesta del servidor, en ms
  seen: number; // contenido a la vista
  full: number; // todo cargado
  kb: number; // lo que se descargó
}

export interface VisitReport {
  id: string;
  first: boolean; // la visita empieza con este envío
  age: number; // segundos desde que empezó
  screen: string;
  from: string; // sitio desde donde llegó
  load?: PageLoad;
  events: VisitEvent[];
}

export interface Totals {
  visits: number;
  loads: number;
  loadMs: number;
  views: number;
  clicks: number;
  clickMs: number;
  requests: number;
  requestMs: number;
  errors: number;
  cut: number;
  attacks: number;
}

export interface Count {
  name: string;
  n: number;
  ms: number; // suma; el promedio es ms / n
  max: number;
}

// Grupos de conteo de `counts`.
export type CountKind =
  | 'seccion'
  | 'tiempo'
  | 'boton'
  | 'uso'
  | 'error'
  | 'carga'
  | 'rapidez'
  | 'ruta'
  | 'estado'
  | 'perdida'
  | 'corte'
  | 'cortada'
  | 'panel'
  | 'ataque'
  | 'atacante'
  | 'ip'
  | 'pais'
  | 'ciudad'
  | 'equipo'
  | 'sistema'
  | 'navegador'
  | 'pantalla'
  | 'red'
  | 'origen';

export interface IpInfo {
  ip: string;
  firstAt: number;
  lastAt: number;
  country: string;
  city: string;
  isp: string;
  device: string;
}

export interface BlockedIp {
  ip: string;
  until: number | null;
  at: number;
  by: string;
  reason: string;
}

// Un intento de ataque: qué buscaba, dónde y desde qué IP.
export interface Attack {
  at: number;
  ip: string;
  kind: string;
  target: string;
}

// Equipo que atacó varias veces y quedó fuera un rato (worker/mitigation.ts).
export interface Pause {
  id: number;
  ip: string;
  device: string;
  place: string; // país|ciudad
  until: number;
  at: number;
  times: number;
  reason: string;
}

// Lo que se ha gastado hoy del plan gratuito. El día empieza a las 8:00 p. m. de Venezuela.
export interface DayUse {
  requests: number; // todos los pedidos al servidor
  panel: number; // de esos, los del panel de administración
  cut: number; // los que se frenaron
  reports: number; // los que hicieron las métricas
  written: number; // filas que escribieron las métricas
  visits: number;
}

export interface MetricsAnswer {
  now: number;
  range: RangeId;
  since: number;
  startedAt: number | null; // primer dato guardado
  totals: Totals;
  before: Totals | null; // el periodo anterior, para comparar
  series: (Totals & { at: number })[];
  counts: Partial<Record<CountKind, { distinct: number; top: Count[] }>>;
  ips: Record<string, IpInfo>;
  online: number;
  blocked: BlockedIp[];
  attacks: Attack[]; // los más recientes
  paused: Pause[];
  today: DayUse;
  adminsOnline: number;
  you: string; // la IP de quien mira
  full: boolean; // hoy se llegó al tope de registro
  slow: boolean; // el panel leyó mucho hoy y se refresca cada media hora
}

export interface VisitRow {
  id: string;
  at: number;
  lastAt: number;
  ip: string;
  country: string;
  city: string;
  isp: string;
  device: string;
  screen: string;
  from: string;
  loadMs: number;
  views: number;
  clicks: number;
}

export interface VisitDetail {
  events: VisitEvent[];
}
