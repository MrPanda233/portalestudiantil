// Métricas del sitio en vivo y bloqueo de IP. Los datos salen de worker/metrics.ts.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Ban, ChevronDown, Table2 } from 'lucide-react';
import {
  METRICS_DAYS,
  RANGES,
  type BlockedIp,
  type Count,
  type CountKind,
  type MetricsAnswer,
  type Pause,
  type RangeId,
  type Totals,
  type VisitDetail,
  type VisitEvent,
  type VisitRow,
} from '../../../shared/metrics';
import { Dropdown } from '../../components/Dropdown';
import { inUse } from '../../lib/active';
import { api, ApiError, dateTime, relative } from '../api';
import { BarList, TimeChart, WorldMap, spanText, type Point } from '../charts';
import { Badge, Button, Empty, Field, Panel, SectionTitle, Segmented, Select, Text, inputClass, useDraft } from '../ui';
import Admins from './Admins';

const number = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 1 });
const whole = (n: number) => number.format(n);
// 340 ms, 1,8 s, 3 min 20 s
const time = (ms: number) => {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${decimal.format(ms / 1000)} s`;
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min${seconds ? ` ${seconds} s` : ''}`;
};
const average = (sum: number, n: number) => (n > 0 ? sum / n : null);
const times = (n: number, one: string, many: string) => `${whole(n)} ${n === 1 ? one : many}`;

const regions = new Intl.DisplayNames('es', { type: 'region' });
const countryName = (code: string) => {
  if (code === 'T1') return 'Red Tor';
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX') return 'País desconocido';
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
};
const placeName = (country: string, city: string) => (city ? `${city}, ${countryName(country)}` : countryName(country));

type Row = Totals & { at: number };

interface Measure {
  id: string;
  label: string;
  value: (t: Totals) => number | null;
  format: (n: number) => string;
  note?: (r: Row) => string;
  whole?: boolean;
  lessIsBetter?: boolean;
}

const MEASURES: Measure[] = [
  { id: 'visitas', label: 'Visitas', value: t => t.visits, format: whole },
  { id: 'vistas', label: 'Secciones vistas', value: t => t.views, format: whole },
  {
    id: 'clics',
    label: 'Clics',
    value: t => t.clicks,
    format: whole,
    note: r => (r.clicks ? `Respondieron en ${time(r.clickMs / r.clicks)}` : ''),
  },
  {
    id: 'carga',
    label: 'Tiempo de carga',
    value: t => average(t.loadMs, t.loads),
    format: time,
    whole: false,
    lessIsBetter: true,
    note: r => (r.loads ? `Promedio de ${times(r.loads, 'carga', 'cargas')}` : ''),
  },
  {
    id: 'pedidos',
    label: 'Pedidos al servidor',
    value: t => t.requests,
    format: whole,
    note: r => (r.requests ? `Respondidos en ${time(r.requestMs / r.requests)}` : ''),
  },
  {
    id: 'respuesta',
    label: 'Respuesta del servidor',
    value: t => average(t.requestMs, t.requests),
    format: time,
    whole: false,
    lessIsBetter: true,
  },
  { id: 'cortados', label: 'Pedidos frenados', value: t => t.cut, format: whole, lessIsBetter: true },
  { id: 'ataques', label: 'Intentos de ataque', value: t => t.attacks, format: whole, lessIsBetter: true },
  { id: 'errores', label: 'Errores', value: t => t.errors, format: whole, lessIsBetter: true },
];

type Tab = 'resumen' | 'uso' | 'visitantes' | 'seguridad';

