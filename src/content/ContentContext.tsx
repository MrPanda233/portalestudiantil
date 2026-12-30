// Contenido del sitio para toda la web. Arranca con la última copia guardada en el teléfono (o la inicial)
// y se actualiza con la versión del servidor, que es la que edita el administrador.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_CONTENT } from '../../shared/default-content';
import {
  colorFor,
  findPerson,
  findSubject,
  subjectAdvisor,
  isoWeek,
  activeSubjects,
  lapsoList,
  withAutoLapso,
  withResults,
  lapsoOf,
  shareDates,
  type LapsoRange,
  type Career,
  type Person,
  type SharedEvaluation,
  type SiteContent,
} from '../../shared/content';
import { COLOR_CLASSES, DEFAULT_COLOR } from '../lib/colors';
import { addDays } from '../lib/dates';
import { CONTENT_CHANNEL, onContentVersion } from '../lib/live';
import { fetchIn, onBlocked } from '../lib/net';

export const STORAGE_KEY = 'contenido-v1';

export const NO_ADVISOR = 'Asesor aún no publicado';

export interface EvalView extends SharedEvaluation {
  dateStr: string;
  due: string; // último día para entregar
  subject: string;
  advisor: string;
  advisorId?: string;
  email: string;
  week: string;
  byLink: boolean;
  lapso: string; // lapso al que pertenece, según su fecha
}

export interface ContentApi {
  content: SiteContent;
  careers: Career[];
  career: (id: string) => Career | undefined;
  advisor: (id: string | undefined) => Person | undefined; // del Centro Local o de nivel central
  who: (id: string | undefined) => { person: Person; central: boolean } | undefined;
  central: (id: string | undefined) => Person | undefined;
  evaluations: EvalView[]; // solo las del lapso en curso
  allEvaluations: EvalView[]; // las de todos los lapsos
  lapsos: LapsoRange[]; // del más nuevo al más viejo
  missing: { career: string; code: string; name: string }[];
  color: (code: string, advisorId?: string) => { tag: string };
}

export function buildApi(saved: SiteContent): ContentApi {
  const content = withResults(withAutoLapso(saved));
  const tspDays = Math.ceil(content.lapso.tspHours / 24);
  // Las entregas ocultas no salen en el sitio, pero cuentan como fechas cargadas.
  // Con las fechas compartidas entre carreras que tienen la misma asignatura.
  const shared = shareDates(content);
  const allEvaluations = shared
    .filter(e => !e.hidden)
    .map((e): EvalView => {
      const subject = findSubject(content, e.code, e.careers);
      const who = subjectAdvisor(content, subject?.advisor);
      const advisor = who?.person;
      return {
        ...e,
        dateStr: e.date,
        due: e.kind === 'TSP' ? addDays(e.date, tspDays) : e.date,
        subject: subject?.name ?? e.code,
        advisor: advisor ? `${advisor.name}${who.central ? ' (nivel central)' : ''}` : NO_ADVISOR,
        advisorId: subject?.advisor,
        email: advisor?.email ?? '',
        week: `Sem. ${isoWeek(e.date)}`,
        byLink: Boolean(subject?.byLink),
        lapso: lapsoOf(content, e.date),
      };
    });
  const evaluations = allEvaluations.filter(e => e.lapso === content.lapso.id);
  const currentAll = shared.filter(e => lapsoOf(content, e.date) === content.lapso.id);

  // Asignaturas del semestre en curso que todavía no tienen ninguna fecha cargada.
  const missing = content.careers.flatMap(c =>
    activeSubjects(c)
      .filter(s => !currentAll.some(e => e.code === s.code && e.careers.includes(c.id)))
      .map(s => ({ career: c.id, code: s.code, name: s.name })),
  );

  return {
    content,
    careers: content.careers,
    career: id => content.careers.find(c => c.id === id),
    advisor: id => subjectAdvisor(content, id)?.person,
    who: id => subjectAdvisor(content, id),
    central: id => findPerson(content.central, id),
    evaluations,
    allEvaluations,
    lapsos: lapsoList(content),
    missing,
    color: (code, advisorId) => {
      const name = colorFor(content, code, advisorId);
      return name ? COLOR_CLASSES[name] : DEFAULT_COLOR;
    },
  };
}

const ContentContext = createContext<ContentApi>(buildApi(DEFAULT_CONTENT));

export const useContent = () => useContext(ContentContext);

function savedCopy(): SiteContent {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as SiteContent;
      if (saved && Array.isArray(saved.careers) && saved.careers.length > 0 && saved.version >= DEFAULT_CONTENT.version) return saved;
    }
  } catch {
    // Copia dañada o almacenamiento bloqueado: se usa la inicial.
  }
  return DEFAULT_CONTENT;
}

// `override` lo usa el panel para la vista previa: muestra el borrador sin tocar el servidor.
export function ContentProvider({ children, override }: { children: ReactNode; override?: SiteContent }) {
  const [content, setContent] = useState<SiteContent>(() => override ?? savedCopy());
  // Versión que se está mostrando, para saber si un aviso trae algo nuevo.
  const shown = useRef(content.version);
  shown.current = content.version;

  useEffect(() => {
    if (override) return;
    let cancelled = false;
    // Con ?v=N el servidor sabe que ya hay una versión más nueva que la que tiene en memoria.
    const load = (version?: number) =>
      fetchIn(version ? `/api/content?v=${version}` : '/api/content', { headers: { accept: 'application/json' } })
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null)
        // Sin respuesta de la API (caída o cupo diario agotado): se usa la copia fija que se guarda al publicar.
        .then(data => data ?? fetchIn('/respaldo.json').then(r => (r.ok ? r.json() : null)))
        .then((data: { content?: SiteContent } | null) => {
          const next = data?.content;
          if (cancelled || !next) return;
          // La copia fija puede ser más vieja que la guardada en este navegador: nunca se retrocede de versión.
          let older = false;
          setContent(prev => {
            older = next.version < prev.version;
            return older || (prev.version === next.version && prev.updatedAt === next.updatedAt) ? prev : next;
          });
          if (older) return;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Sin espacio: no pasa nada, la próxima visita lo vuelve a pedir.
          }
        })
        .catch(() => {});
    load();
    // Si la pestaña estuvo en segundo plano, al volver se revisa si hubo cambios.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000) load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Cambios del panel sin recargar: la revisión de novedades trae la versión del contenido,
    // y el panel abierto en este navegador avisa al guardar.
    const offVersion = onContentVersion(version => {
      if (version > shown.current) void load(version);
    });
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CONTENT_CHANNEL);
      channel.onmessage = () => load();
    } catch {
      // Navegadores viejos: queda la revisión de novedades.
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      offVersion();
      channel?.close();
    };
  }, [override]);

  const [blocked, setBlocked] = useState(false);
  useEffect(() => (override ? undefined : onBlocked(() => setBlocked(true))), [override]);

  const value = useMemo(() => buildApi(override ?? content), [override, content]);
  if (blocked)
    return (
      <div role="alert" className="flex min-h-screen items-center justify-center bg-canvas px-4 text-center">
        <div>
          <p className="text-lg font-bold text-ink">Acceso bloqueado</p>
          <p className="mt-1 text-sm text-slate-600">Desde esta conexión no se puede usar el portal.</p>
        </div>
      </div>
    );
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}
