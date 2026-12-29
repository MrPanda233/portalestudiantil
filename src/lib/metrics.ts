// Visitas, secciones y clics para las métricas del panel (worker/metrics.ts).
// Se juntan y se mandan cada tanto, después de que la página cargó, para no hacer esperar a nadie.
// No se manda lo que la persona escribe ni las asignaturas que marca.
import type { PageLoad, VisitEvent, VisitReport } from '../../shared/metrics';
import { inUse } from './active';
import { noteBlocked } from './net';

const VISIT_KEY = 'visita';
const NEW_VISIT_AFTER = 30 * 60_000;
const PAUSE_KEY = 'visita-pausa';
// Cada envío gasta un pedido de los 100.000 diarios del plan gratuito: pocos y juntos.
const CHECK_EVERY = 20_000;
const EVERY = 60_000;
const ALIVE_EVERY = 180_000; // aviso de que sigue en la página, para "en línea ahora"
const MANY = 15; // de aquí en adelante, un envío cada cinco minutos
const SHORT_STAY = 15_000;
const MAX_WAITING = 160;
const PER_REPORT = 80;

let started = false;
let timer = 0;
let id = '';
let startedAt = 0;
let first = false;
let waiting: VisitEvent[] = [];
let load: PageLoad | undefined;
let sending = false;
let lastSent = 0;
let sentCount = 0;
let errors = 0;
let section = '';
let sectionSince = 0;
let seen = 0;

function openVisit() {
  const now = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? 'null') as { id: string; start: number; last: number } | null;
    if (saved && now - saved.last < NEW_VISIT_AFTER) {
      id = saved.id;
      startedAt = saved.start;
      return;
    }
  } catch {
    // Almacenamiento bloqueado: cada carga cuenta como una visita.
  }
  id = crypto.randomUUID();
  startedAt = now;
  first = true;
}

function rememberVisit() {
  try {
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ id, start: startedAt, last: Date.now() }));
  } catch {
    // Sin almacenamiento no pasa nada.
  }
}

function push(kind: VisitEvent[1], name: string, ms = 0, place = section): VisitEvent | null {
  if (!started || !name || waiting.length >= MAX_WAITING) return null;
  const event: VisitEvent = [Math.round((Date.now() - startedAt) / 1000), kind, name.slice(0, 70), Math.round(ms), place];
  waiting.push(event);
  return event;
}

// Tiempo en la sección abierta. Con la pestaña oculta no corre.
function closeSection() {
  if (section && sectionSince) push('d', section, performance.now() - sectionSince);
  sectionSince = 0;
}

export function trackSection(name: string) {
  if (!started || name === section) return;
  closeSection();
  section = name;
  sectionSince = document.hidden ? 0 : performance.now();
  push('s', name, 0, name);
}

export const trackUse = (name: string) => void push('u', name);

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
// Solo la primera línea y sin la cantidad del final: "Semestre I / 3 de 5" y "Ver pasadas (4)" cambian a cada rato.
const firstLine = (el: HTMLElement) =>
  clean(
    el.innerText
      .trim()
      .split('\n')[0]
      .replace(/\s*\(\d+\)$/, ''),
  );

// Nombre del botón: `data-m` si lo tiene (para botones con texto que cambia), su etiqueta o su texto.
function nameOf(target: Element) {
  const tagged = target.closest<HTMLElement>('[data-m]');
  const el = target.closest<HTMLElement>('button, a[href], summary, label, input, select, [role="option"], [role="menuitem"]');
  if (!el) return '';
  // Al tocar una etiqueta, el navegador repite el clic en su casilla: se cuenta ese.
  if (el instanceof HTMLLabelElement && el.control && !el.control.contains(target)) return '';
  if (tagged && (tagged.contains(el) || el.contains(tagged))) return tagged.dataset.m ?? '';
  if (el instanceof HTMLInputElement) {
    if (el.type !== 'checkbox' && el.type !== 'radio')
      return `Campo: ${clean(el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent) || el.type}`;
    return clean(el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent);
  }
  return clean(el.getAttribute('aria-label')) || firstLine(el) || clean(el.title) || clean(el.querySelector('img')?.alt);
}

// Clics recientes, para sumarles lo que tardó el pedido que hicieron al servidor.
let recent: { at: number; event: VisitEvent }[] = [];

function onClick(e: MouseEvent) {
  if (!e.isTrusted || !(e.target instanceof Element)) return;
  const name = nameOf(e.target);
  if (!name) return;
  const at = e.timeStamp;
  const event = push('b', name);
  if (!event) return;
  recent = [...recent.filter(r => at - r.at < 10_000), { at, event }];
  // Hasta que la pantalla se vuelve a dibujar con el cambio.
  requestAnimationFrame(() =>
    setTimeout(() => {
      event[3] = Math.max(event[3], Math.round(performance.now() - at));
    }),
  );
}