export default function Metrics({ onError }: { onError: (err: unknown) => void }) {
  const [range, setRange] = useState<RangeId>('24h');
  const [tab, setTab] = useState<Tab>('resumen');
  const [data, setData] = useState<MetricsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = useRef(range);
  const loaded = useRef(false);

  const load = useCallback(
    async (id: RangeId) => {
      try {
        const answer = await api<MetricsAnswer>(`metrics?rango=${id}`);
        if (wanted.current !== id) return;
        loaded.current = true;
        setData(answer);
        setFailed(false);
      } catch (err) {
        if (wanted.current !== id) return;
        setFailed(true);
        // Un fallo de conexión al refrescar no necesita aviso: se reintenta solo.
        if (!loaded.current || (err instanceof ApiError && err.status === 401)) onError(err);
      }
    },
    [onError],
  );

  useEffect(() => {
    wanted.current = range;
    void load(range);
    const { every } = RANGES.find(r => r.id === range)!;
    const timer = window.setInterval(() => inUse() && void load(range), every);
    const onVisibility = () => {
      if (!document.hidden) void load(range);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [range, load]);

  const setBlocked = (blocked: BlockedIp[]) => setData(d => d && { ...d, blocked });
  const stale = data !== null && data.range !== range;

  return (
    <>
      <SectionTitle
        title="Métricas y seguridad"
        actions={
          <Dropdown
            label="Periodo"
            value={range}
            onChange={v => setRange(v as RangeId)}
            options={RANGES.map(r => ({ value: r.id, label: r.label }))}
            className="w-52"
          />
        }
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          tabs
          label="Métricas"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'resumen', label: 'Resumen' },
            { id: 'uso', label: 'Secciones y botones' },
            { id: 'visitantes', label: 'Visitantes' },
            { id: 'seguridad', label: 'Seguridad' },
          ]}
        />
        {data && (
          <p className="flex items-center gap-2 text-sm text-slate-700" role="status">
            <span className={`h-2 w-2 rounded-full ${failed ? 'bg-amber-500' : 'bg-emerald-600'}`} aria-hidden="true" />
            {failed
              ? 'Sin conexión, reintentando'
              : `En vivo: ${times(data.online, 'persona', 'personas')} en la página, ${times(data.adminsOnline, 'administrador', 'administradores')} en el panel`}
          </p>
        )}
      </div>

      {data?.full && (
        <p className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-inset ring-amber-200">
          Las métricas llegaron al tope de hoy y dejaron de contar para no gastar el plan gratuito. Siguen a las 8:00 p. m.
        </p>
      )}

      {data?.slow && (
        <p className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-inset ring-amber-200">
          Las métricas se han mirado mucho hoy. Hasta las 8:00 p. m. se actualizan cada media hora.
        </p>
      )}

      {!data ? (
        failed ? (
          <Empty action={<Button onClick={() => void load(range)}>Intentar de nuevo</Button>}>No se pudieron cargar las métricas.</Empty>
        ) : (
          <div className="space-y-5" aria-busy="true">
            <div className="h-44 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
            <div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
          </div>
        )
      ) : (
        <div className={`space-y-5 transition-opacity duration-150 ${stale ? 'opacity-50' : ''}`} aria-busy={stale}>
          {tab === 'resumen' && <Summary data={data} />}
          {tab === 'uso' && <Usage data={data} />}
          {tab === 'visitantes' && <Visitors data={data} range={range} onBlocked={setBlocked} onError={onError} />}
          {tab === 'seguridad' && (
            <Security data={data} onBlocked={setBlocked} onPaused={paused => setData(d => d && { ...d, paused })} onError={onError} />
          )}
        </div>
      )}
    </>
  );
}

const topOf = (data: MetricsAnswer, kind: CountKind): Count[] => data.counts[kind]?.top ?? [];

// Resumen

// Cambio contra el periodo anterior.
function Change({ now, before, lessIsBetter }: { now: number | null; before: number | null; lessIsBetter?: boolean }) {
  if (now === null || !before) return null;
  const change = Math.round((now / before - 1) * 100);
  if (change === 0) return <span className="text-xs text-slate-600">Igual que antes</span>;
  const good = change < 0 === Boolean(lessIsBetter);
  const Icon = change > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold ${good ? 'text-emerald-800' : 'text-red-800'}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {whole(Math.abs(change))} %<span className="sr-only">{change > 0 ? ' más' : ' menos'} que el periodo anterior</span>
    </span>
  );
}

function Summary({ data }: { data: MetricsAnswer }) {
  const [chosen, setChosen] = useState('visitas');
  const [asTable, setAsTable] = useState(false);
  const { step } = RANGES.find(r => r.id === data.range)!;
  const measure = MEASURES.find(x => x.id === chosen)!;
  const points: Point[] = data.series.map(r => ({ at: r.at, value: measure.value(r), note: measure.note?.(r) }));
  const speeds = ['Menos de 1 s', '1 a 2,5 s', '2,5 a 4 s', 'Más de 4 s']
    .map(name => topOf(data, 'rapidez').find(c => c.name === name))
    .filter(c => c !== undefined);
  const loads = topOf(data, 'carga');
  const loadLine = (name: string) => {
    const c = loads.find(x => x.name === name);
    return c ? c.ms / c.n : null;
  };
  const cities = topOf(data, 'ciudad').map(c => {
    const [country, city, lat, lon] = c.name.split('|');
    return { key: c.name, name: placeName(country, city), lat: Number(lat), lon: Number(lon), n: c.n, city };
  });

  return (
    <>
      <Panel>
        <div role="group" aria-label="Qué muestra la gráfica" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {MEASURES.map(x => {
            const now = x.value(data.totals);
            const on = x.id === chosen;
            return (
              <button
                key={x.id}
                type="button"
                aria-pressed={on}
                onClick={() => setChosen(x.id)}
                className={`rounded-xl px-3 py-2.5 text-left transition-colors max-sm:last:col-span-2 ${on ? 'bg-blue-50 ring-2 ring-inset ring-brand-700' : 'ring-1 ring-inset ring-slate-200 hover:bg-slate-50'}`}
              >
                <span className="block text-xs font-bold text-slate-600">{x.label}</span>
                <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xl font-bold text-ink">{now === null ? 'Sin datos' : x.format(now)}</span>
                  <Change now={now} before={data.before && x.value(data.before)} lessIsBetter={x.lessIsBetter} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="mb-2 mt-5 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">{measure.label}</h2>
          <Button small tone="ghost" Icon={Table2} aria-pressed={asTable} onClick={() => setAsTable(v => !v)}>
            {asTable ? 'Ver gráfica' : 'Ver tabla'}
          </Button>
        </div>
        {asTable ? (
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-sm tabular-nums">
              <tbody className="divide-y divide-slate-100">
                {[...points].reverse().map(p => (
                  <tr key={p.at}>
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal text-slate-700">
                      {spanText(p.at, step)}
                    </th>
                    <td className="py-1.5 text-right font-bold text-ink">{p.value === null ? 'Sin datos' : measure.format(p.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <TimeChart title={measure.label} points={points} step={step} format={measure.format} whole={measure.whole ?? true} />
        )}
        {data.startedAt !== null && data.startedAt > data.since && (
          <p className="mt-2 text-xs text-slate-600">Se empezó a contar el {dateTime(data.startedAt)}</p>
        )}
      </Panel>

      <DayUsage data={data} />

      <Panel title="De dónde vienen">
        {topOf(data, 'pais').length === 0 ? (
          <Empty>Sin visitas en este periodo.</Empty>
        ) : (
          <>
            <WorldMap
              countries={Object.fromEntries(topOf(data, 'pais').map(c => [c.name, c.n]))}
              places={cities.filter(c => c.city && (c.lat || c.lon))}
              countryName={countryName}
              format={n => times(n, 'visita', 'visitas')}
            />
            <div className="mt-6 grid gap-x-8 gap-y-6 lg:grid-cols-2">
              <Ranking title="Países" list={topOf(data, 'pais')} total={data.totals.visits} name={countryName} bare />
              <Ranking
                title="Ciudades"
                list={cities.filter(c => c.city).map(c => ({ name: c.name, n: c.n, ms: 0, max: 0 }))}
                total={data.totals.visits}
                bare
              />
            </div>
          </>
        )}
      </Panel>

      <Panel title="Cuánto tarda en cargar">
        {speeds.length === 0 ? (
          <Empty>Sin cargas en este periodo.</Empty>
        ) : (
          <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
            <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-4 text-sm">
              {(
                [
                  ['Primera respuesta', loadLine('Respuesta del servidor'), time],
                  ['Contenido a la vista', loadLine('Contenido a la vista'), time],
                  ['Página completa', loadLine('Página completa'), time],
                  ['Descarga por visita', loadLine('KB descargados'), (n: number) => `${whole(n)} KB`],
                ] as const
              ).map(([label, value, format]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-600">{label}</dt>
                  <dd className="font-bold text-ink">{value === null ? 'Sin datos' : format(value)}</dd>
                </div>
              ))}
            </dl>
            <BarList rows={speeds.map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'carga', 'cargas') }))} />
          </div>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Ranking title="Equipos" list={topOf(data, 'equipo')} total={data.totals.visits} />
        <Ranking title="Navegadores" list={topOf(data, 'navegador')} total={data.totals.visits} />
        <Ranking title="Sistemas" list={topOf(data, 'sistema')} total={data.totals.visits} />
        <Ranking title="Desde dónde llegan" list={topOf(data, 'origen')} total={data.totals.visits} />
        <Ranking title="Compañías de internet" list={topOf(data, 'red')} total={data.totals.visits} />
        <Ranking title="Tamaños de pantalla" list={topOf(data, 'pantalla')} total={data.totals.visits} />
      </div>
    </>
  );
}

// Lo que da el plan gratuito de Cloudflare cada día.
const FREE_REQUESTS = 100_000;
const FREE_ROWS = 100_000;

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = Math.min(1, used / limit);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-slate-800">{label}</span>
        <span className="tabular-nums text-slate-700">
          {whole(used)} de {whole(limit)} ({share > 0 && share < 0.01 ? 'menos de 1' : whole(share * 100)} %)
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full origin-left transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${share >= 0.8 ? 'bg-red-700' : 'bg-brand-700'}`}
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
    </div>
  );
}

// Cuánto del plan gratuito se ha usado hoy y cuántas visitas más caben.
function DayUsage({ data }: { data: MetricsAnswer }) {
  const { requests, panel, cut, reports, written, visits } = data.today;
  const byVisits = Math.max(0, requests - panel - cut);
  const each = visits > 0 ? byVisits / visits : 0;
  return (
    <Panel title="Lo que se ha gastado hoy" description="El plan gratuito se renueva todos los días a las 8:00 p. m.">
      <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
        <Meter label="Pedidos al servidor" used={requests} limit={FREE_REQUESTS} />
        <Meter label="Escrituras de las métricas" used={written} limit={FREE_ROWS} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        {(
          [
            [times(visits, 'visita', 'visitas'), byVisits - reports],
            ['Contar las visitas', reports],
            ['Este panel', panel],
            ['Frenados', cut],
          ] as const
        ).map(([label, n]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="font-bold text-ink">{times(Math.max(0, n), 'pedido', 'pedidos')}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-slate-700">
        {visits === 0 ? 'Hoy todavía no hay visitas.' : `Cada visita gasta unos ${decimal.format(each)} pedidos.`}
        {visits >= 20 && ` A ese ritmo caben unas ${whole(Math.max(0, (FREE_REQUESTS - requests) / each))} visitas más.`}
      </p>
    </Panel>
  );
}

const SHORT = 6;

function More({ open, hidden, onToggle }: { open: boolean; hidden: number; onToggle: () => void }) {
  if (hidden <= 0) return null;
  return (
    <Button small tone="ghost" className="mt-2" aria-expanded={open} onClick={onToggle}>
      {open ? 'Ver menos' : `Ver ${whole(hidden)} más`}
      <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </Button>
  );
}

function Ranking({
  title,
  list,
  total,
  name = n => n,
  bare,
}: {
  title: string;
  list: Count[];
  total: number;
  name?: (n: string) => string;
  bare?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rows = (open ? list : list.slice(0, SHORT)).map(c => ({
    key: c.name,
    label: name(c.name),
    value: c.n,
    text: `${whole(c.n)}${total > 0 ? ` (${whole((c.n / total) * 100)} %)` : ''}`,
  }));
  const body =
    list.length === 0 ? (
      <Empty>Sin datos en este periodo.</Empty>
    ) : (
      <>
        <BarList rows={rows} />
        <More open={open} hidden={list.length - SHORT} onToggle={() => setOpen(v => !v)} />
      </>
    );
  if (!bare) return <Panel title={title}>{body}</Panel>;
  return (
    <div>
      <h3 className="mb-2.5 text-sm font-bold text-slate-800">{title}</h3>
      {body}
    </div>
  );
}

// Tabla con encabezado fijo a la izquierda y números a la derecha. En el teléfono se desliza de lado.
function DataTable({ head, children }: { head: { label: string; right?: boolean }[]; children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-600">
            {head.map((c, i) => (
              <th key={i} scope="col" className={`whitespace-nowrap py-2 pr-4 font-bold last:pr-0 ${c.right ? 'text-right' : 'text-left'}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

const cell = 'py-2.5 pr-4 align-top last:pr-0';
const cellRight = `${cell} whitespace-nowrap text-right`;

// Secciones y botones

function Usage({ data }: { data: MetricsAnswer }) {
  const sections = topOf(data, 'seccion');
  const spent = new Map(topOf(data, 'tiempo').map(c => [c.name, c.ms]));
  const buttons = topOf(data, 'boton');
  const [place, setPlace] = useState('');
  const [open, setOpen] = useState(false);
  const places = [...new Set(buttons.map(b => b.name.split('|')[0]))].filter(Boolean);
  const shown = buttons.filter(b => !place || b.name.startsWith(`${place}|`));
  const limit = 12;
  const errors = topOf(data, 'error');
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <Panel title="Secciones visitadas">
          {sections.length === 0 ? (
            <Empty>Nadie ha abierto una sección en este periodo.</Empty>
          ) : (
            <DataTable head={[{ label: 'Sección' }, { label: 'Veces', right: true }, { label: 'Tiempo por visita', right: true }]}>
              {sections.map(c => (
                <tr key={c.name}>
                  <th scope="row" className={`${cell} text-left font-normal text-slate-800`}>
                    {c.name}
                  </th>
                  <td className={`${cellRight} font-bold text-ink`}>{whole(c.n)}</td>
                  <td className={`${cellRight} text-slate-700`}>{spent.has(c.name) ? time(spent.get(c.name)! / c.n) : 'Aún en ella'}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Panel>
        <Panel title="Lo que usaron">
          {topOf(data, 'uso').length === 0 ? (
            <Empty>Nadie ha probado la tabla de notas ni descargado un PDF en este periodo.</Empty>
          ) : (
            <BarList rows={topOf(data, 'uso').map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'vez', 'veces') }))} />
          )}
        </Panel>
      </div>

      <Panel
        title="Botones y enlaces"
        actions={
          places.length > 1 && (
            <Dropdown
              label="Sección"
              value={place}
              onChange={setPlace}
              options={[{ value: '', label: 'Todas las secciones' }, ...places.map(p => ({ value: p, label: p }))]}
              className="w-60"
            />
          )
        }
      >
        {shown.length === 0 ? (
          <Empty>Sin clics en este periodo.</Empty>
        ) : (
          <>
            <DataTable
              head={[
                { label: 'Botón' },
                { label: 'Sección' },
                { label: 'Clics', right: true },
                { label: 'Respondió en', right: true },
                { label: 'El más lento', right: true },
              ]}
            >
              {(open ? shown : shown.slice(0, limit)).map(c => {
                const [section, ...rest] = c.name.split('|');
                return (
                  <tr key={c.name}>
                    <th scope="row" className={`${cell} min-w-40 text-left font-normal text-slate-800`}>
                      {rest.join('|') || c.name}
                    </th>
                    <td className={`${cell} text-slate-600`}>{section}</td>
                    <td className={`${cellRight} font-bold text-ink`}>{whole(c.n)}</td>
                    <td className={`${cellRight} text-slate-700`}>{time(c.ms / c.n)}</td>
                    <td className={`${cellRight} text-slate-700`}>{time(c.max)}</td>
                  </tr>
                );
              })}
            </DataTable>
            <More open={open} hidden={shown.length - limit} onToggle={() => setOpen(v => !v)} />
          </>
        )}
      </Panel>

      {errors.length > 0 && (
        <Panel title="Errores en la página">
          <BarList rows={errors.map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'vez', 'veces') }))} />
        </Panel>
      )}
    </>
  );
}

// Bloquear una IP

const BLOCK_FOR = [
  { value: '1', label: '1 día' },
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
  { value: '0', label: 'Para siempre' },
];

type OnBlocked = (blocked: BlockedIp[]) => void;

function BlockForm({ ip: given, onDone, onBlocked }: { ip?: string; onDone?: () => void; onBlocked: OnBlocked }) {
  const { notify } = useDraft();
  const [ip, setIp] = useState(given ?? '');
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { blocked } = await api<{ blocked: BlockedIp[] }>('metrics/block', {
        method: 'POST',
        body: { ip, days: Number(days), reason },
      });
      onBlocked(blocked);
      notify(`${ip} quedó bloqueada.`);
      if (!given) setIp('');
      setReason('');
      onDone?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo bloquear.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={e => void submit(e)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_minmax(0,1fr)_auto] sm:items-end">
        {given ? (
          <p className="min-w-0 self-center break-all text-sm font-bold text-ink">{given}</p>
        ) : (
          <Field label="IP">
            {id => (
              <input
                id={id}
                value={ip}
                onChange={e => setIp(e.target.value.trim())}
                maxLength={45}
                autoComplete="off"
                spellCheck={false}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
        )}
        <Select label="Por cuánto tiempo" value={days} onChange={setDays} options={BLOCK_FOR} />
        <Text label="Motivo (opcional)" value={reason} onChange={setReason} maxLength={120} />
        <div className="flex gap-2">
          <Button type="submit" tone="danger" busy={busy} disabled={!ip} Icon={Ban}>
            Bloquear
          </Button>
          {onDone && (
            <Button tone="ghost" onClick={onDone}>
              Cancelar
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-600">
        En los datos móviles y en la universidad varias personas salen por la misma IP: al bloquearla se bloquean todas.
      </p>
    </form>
  );
}

function IpTable({ data, list, unit, onBlocked }: { data: MetricsAnswer; list: Count[]; unit: string; onBlocked: OnBlocked }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const blocked = new Set(data.blocked.map(b => b.ip));
  const limit = 10;
  return (
    <>
      <DataTable
        head={[
          { label: 'IP' },
          { label: 'Lugar' },
          { label: 'Equipo' },
          { label: unit, right: true },
          { label: 'Última vez', right: true },
          { label: '' },
        ]}
      >
        {(open ? list : list.slice(0, limit)).map(c => {
          const info = data.ips[c.name];
          if (asking === c.name)
            return (
              <tr key={c.name}>
                <td colSpan={6} className="bg-slate-50 px-3 py-3">
                  {/* En pantallas angostas la tabla se desliza; el formulario se queda a la vista. */}
                  <div className="max-lg:sticky max-lg:left-3 max-lg:w-[calc(100vw-5.5rem)] sm:max-lg:w-[calc(100vw-7rem)]">
                    <BlockForm ip={c.name} onDone={() => setAsking(null)} onBlocked={onBlocked} />
                  </div>
                </td>
              </tr>
            );
          return (
            <tr key={c.name}>
              <th scope="row" className={`${cell} text-left font-bold text-ink`}>
                <span className="whitespace-nowrap">{c.name}</span>
                {c.name === data.you && <span className="ml-2 font-normal text-slate-600">(tú)</span>}
              </th>
              <td className={`${cell} min-w-36 text-slate-700`}>
                {info ? placeName(info.country, info.city) : ''}
                {info?.isp && <span className="block text-xs text-slate-600">{info.isp}</span>}
              </td>
              <td className={`${cell} min-w-36 text-slate-700`}>{info?.device}</td>
              <td className={`${cellRight} font-bold text-ink`}>{whole(c.n)}</td>
              <td className={`${cellRight} text-slate-700`}>{info ? relative(info.lastAt) : ''}</td>
              <td className={cellRight}>
                {blocked.has(c.name) ? (
                  <Badge tone="red">Bloqueada</Badge>
                ) : (
                  c.name !== data.you &&
                  c.name !== 'Otros' && (
                    <Button small Icon={Ban} onClick={() => setAsking(c.name)} aria-label={`Bloquear ${c.name}`}>
                      Bloquear
                    </Button>
                  )
                )}
              </td>
            </tr>
          );
        })}
      </DataTable>
      <More open={open} hidden={list.length - limit} onToggle={() => setOpen(v => !v)} />
    </>
  );
}

// Visitantes

function Visitors({
  data,
  range,
  onBlocked,
  onError,
}: {
  data: MetricsAnswer;
  range: RangeId;
  onBlocked: OnBlocked;
  onError: (err: unknown) => void;
}) {
  const list = topOf(data, 'ip');
  return (
    <>
      <Panel
        title="Quién hizo más pedidos"
        description={list.length > 0 && `${times(data.counts.ip!.distinct, 'IP distinta', 'IP distintas')} en este periodo.`}
      >
        {list.length === 0 ? (
          <Empty>Sin pedidos en este periodo.</Empty>
        ) : (
          <IpTable data={data} list={list} unit="Pedidos" onBlocked={onBlocked} />
        )}
      </Panel>
      <Visits key={range} range={range} you={data.you} tick={data.now} onError={onError} />
    </>
  );
}

function Visits({ range, you, tick, onError }: { range: RangeId; you: string; tick: number; onError: (err: unknown) => void }) {
  const [visits, setVisits] = useState<VisitRow[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const older = useRef(false); // con páginas viejas abiertas no se refresca solo: la lista saltaría

  useEffect(() => {
    if (older.current) return;
    let cancelled = false;
    api<{ visits: VisitRow[]; next: number | null }>(`metrics/visits?rango=${range}`)
      .then(r => {
        if (cancelled || older.current) return;
        setVisits(r.visits);
        setNext(r.next);
      })
      .catch(err => {
        if (!cancelled) {
          setVisits(v => v ?? []);
          onError(err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [range, tick, onError]);

  const loadMore = async () => {
    setBusy(true);
    older.current = true;
    try {
      const r = await api<{ visits: VisitRow[]; next: number | null }>(`metrics/visits?rango=${range}&antes=${next}`);
      setVisits(v => [...(v ?? []), ...r.visits]);
      setNext(r.next);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Visitas">
      {!visits ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
      ) : visits.length === 0 ? (
        <Empty>Sin visitas en este periodo.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {visits.map(v => {
              const open = openId === v.id;
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : v.id)}
                    className="flex w-full items-start gap-3 py-3 text-left"
                  >
                    <span className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_auto]">
                      <span className="min-w-0">
                        <span className="block font-bold text-ink">{placeName(v.country, v.city)}</span>
                        <span className="block break-all text-xs text-slate-600">
                          {v.ip}
                          {v.ip === you && ' (tú)'}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <span className="block text-slate-800">{v.device}</span>
                        <span className="block text-xs text-slate-600">{v.isp}</span>
                      </span>
                      <span className="text-slate-700 sm:text-right">
                        <span className="block">{relative(v.at)}</span>
                        <span className="block text-xs text-slate-600">
                          {times(v.views, 'sección', 'secciones')}, {times(v.clicks, 'clic', 'clics')}
                        </span>
                      </span>
                    </span>
                    <ChevronDown
                      className={`mt-0.5 h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {open && <VisitSteps visit={v} onError={onError} />}
                </li>
              );
            })}
          </ul>
          {next !== null && (
            <Button tone="ghost" busy={busy} className="mt-2 w-full" onClick={() => void loadMore()}>
              Ver visitas anteriores
            </Button>
          )}
        </>
      )}
    </Panel>
  );
}

const STEP_TEXT: Record<VisitEvent[1], (name: string, ms: number) => string> = {
  s: name => `Abrió ${name}`,
  d: (name, ms) => `Estuvo ${time(ms)} en ${name}`,
  b: (name, ms) => `Tocó "${name}"${ms ? `, respondió en ${time(ms)}` : ''}`,
  u: name => `Usó: ${name}`,
  x: name => `Error: ${name}`,
};

function VisitSteps({ visit, onError }: { visit: VisitRow; onError: (err: unknown) => void }) {
  const [events, setEvents] = useState<VisitEvent[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<VisitDetail>(`metrics/visits/${visit.id}`)
      .then(r => !cancelled && setEvents(r.events))
      .catch(err => {
        if (!cancelled) {
          setEvents(e => e ?? []);
          onError(err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visit.id, visit.lastAt, onError]);
  return (
    <div className="mb-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
      <p className="text-slate-700">
        {dateTime(visit.at)} Duró {time(Math.max(0, visit.lastAt - visit.at))}.
        {visit.loadMs > 0 && ` La página cargó en ${time(visit.loadMs)}.`}
        {visit.from && ` Llegó desde ${visit.from}.`}
        {visit.screen && ` Pantalla de ${visit.screen.replace('x', ' × ')}.`}
      </p>
      {!events ? (
        <div className="mt-3 h-16 animate-pulse rounded-lg bg-slate-200" />
      ) : events.length === 0 ? (
        <p className="mt-2 text-slate-600">No tocó nada.</p>
      ) : (
        <ol className="mt-3 max-h-80 space-y-1.5 overflow-y-auto">
          {events.map(([at, kind, name, ms], i) => (
            <li key={i} className="flex gap-3">
              <span className="w-14 shrink-0 text-right tabular-nums text-slate-600">
                {Math.floor(at / 60)}:{String(at % 60).padStart(2, '0')}
              </span>
              <span
                className={`min-w-0 break-words ${kind === 'x' ? 'text-red-800' : kind === 's' ? 'font-bold text-ink' : 'text-slate-800'}`}
              >
                {STEP_TEXT[kind](name, ms)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Seguridad

const STATUS_TEXT: Record<string, string> = {
  '200': 'Bien',
  '303': 'Entrada al panel',
  '304': 'Sin cambios',
  '400': 'Datos no válidos',
  '401': 'Sesión vencida',
  '403': 'No permitido',
  '404': 'No existe',
  '405': 'Método no permitido',
  '409': 'Cambió antes de guardar',
  '413': 'Demasiado grande',
  '429': 'Demasiados pedidos',
  '500': 'Falla del servidor',
};

function Attacks({ data }: { data: MetricsAnswer }) {
  const [open, setOpen] = useState(false);
  const limit = 8;
  return (
    <Panel title="Últimos intentos">
      <DataTable
        head={[{ label: 'Cuándo' }, { label: 'Qué intentó' }, { label: 'Qué pasó' }, { label: 'Dirección que pidió' }, { label: 'IP' }]}
      >
        {(open ? data.attacks : data.attacks.slice(0, limit)).map(a => {
          const info = data.ips[a.ip];
          return (
            <tr key={`${a.at}-${a.ip}-${a.kind}`}>
              <td className={`${cell} whitespace-nowrap text-slate-700`}>{relative(a.at)}</td>
              <th scope="row" className={`${cell} min-w-44 text-left font-bold text-ink`}>
                {a.kind}
              </th>
              <td className={`${cell} min-w-44 text-slate-700`}>{outcome(a.kind)}</td>
              <td className={`${cell} min-w-36 break-all text-slate-700`}>{a.target}</td>
              <td className={`${cell} text-slate-700`}>
                <span className="whitespace-nowrap">{a.ip}</span>
                {info && <span className="block text-xs text-slate-600">{placeName(info.country, info.city)}</span>}
              </td>
            </tr>
          );
        })}
      </DataTable>
      <More open={open} hidden={data.attacks.length - limit} onToggle={() => setOpen(v => !v)} />
    </Panel>
  );
}

// Qué pasó con cada intento.
function outcome(kind: string) {
  if (kind.endsWith('en un formulario')) return 'Sin efecto: el servidor lo trata como texto';
  if (kind === 'Entrar al panel sin la llave') return 'El panel no abre sin la llave';
  if (kind === 'Insistir en entrar al panel') return 'En espera de 15 minutos';
  if (kind === 'Saturar el sitio') return 'Frenado unos segundos';
  if (/^(Adivinar|Contraseña|Captcha|Entrada)/.test(kind)) return 'Rechazado. A los 5 fallos espera 15 minutos';
  return 'Cortado al llegar';
}

function Mitigation({
  data,
  onPaused,
  onError,
}: {
  data: MetricsAnswer;
  onPaused: (paused: Pause[]) => void;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const [busy, setBusy] = useState<number | null>(null);
  const { step } = RANGES.find(r => r.id === data.range)!;
  const { requests, cut } = data.totals;
  const share = (part: number, all: number) => (all > 0 ? `${decimal.format((part / all) * 100)} %` : '0 %');
  const end = async (p: Pause) => {
    setBusy(p.id);
    try {
      const { paused } = await api<{ paused: Pause[] }>('metrics/unpause', { method: 'POST', body: { id: p.id } });
      onPaused(paused);
      notify('Ese equipo ya puede entrar.');
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Panel
      title="Mitigación"
      description="Con 5 ataques en 10 minutos, ese equipo queda fuera 1 hora, y 24 horas si repite. Los demás que usan la misma IP siguen entrando."
    >
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {(
          [
            ['Pedidos atendidos', whole(Math.max(0, requests - cut))],
            ['Pedidos frenados', whole(cut)],
            ['Parte frenada', share(cut, requests)],
            ['Equipos en pausa ahora', whole(data.paused.length)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-xl font-bold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {cut > 0 && (
        <>
          <h3 className="mb-2 mt-6 text-sm font-bold text-slate-800">Pedidos frenados</h3>
          <TimeChart
            title="Pedidos frenados"
            points={data.series.map(r => ({ at: r.at, value: r.cut, note: r.cut ? `${share(r.cut, r.requests)} de los pedidos` : '' }))}
            step={step}
            format={whole}
          />
          <h3 className="mb-2.5 mt-6 text-sm font-bold text-slate-800">Qué los frenó</h3>
          <BarList
            rows={topOf(data, 'corte').map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'pedido', 'pedidos') }))}
          />
        </>
      )}
      {data.paused.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-bold text-slate-800">Equipos en pausa</h3>
          <ul className="divide-y divide-slate-100">
            {data.paused.map(p => {
              const [country, city] = p.place.split('|');
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block font-bold text-ink">
                      {p.device}, <span className="break-all">{p.ip}</span>
                    </span>
                    <span className="block text-xs text-slate-600">
                      {placeName(country, city)}. {p.reason}. Hasta el {dateTime(p.until)}
                      {p.times > 1 && ` Van ${p.times} pausas.`}
                    </span>
                  </span>
                  <Button small busy={busy === p.id} onClick={() => void end(p)}>
                    Quitar pausa
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}

function Security({
  data,
  onBlocked,
  onPaused,
  onError,
}: {
  data: MetricsAnswer;
  onBlocked: OnBlocked;
  onPaused: (paused: Pause[]) => void;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const { step } = RANGES.find(r => r.id === data.range)!;
  const [busy, setBusy] = useState<string | null>(null);
  const cutIps = topOf(data, 'cortada');
  const lost = topOf(data, 'perdida');
  const attackers = topOf(data, 'atacante');
  const unblock = async (ip: string) => {
    setBusy(ip);
    try {
      const { blocked } = await api<{ blocked: BlockedIp[] }>('metrics/unblock', { method: 'POST', body: { ip } });
      onBlocked(blocked);
      notify(`${ip} ya puede entrar.`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Admins tick={data.now} place={placeName} onError={onError} />

      <Panel
        title="Intentos de ataque"
        description={data.totals.attacks > 0 && 'Una o dos claves incorrectas pueden ser de un administrador que se equivocó.'}
      >
        {data.totals.attacks === 0 ? (
          <Empty>Nadie ha intentado atacar el sitio en este periodo.</Empty>
        ) : (
          <>
            <TimeChart
              title="Intentos de ataque"
              points={data.series.map(r => ({ at: r.at, value: r.attacks }))}
              step={step}
              format={whole}
            />
            <div className="mt-5">
              <BarList
                rows={topOf(data, 'ataque').map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'intento', 'intentos') }))}
              />
            </div>
          </>
        )}
      </Panel>

      <Mitigation data={data} onPaused={onPaused} onError={onError} />

      {attackers.length > 0 && (
        <Panel title="De dónde atacan">
          <IpTable data={data} list={attackers} unit="Intentos" onBlocked={onBlocked} />
        </Panel>
      )}

      {data.attacks.length > 0 && <Attacks data={data} />}

      <Panel title="IP bloqueadas">
        {data.blocked.length > 0 && (
          <ul className="mb-5 divide-y divide-slate-100">
            {data.blocked.map(b => (
              <li key={b.ip} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block break-all font-bold text-ink">{b.ip}</span>
                  <span className="block text-xs text-slate-600">
                    {b.until ? `Hasta el ${dateTime(b.until)}` : 'Para siempre.'} La bloqueó {b.by}.{b.reason && ` ${b.reason}`}
                  </span>
                </span>
                <Button small busy={busy === b.ip} onClick={() => void unblock(b.ip)}>
                  Desbloquear
                </Button>
              </li>
            ))}
          </ul>
        )}
        <BlockForm onBlocked={onBlocked} />
      </Panel>

      {cutIps.length > 0 && (
        <Panel title="IP con pedidos frenados">
          <IpTable data={data} list={cutIps} unit="Frenados" onBlocked={onBlocked} />
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Panel title="Qué se le pide al servidor">
          {topOf(data, 'ruta').length === 0 ? (
            <Empty>Sin pedidos en este periodo.</Empty>
          ) : (
            <DataTable head={[{ label: 'Pedido' }, { label: 'Veces', right: true }, { label: 'Tardó', right: true }]}>
              {topOf(data, 'ruta').map(c => (
                <tr key={c.name}>
                  <th scope="row" className={`${cell} text-left font-normal text-slate-800`}>
                    {c.name}
                  </th>
                  <td className={`${cellRight} font-bold text-ink`}>{whole(c.n)}</td>
                  <td className={`${cellRight} text-slate-700`}>{time(c.ms / c.n)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Panel>
        <Ranking
          title="Cómo respondió"
          list={topOf(data, 'estado')}
          total={data.totals.requests}
          name={code => (STATUS_TEXT[code] ? `${code}: ${STATUS_TEXT[code]}` : code)}
        />
      </div>

      {lost.length > 0 && (
        <Panel title="Direcciones que no existen" description="Suelen ser robots buscando fallas de otros sistemas.">
          <BarList rows={lost.map(c => ({ key: c.name, label: c.name, value: c.n, text: times(c.n, 'vez', 'veces') }))} />
        </Panel>
      )}
      <p className="text-xs text-slate-600">Todo se guarda {METRICS_DAYS} días y después se borra solo.</p>
    </>
  );
}