function watchTimings() {
  const observe = (type: string, read: (entry: PerformanceEntry) => void) => {
    try {
      new PerformanceObserver(list => list.getEntries().forEach(read)).observe({ type, buffered: true });
    } catch {
      // Navegador sin esa medida.
    }
  };
  if (!document.hidden)
    observe('largest-contentful-paint', entry => {
      seen = entry.startTime;
    });
  observe('resource', entry => {
    const { startTime, name } = entry;
    const end = (entry as PerformanceResourceTiming).responseEnd;
    if (!name.includes('/api/') || name.includes('/api/metrics')) return;
    const click = recent.filter(r => startTime >= r.at && startTime - r.at < 250).at(-1);
    if (click) click.event[3] = Math.max(click.event[3], Math.round(end - click.at));
  });
}

function readLoad() {
  const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (!nav) return;
  const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const bytes = files.reduce((sum, f) => sum + (f.transferSize || 0), nav.transferSize || 0);
  load = {
    server: Math.round(nav.responseStart),
    seen: Math.round(seen),
    full: Math.round(nav.loadEventEnd),
    kb: Math.round(bytes / 1024),
  };
}

function sourceHost() {
  try {
    const { host } = new URL(document.referrer);
    return host === location.host ? '' : host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function send() {
  if (sending || !started) return;
  sending = true;
  const events = waiting.slice(0, PER_REPORT);
  const report: VisitReport = {
    id,
    first,
    age: Math.round((Date.now() - startedAt) / 1000),
    screen: `${screen.width}x${screen.height}`,
    from: sourceHost(),
    load,
    events,
  };
  try {
    const response = await fetch('/api/metrics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    });
    lastSent = Date.now();
    sentCount++;
    void noteBlocked(response);
    // Si el servidor pide esperar o falla, se intenta en la próxima vuelta.
    if (response.ok || response.status < 429) {
      waiting = waiting.slice(events.length);
      load = undefined;
      first = false;
      rememberVisit();
    }
    if (response.ok && ((await response.json()) as { pause?: boolean }).pause) pauseToday();
  } catch {
    // Sin conexión: queda para la próxima.
  } finally {
    sending = false;
  }
}

// El servidor avisó que las métricas llegaron a su tope de hoy.
const today = () => new Date().toISOString().slice(0, 10);

function pauseToday() {
  started = false;
  waiting = [];
  window.clearInterval(timer);
  try {
    localStorage.setItem(PAUSE_KEY, today());
  } catch {
    // Sin almacenamiento, la próxima carga pregunta de nuevo.
  }
}

function pausedToday() {
  try {
    return localStorage.getItem(PAUSE_KEY) === today();
  } catch {
    return false;
  }
}

// Al cambiar de pestaña se manda lo pendiente por si no vuelve. Si solo miró un momento y no tocó nada, espera al próximo envío.
function worthSending() {
  if (load || waiting.some(e => e[1] !== 'd')) return true;
  const stay = waiting.reduce((sum, e) => sum + e[3], 0);
  return stay >= SHORT_STAY && Date.now() - lastSent >= (sentCount < MANY ? SHORT_STAY : EVERY);
}

export function startMetrics() {
  if (started || pausedToday() || typeof crypto.randomUUID !== 'function') return;
  started = true;
  openVisit();
  watchTimings();

  document.addEventListener('click', onClick, { capture: true, passive: true });
  const onError = (message: unknown) => {
    const text = clean(String(message));
    if (errors++ < 5 && text && !/ResizeObserver|^Script error/.test(text)) push('x', text);
  };
  window.addEventListener('error', e => onError(e.message));
  window.addEventListener('unhandledrejection', e => onError((e.reason as Error | undefined)?.message ?? e.reason));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      closeSection();
      if (worthSending()) void send();
    } else if (section) sectionSince = performance.now();
  });

  const begin = () =>
    setTimeout(() => {
      readLoad();
      void send();
      timer = window.setInterval(() => {
        const since = Date.now() - lastSent + 1000;
        const every = sentCount < 2 ? CHECK_EVERY : sentCount < MANY ? EVERY : 5 * EVERY;
        if ((waiting.length > 0 && since > every) || (inUse() && since > Math.max(every, ALIVE_EVERY))) void send();
      }, CHECK_EVERY);
    }, 2_500);
  if (document.readyState === 'complete') begin();
  else window.addEventListener('load', begin, { once: true });
}
