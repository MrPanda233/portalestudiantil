// Contenido editable del sitio. Lo comparten la web, el panel de administración y el servidor.
// El servidor valida cada cambio con `validateContent` antes de guardarlo.

export type EvalKind = 'TP' | 'TSP' | 'OBJ';
export const EVAL_KINDS: readonly EvalKind[] = ['TP', 'TSP', 'OBJ'];
export const EVAL_KIND_LABEL: Record<EvalKind, string> = {
  TP: 'Trabajo práctico (TP)',
  TSP: 'Trabajo sustitutivo de prueba (TSP)',
  OBJ: 'Objetivo (entrega por objetivo)',
};

// Colores de etiqueta disponibles. Las clases reales están en src/lib/colors.ts.
// En el orden en que salen en el panel: por tono. Los suaves llevan fondo claro; los fuertes, fondo lleno.
export const SOFT_COLORS = [
  'slate',
  'red',
  'rose',
  'pink',
  'fuchsia',
  'purple',
  'violet',
  'indigo',
  'blue',
  'sky',
  'cyan',
  'teal',
  'emerald',
  'green',
  'lime',
  'yellow',
  'amber',
  'orange',
] as const;
export const STRONG_COLORS = [
  'black',
  'wine',
  'crimson',
  'coral',
  'magenta',
  'plum',
  'grape',
  'navy',
  'royal',
  'petrol',
  'turquoise',
  'forest',
  'grass',
  'olive',
  'gold',
  'tangerine',
  'brown',
] as const;
export const COLOR_NAMES = [...SOFT_COLORS, ...STRONG_COLORS] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

export const CAREER_ICONS = [
  'hardhat',
  'wrench',
  'graduation',
  'flask',
  'calculator',
  'laptop',
  'briefcase',
  'book',
  'building',
  'heart',
  'scale',
  'leaf',
  'factory',
  'cog',
  'cpu',
  'network',
  'code',
  'shield',
  'umbrella',
  'bank',
  'chart',
  'coins',
  'receipt',
  'handshake',
  'baby',
  'blocks',
  'puzzle',
  'school',
  'teacher',
  'ruler',
  'sigma',
  'function',
  'pi',
] as const;
export type CareerIcon = (typeof CAREER_ICONS)[number];

// Rama del menú de carreras (Ingeniería, Licenciatura...). Se editan en el panel; estas son las de arranque.
export interface Branch {
  id: string;
  label: string;
  icon: CareerIcon;
}
export const DEFAULT_BRANCHES: Branch[] = [
  { id: 'ing', label: 'Ingeniería', icon: 'cog' },
  { id: 'lic', label: 'Licenciatura', icon: 'graduation' },
  { id: 'tsu', label: 'Técnico Superior (TSU)', icon: 'wrench' },
];
export const BRANCHES_MAX = 12;

export const FEATURED_ICONS = ['laptop', 'book', 'globe', 'file', 'calendar', 'video', 'grades'] as const;
export type FeaturedIcon = (typeof FEATURED_ICONS)[number];

export const STRIP_ICONS = ['megaphone', 'bell', 'calendar', 'file', 'link', 'video'] as const;
export type StripIcon = (typeof STRIP_ICONS)[number];
export const STRIP_SPEEDS = ['slow', 'normal', 'fast'] as const;
export type StripSpeed = (typeof STRIP_SPEEDS)[number];
export const STRIP_MAX = 12;
export const SLIDES_MAX = 8;
export const RESULT_LINKS_MAX = 8;
export const RESULT_FILES_MAX = 200;

export interface Person {
  id: string;
  name: string;
  email?: string; // sin correo = pendiente de confirmar
  link?: string;
  // Carga académica: códigos de las asignaturas que da, existan o no en el sitio.
  // Con esto el panel sugiere el asesor al escribir el código de una asignatura.
  codes?: string[];
  // Color de las etiquetas de sus asignaturas. Una asignatura con color propio en `colors` lo conserva.
  color?: ColorName;
}

export interface Subject {
  code: string;
  name: string;
  uc: number;
  prereq?: string;
  prereqOk?: boolean; // el admin confirmó la prelación aunque parezca rara: no se vuelve a avisar
  // Asesor del Centro Local o, si ese lapso no se publicó, alguien de nivel central. Vacío = sin asesor publicado.
  advisor?: string;
  central?: string; // id de un corrector de nivel central
  plan?: string; // id del PDF en Google Drive
  note?: string;
  byLink?: boolean; // se entrega con enlace compartido en vez de PDF
  inPlan?: boolean; // el trabajo ya viene en el plan de curso: se puede ir haciendo antes de que lo publiquen
  // Cuántos trabajos de cada tipo van a publicar (1, 2 o 3). Con 1 se dice "TP"; con más, "TP1 y TP2".
  pubTp?: number;
  pubTsp?: number;
}

export interface SemesterGroup {
  id: string;
  label: string;
  note?: string;
  subjects: Subject[];
}

export interface Career {
  id: string;
  name: string;
  short: string;
  icon: CareerIcon;
  group?: string; // id de su rama; sin elegir, sale del nombre
  totalUC: number;
  maxUC: number;
  plansFolder?: string;
  activeSemester: string;
  semesters: SemesterGroup[];
}

export interface Evaluation {
  id: number;
  code: string;
  kind: EvalKind;
  evalType: string;
  description: string;
  date: string; // YYYY-MM-DD. En un TSP es el día en que el SDA lo publica.
  careers: string[];
  hidden?: boolean; // oculta en el sitio, sin borrarla
  only?: boolean; // solo para las carreras marcadas; sin esto sale en todas las que ven la asignatura
}

export interface LinkItem {
  title: string;
  url: string;
  host: string;
}

export interface LinkGroup {
  id: string;
  title: string;
  intro?: string;
  kind: 'doc' | 'whatsapp';
  items: LinkItem[];
}

export interface Featured {
  title: string;
  detail: string;
  url: string;
  icon: FeaturedIcon;
}

// Una lista de notas subida desde el panel. `file` es su número en el servidor (worker/files.ts).
export interface ResultFile {
  file: number;
  kind: 'pdf' | 'photo';
  bytes: number;
  title: string;
  code?: string; // asignatura
  date: string; // YYYY-MM-DD
}

// Sección "Consulta de notas": páginas donde se consultan y listas que entregan los profesores.
export interface ResultsSettings {
  hidden?: boolean;
  intro?: string;
  note?: string; // aviso sobre las listas
  links: Featured[];
  files: ResultFile[];
}

export interface Concept {
  id: string;
  short: string;
  name: string;
  what: string;
  example: string;
  steps: { title: string; detail: string }[];
}

export interface Faq {
  q: string;
  a: string; // admite enlaces con la forma [texto](https://...)
}

// Un aviso de la cinta que corre bajo el menú.
export interface StripItem {
  text: string;
  icon: StripIcon;
  url?: string;
  until?: string; // último día que se muestra (YYYY-MM-DD)
}

// Una imagen del carrusel de la portada. `media` es el número de la foto guardada en el servidor (worker/media.ts).
export interface Slide {
  media: number;
  w: number;
  h: number;
  alt: string; // lo que dice la imagen, para quien no la puede ver
  url?: string;
  until?: string;
}

// Un lapso académico con sus fechas. Cada entrega pertenece al lapso en el que cae su fecha.
export interface LapsoRange {
  id: string; // 2026-2
  start: string | null; // YYYY-MM-DD; vacío = desde siempre
  end: string | null; // YYYY-MM-DD; vacío = sin fecha de cierre
}

export interface SiteContent {
  version: number;
  updatedAt: number;
  // El lapso en curso. `end` se copia de su fila en `lapsos`.
  lapso: { id: string; end: string | null; tspHours: number };
  // Todos los lapsos, para consultar cronogramas anteriores. Falta en contenidos guardados antes de existir.
  lapsos?: LapsoRange[];
  site: {
    title: string;
    tagline: string;
    attention: string;
    disclaimer: string;
    sedeName: string;
    sedeEmail: string;
    footer: string;
    showPast: boolean; // lista "Ver entregas pasadas" en el sitio
    showMissing?: boolean; // aviso de las asignaturas sin fechas; falso = no sale
    careersLine?: string; // renglón de carreras bajo la frase; vacío = se arma solo con las carreras
    lapsoLine?: string; // renglón bajo el título; {lapso} se cambia por el lapso en curso. Vacío = "Lapso {lapso}"
  };
  colors: Record<string, ColorName>;
  careers: Career[];
  branches?: Branch[]; // ramas del menú, en orden; sin ellas valen las de arranque
  advisors: Person[];
  central: Person[];
  evaluations: Evaluation[];
  featured: Featured[];
  linkGroups: LinkGroup[];
  concepts: Concept[];
  faq: Faq[];
  mistakes: string[];
  // Portada. Si faltan o están vacíos, no se muestra nada.
  strip?: { items: StripItem[]; speed?: StripSpeed; hidden?: boolean };
  slides?: { items: Slide[]; hidden?: boolean };
  enroll?: EnrollSettings;
  sameDates?: string[][]; // códigos que son la misma asignatura y comparten fechas; sin guardar, DEFAULT_SAME_DATES
  grades?: GradesSettings;
  results?: ResultsSettings; // sin guardar, withResults la arma con el enlace que está en Enlaces
}

// Sección "Nota final". La tabla es fija (shared/grades.ts); aquí van sus textos.
export interface GradesSettings {
  hidden?: boolean;
  intro?: string;
  note?: string;
}

// Sección "¿Qué puedo inscribir?". Todo es opcional: sin nada guardado sale con los textos de arranque.
export interface EnrollSettings {
  hidden?: boolean;
  intro?: string;
  note?: string;
  link?: { label: string; url: string };
  free?: string[]; // códigos que no cuentan para el máximo de U.C.; sin elegir, los de Extensión y Egreso
  closed?: string[]; // códigos que no se ofrecen en el lapso
}

// Ayudas que usan la web y el panel

export const planDownloadUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;
export const planViewUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;

// Acepta el id o un enlace completo de Drive y devuelve solo el id.
export const driveId = (value: string) => {
  const text = value.trim();
  const match = /\/d\/([A-Za-z0-9_-]{10,})/.exec(text) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(text);
  return match ? match[1] : text;
};

const spanishList = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);

// "TP" si es uno solo; "TP1", "TP2"... si son varios.
export const workNames = (kind: 'TP' | 'TSP', count: number | undefined) =>
  !count ? [] : count === 1 ? [kind as string] : Array.from({ length: count }, (_, i) => `${kind}${i + 1}`);

// Lo que ya está en el plan de curso. Si falta por publicar algún TP, en el plan solo está una parte.
export const workInPlan = (s: Pick<Subject, 'inPlan' | 'pubTp' | 'pubTsp'>) =>
  !s.inPlan ? '' : s.pubTp ? 'Una parte del trabajo' : s.pubTsp ? 'El TP' : 'El trabajo';

// Trabajos que van a publicar en una asignatura, por ejemplo "TP, TSP1 y TSP2". Vacío si no se marcó ninguno.
export const worksToPublish = (s: Pick<Subject, 'pubTp' | 'pubTsp'>) => {
  const names = [...workNames('TP', s.pubTp), ...workNames('TSP', s.pubTsp)];
  return { count: names.length, text: spanishList(names) };
};

// Rama de una carrera: la elegida en el panel o la que dice su nombre. Si esa rama ya no existe, la primera.
export const branchList = (content: { branches?: Branch[] }) => (content.branches?.length ? content.branches : DEFAULT_BRANCHES);
const branchFromName = (name: string) => (/^\s*(t\.?s\.?u\b|t[eé]cnico)/i.test(name) ? 'tsu' : /^\s*ing/i.test(name) ? 'ing' : 'lic');
export const branchOf = (c: Pick<Career, 'group' | 'name'>, branches: Branch[]): string =>
  [c.group, branchFromName(c.name)].find(id => branches.some(b => b.id === id)) ?? branches[0].id;

export const groupCareers = (content: { careers: Career[]; branches?: Branch[] }) => {
  const branches = branchList(content);
  return branches
    .map(b => ({ ...b, careers: content.careers.filter(c => branchOf(c, branches) === b.id) }))
    .filter(g => g.careers.length > 0);
};

// Lo de la portada que toca mostrar hoy.
export const currentItems = <T extends { until?: string }>(block: { items: T[]; hidden?: boolean } | undefined, today: string): T[] =>
  !block || block.hidden ? [] : block.items.filter(i => !i.until || i.until >= today);

export const mediaUrl = (id: number) => `/api/media/${id}`;
export const resultFileUrl = (id: number) => `/api/archivos/${id}`;

export const RESULTS_NOTE = 'Las entregan los profesores a sus estudiantes. No son oficiales.';

// Los contenidos guardados antes de existir la sección tienen la consulta de notas en Enlaces: pasa a la sección nueva.
export function withResults(content: SiteContent): SiteContent {
  if (content.results) return content;
  const isResults = (item: LinkItem) => /^consultas? de notas?$/i.test(item.title.trim());
  const found = content.linkGroups.flatMap(g => g.items.filter(isResults));
  if (!found.length) return { ...content, results: { links: [], files: [] } };
  return {
    ...content,
    linkGroups: content.linkGroups.map(g => ({ ...g, items: g.items.filter(item => !isResults(item)) })),
    results: {
      links: found.slice(0, RESULT_LINKS_MAX).map(item => ({ title: item.title, detail: item.host, url: item.url, icon: 'grades' })),
      files: [],
    },
  };
}

// Semana ISO del año, como la usa la UNA ("Sem. 40").
export const isoWeek = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
};

// Lista de lapsos, del más nuevo al más viejo. Los contenidos viejos solo tienen el lapso en curso.
export const lapsoList = (content: Pick<SiteContent, 'lapso' | 'lapsos'>): LapsoRange[] => {
  const list = content.lapsos?.length ? content.lapsos : [{ id: content.lapso.id, start: null, end: content.lapso.end }];
  return [...list].sort((a, b) => b.id.localeCompare(a.id));
};

// Hoy en Venezuela como YYYY-MM-DD.
export const caracasToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

// El lapso en curso sale de las fechas: el último que ya empezó. Si ese ya cerró, sigue siendo el del sitio
// (como finalizado) hasta que llegue el inicio del siguiente lapso registrado.
export const autoLapsoId = (content: Pick<SiteContent, 'lapso' | 'lapsos'>, today = caracasToday()): string => {
  const list = lapsoList(content);
  const byStart = (a: LapsoRange, b: LapsoRange) => (a.start ?? '').localeCompare(b.start ?? '');
  const started = list.filter(l => !l.start || l.start <= today).sort(byStart);
  return (started.at(-1) ?? [...list].sort(byStart)[0])?.id ?? content.lapso.id;
};

// El mismo contenido con el lapso en curso ya calculado por fecha.
export const withAutoLapso = <T extends Pick<SiteContent, 'lapso' | 'lapsos'>>(content: T, today?: string): T => {
  const id = autoLapsoId(content, today);
  if (id === content.lapso.id) return content;
  const range = lapsoList(content).find(l => l.id === id);
  return { ...content, lapso: { ...content.lapso, id, end: range?.end ?? null } };
};

const inRange = (l: LapsoRange, date: string) => (!l.start || date >= l.start) && (!l.end || date <= l.end);

// Lapso al que pertenece una fecha. Si no cae en ninguno, cuenta como del lapso en curso (así nada se pierde).
export const lapsoOf = (content: Pick<SiteContent, 'lapso' | 'lapsos'>, date: string): string => {
  const list = lapsoList(content);
  if (!date) return content.lapso.id;
  const current = list.find(l => l.id === content.lapso.id);
  if (current && inRange(current, date)) return current.id;
  return list.find(l => inRange(l, date))?.id ?? content.lapso.id;
};

export const activeSubjects = (career: Career) => career.semesters.find(s => s.id === career.activeSemester)?.subjects ?? [];

// Busca la asignatura de una evaluación: primero en el semestre en curso de sus carreras.
export function findSubject(content: SiteContent, code: string, careerIds?: string[]): Subject | undefined {
  const careers = careerIds?.length ? content.careers.filter(c => careerIds.includes(c.id)) : content.careers;
  for (const c of careers) {
    const found = activeSubjects(c).find(s => s.code === code);
    if (found) return found;
  }
  for (const c of content.careers) {
    for (const sem of c.semesters) {
      const found = sem.subjects.find(s => s.code === code);
      if (found) return found;
    }
  }
  return undefined;
}

// Matemática I tiene un código distinto según la carrera, pero es el mismo trabajo y la misma fecha.
export const DEFAULT_SAME_DATES: string[][] = [['175', '176', '177']];
export const SAME_DATES_MAX = 60;

export const sameDatesList = (content: Pick<SiteContent, 'sameDates'>) => content.sameDates ?? DEFAULT_SAME_DATES;

// Los códigos que comparten fechas con este, contándolo a él.
export const codesLike = (content: Pick<SiteContent, 'sameDates'>, code: string): string[] =>
  sameDatesList(content).find(g => g.includes(code)) ?? [code];

// Carreras que ven una asignatura, con el código que lleva en cada una. Mira todos los semestres.
export function careersWith(content: Pick<SiteContent, 'careers' | 'sameDates'>, code: string): { career: string; code: string }[] {
  if (!code) return [];
  const codes = [code, ...codesLike(content, code).filter(c => c !== code)];
  return content.careers.flatMap(c => {
    const own = new Set(c.semesters.flatMap(s => s.subjects.map(x => x.code)));
    const found = codes.find(x => own.has(x));
    return found ? [{ career: c.id, code: found }] : [];
  });
}

export type SharedEvaluation = Evaluation & {
  sharedWith: string[]; // carreras que la toman sin estar marcadas
  reach: string[]; // todas las carreras donde sale, con cualquiera de sus códigos
};

// Una asignatura tiene las mismas fechas en todas las carreras que la ven, aunque cambie de código (`sameDates`).
// Una carrera con entregas propias de esa asignatura en el lapso se queda con las suyas, y una entrega "solo para
// algunas carreras" ocupa en ellas el lugar de la general del mismo nombre.
// Si la carrera la ve con otro código, la entrega sale repetida con ese código y el mismo `id`.
export function shareDates(content: SiteContent): SharedEvaluation[] {
  const holders = new Map<string, Map<string, string>>();
  const heldBy = (code: string) => {
    let map = holders.get(code);
    if (!map) holders.set(code, (map = new Map(careersWith(content, code).map(h => [h.career, h.code]))));
    return map;
  };
  const key = (e: Evaluation, career: string) => `${codesLike(content, e.code)[0]}|${lapsoOf(content, e.date)}|${career}`;
  const exact = (e: Evaluation, career: string) => `${key(e, career)}|${e.kind}|${e.evalType.replace(/\s+/g, '').toLowerCase()}`;
  const own = new Set(content.evaluations.filter(e => !e.only).flatMap(e => e.careers.map(id => key(e, id))));
  const taken = new Set(content.evaluations.filter(e => e.only && !e.hidden).flatMap(e => e.careers.map(id => exact(e, id))));
  return content.evaluations.flatMap(e => {
    const held = heldBy(e.code);
    const extra = e.only ? [] : [...held.keys()].filter(id => !e.careers.includes(id) && !own.has(key(e, id)));
    const reach = [...e.careers, ...extra].filter(id => e.only || !taken.has(exact(e, id)));
    const byCode = new Map<string, string[]>([[e.code, []]]);
    for (const id of reach) {
      const code = held.get(id) ?? e.code;
      byCode.set(code, [...(byCode.get(code) ?? []), id]);
    }
    return [...byCode]
      .filter(([, careers]) => careers.length > 0)
      .map(([code, careers]) => ({ ...e, code, careers, reach, sharedWith: careers.filter(id => extra.includes(id)) }));
  });
}

export const findPerson = (list: Person[], id: string | undefined) => (id ? list.find(p => p.id === id) : undefined);

// Quién da una asignatura. Si no hubo asesor del Centro Local se puede poner a alguien de nivel central.
export function subjectAdvisor(content: Pick<SiteContent, 'advisors' | 'central'>, id: string | undefined) {
  const local = findPerson(content.advisors, id);
  if (local) return { person: local, central: false };
  const central = findPerson(content.central, id);
  return central ? { person: central, central: true } : undefined;
}

// Color de la etiqueta de un código: el propio de la asignatura si lo tiene, si no el de su asesor.
// `advisorId` cuando ya se sabe quién la da (una misma asignatura puede tener otro asesor en otra carrera).
export function colorFor(content: SiteContent, code: string, advisorId?: string): ColorName | undefined {
  const own = content.colors[code];
  if (own) return own;
  const id = advisorId ?? findSubject(content, code)?.advisor;
  return findPerson(content.advisors, id)?.color;
}

// Validación (servidor)

export class ContentError extends Error {}

const bad = (path: string, message: string): never => {
  throw new ContentError(`${path}: ${message}`);
};

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/;

function text(value: unknown, path: string, max: number, opts: { optional?: boolean; multiline?: boolean } = {}): string {
  if (value === undefined || value === null || value === '') {
    if (opts.optional) return '';
    return bad(path, 'no puede quedar vacío');
  }
  if (typeof value !== 'string') return bad(path, 'debe ser texto');
  const clean = value.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  if (!clean && !opts.optional) return bad(path, 'no puede quedar vacío');
  if (clean.length > max) return bad(path, `máximo ${max} caracteres`);
  if (CONTROL.test(clean)) return bad(path, 'tiene caracteres no permitidos');
  if (!opts.multiline && clean.includes('\n')) return bad(path, 'debe ir en una sola línea');
  if (/<\s*\/?\s*(script|iframe|style|object|embed|svg)/i.test(clean)) return bad(path, 'no se permite código');
  return clean;
}

const optText = (value: unknown, path: string, max: number, multiline = false) => {
  const t = text(value, path, max, { optional: true, multiline });
  return t || undefined;
};

function url(value: unknown, path: string, optional = false): string | undefined {
  const t = text(value, path, 500, { optional });
  if (!t) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(t);
  } catch {
    return bad(path, 'no es un enlace válido');
  }
  if (parsed.protocol !== 'https:') bad(path, 'el enlace debe empezar por https://');
  if (parsed.username || parsed.password) bad(path, 'el enlace no puede llevar usuario ni clave');
  return parsed.href;
}

const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;

function email(value: unknown, path: string, optional = false): string | undefined {
  const t = text(value, path, 120, { optional });
  if (!t) return undefined;
  if (!EMAIL.test(t)) bad(path, 'no es un correo válido');
  return t.toLowerCase();
}

function int(value: unknown, path: string, min: number, max: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max)
    return bad(path, `debe ser un número entero entre ${min} y ${max}`);
  return n;
}

function pattern(value: unknown, path: string, re: RegExp, hint: string, max = 40): string {
  const t = text(value, path, max);
  if (!re.test(t)) bad(path, hint);
  return t;
}

function list<T>(value: unknown, path: string, max: number, each: (item: unknown, path: string) => T, min = 0): T[] {
  if (!Array.isArray(value)) return bad(path, 'debe ser una lista');
  if (value.length > max) bad(path, `máximo ${max} elementos`);
  if (value.length < min) bad(path, min === 1 ? 'debe tener al menos un elemento' : `debe tener al menos ${min} elementos`);
  return value.map((item, i) => each(item, `${path}[${i + 1}]`));
}

function obj(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return bad(path, 'formato no válido');
  return value as Record<string, unknown>;
}

function date(value: unknown, path: string, optional = false): string | null {
  const t = text(value, path, 10, { optional });
  if (!t) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return bad(path, 'fecha con forma AAAA-MM-DD');
  const d = new Date(`${t}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) bad(path, 'esa fecha no existe');
  return t;
}

function oneOf<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) return bad(path, 'opción no válida');
  return value as T;
}

function unique<T>(items: T[], key: (item: T) => string, path: string, what: string) {
  const seen = new Set<string>();
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) bad(path, `${what} "${k}" está repetido`);
    seen.add(k);
  }
}

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ID_HINT = 'usa solo minúsculas, números y guiones';
const CODE = /^[0-9A-Za-z]{1,8}$/;
const DRIVE = /^[A-Za-z0-9_-]{10,100}$/;

function person(value: unknown, path: string): Person {
  const o = obj(value, path);
  const p: Person = {
    id: pattern(o.id, `${path} identificador`, ID, ID_HINT),
    name: text(o.name, `${path} nombre`, 100),
  };
  const e = email(o.email, `${path} correo`, true);
  if (e) p.email = e;
  const l = url(o.link, `${path} enlace`, true);
  if (l) p.link = l;
  if (o.color !== undefined && o.color !== 'slate') p.color = oneOf(o.color, `${path} color`, COLOR_NAMES);
  if (o.codes !== undefined) {
    const codes = list(o.codes, `${path} carga académica`, 120, (c, at) => pattern(c, at, CODE, 'un código tiene solo números y letras'));
    // Sin repetidos y en orden, para que se lea fácil.
    const clean = [...new Set(codes)].sort(byCode);
    if (clean.length) p.codes = clean;
  }
  return p;
}

// Ordena códigos como números cuando lo son: 11 antes que 108.
export const byCode = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true });

// Asesores que tienen un código en su carga académica.
export const advisorsForCode = (people: Person[], code: string) => (code ? people.filter(p => p.codes?.includes(code)) : []);

// Convierte "175-177, 179 / 542" en ['175', '177', '179', '542'].
export const parseCodes = (text: string) => text.split(/[^0-9A-Za-z]+/).filter(c => c && c.length <= 8);

function subject(value: unknown, path: string): Subject {
  const o = obj(value, path);
  const s: Subject = {
    code: pattern(o.code, `${path} código`, CODE, 'el código va sin espacios, por ejemplo 116', 8),
    name: text(o.name, `${path} nombre`, 120),
    uc: int(o.uc, `${path} U.C.`, 0, 30),
  };
  if (typeof o.advisor === 'string' && o.advisor.trim()) s.advisor = pattern(o.advisor, `${path} asesor`, ID, 'elige un asesor');
  const prereq = optText(o.prereq, `${path} requisito`, 80);
  if (prereq) s.prereq = prereq;
  if (prereq && o.prereqOk === true) s.prereqOk = true;
  const central = optText(o.central, `${path} corrector central`, 40);
  if (central) s.central = central;
  const plan = optText(o.plan, `${path} plan de curso`, 300);
  if (plan) {
    const id = driveId(plan);
    if (!DRIVE.test(id)) bad(`${path} plan de curso`, 'pega el enlace o el id del PDF en Google Drive');
    s.plan = id;
  }
  const note = optText(o.note, `${path} nota`, 400, true);
  if (note) s.note = note;
  if (o.byLink === true) s.byLink = true;
  if (o.inPlan === true) s.inPlan = true;
  if (o.pubTp) s.pubTp = int(o.pubTp, `${path} TP por publicar`, 1, 3);
  if (o.pubTsp) s.pubTsp = int(o.pubTsp, `${path} TSP por publicar`, 1, 3);
  return s;
}

function semester(value: unknown, path: string): SemesterGroup {
  const o = obj(value, path);
  const s: SemesterGroup = {
    id: pattern(o.id, `${path} identificador`, /^[A-Za-z0-9-]{1,12}$/, 'usa letras, números o guiones, por ejemplo I o ELE', 12),
    label: text(o.label, `${path} nombre`, 60),
    subjects: list(o.subjects, `${path} asignaturas`, 40, (item, at) => {
      const code = typeof (item as { code?: unknown })?.code === 'string' ? (item as { code: string }).code.trim() : '';
      return subject(item, code ? `${path} › asignatura ${code}` : at);
    }),
  };
  const note = optText(o.note, `${path} nota`, 400, true);
  if (note) s.note = note;
  unique(s.subjects, x => x.code, `${path} asignaturas`, 'El código');
  return s;
}

function career(value: unknown, path: string): Career {
  const o = obj(value, path);
  const c: Career = {
    id: pattern(o.id, `${path} código`, /^[0-9A-Za-z-]{1,10}$/, 'el código de carrera va sin espacios, por ejemplo 280', 10),
    name: text(o.name, `${path} nombre`, 120),
    short: text(o.short, `${path} nombre corto`, 40),
    icon: oneOf(o.icon, `${path} icono`, CAREER_ICONS),
    totalUC: int(o.totalUC, `${path} U.C. totales`, 0, 400),
    maxUC: int(o.maxUC, `${path} máximo de U.C.`, 0, 60),
    activeSemester: text(o.activeSemester, `${path} semestre en curso`, 12),
    semesters: list(
      o.semesters,
      `${path} semestres`,
      20,
      (item, at) => {
        const label = typeof (item as { label?: unknown })?.label === 'string' ? (item as { label: string }).label.trim() : '';
        return semester(item, label ? `${path} › ${label}` : at);
      },
      1,
    ),
  };
  const folder = url(o.plansFolder, `${path} carpeta de planes`, true);
  if (folder) c.plansFolder = folder;
  if (o.group) c.group = pattern(o.group, `${path} rama`, ID, ID_HINT);
  unique(c.semesters, s => s.id, `${path} semestres`, 'El semestre');
  if (!c.semesters.some(s => s.id === c.activeSemester)) bad(`${path} semestre en curso`, 'elige un semestre que exista');
  return c;
}

function branch(value: unknown, path: string): Branch {
  const o = obj(value, path);
  return {
    id: pattern(o.id, `${path} identificador`, ID, ID_HINT),
    label: text(o.label, `${path} nombre`, 40),
    icon: oneOf(o.icon, `${path} icono`, CAREER_ICONS),
  };
}

function enrollSettings(value: unknown): EnrollSettings {
  const o = obj(value, 'Qué puedo inscribir');
  const e: EnrollSettings = {};
  if (o.hidden === true) e.hidden = true;
  const intro = optText(o.intro, 'Qué puedo inscribir, texto de entrada', 300, true);
  if (intro) e.intro = intro;
  const note = optText(o.note, 'Qué puedo inscribir, aviso', 400, true);
  if (note) e.note = note;
  if (o.link !== undefined) {
    const l = obj(o.link, 'Qué puedo inscribir, botón');
    e.link = {
      label: text(l.label, 'Qué puedo inscribir, texto del botón', 40),
      url: url(l.url, 'Qué puedo inscribir, enlace del botón') as string,
    };
  }
  const codes = (v: unknown, what: string) => [
    ...new Set(list(v, `Qué puedo inscribir, ${what}`, 120, (c, at) => pattern(c, at, CODE, 'un código tiene solo números y letras'))),
  ];
  if (o.free !== undefined) e.free = codes(o.free, 'códigos que no cuentan para el máximo').sort(byCode);
  if (o.closed !== undefined) {
    const closed = codes(o.closed, 'códigos que no se ofrecen').sort(byCode);
    if (closed.length) e.closed = closed;
  }
  return e;
}

function lapsoRange(value: unknown, path: string): LapsoRange {
  const o = obj(value, path);
  const id = pattern(o.id, `${path} código`, /^\d{4}-\d$/, 'usa la forma 2026-2', 6);
  const start = date(o.start, `Lapso ${id}, inicio`, true);
  const end = date(o.end, `Lapso ${id}, cierre`, true);
  if (start && end && start > end) bad(`Lapso ${id}`, 'el inicio va antes del cierre');
  return { id, start, end };
}

function evaluation(value: unknown, path: string): Evaluation {
  const o = obj(value, path);
  return {
    id: int(o.id, `${path} número`, 1, 1_000_000),
    code: pattern(o.code, `${path} asignatura`, CODE, 'elige una asignatura', 8),
    kind: oneOf(o.kind, `${path} tipo`, EVAL_KINDS),
    evalType: text(o.evalType, `${path} evaluación`, 30),
    description: text(o.description, `${path} descripción`, 200),
    date: date(o.date, `${path} fecha`) as string,
    careers: list(o.careers, `${path} carreras`, 30, (v, p) => text(v, p, 10), 1),
    ...(o.hidden === true ? { hidden: true } : {}),
    ...(o.only === true ? { only: true } : {}),
  };
}

function gradesSettings(value: unknown): GradesSettings {
  const o = obj(value, 'Nota final');
  const g: GradesSettings = {};
  if (o.hidden === true) g.hidden = true;
  const intro = optText(o.intro, 'Nota final, texto de entrada', 300, true);
  if (intro) g.intro = intro;
  const note = optText(o.note, 'Nota final, aviso', 400, true);
  if (note) g.note = note;
  return g;
}

function sameDates(value: unknown): string[][] {
  const groups = list(value, 'Asignaturas con las mismas fechas', SAME_DATES_MAX, (g, path) => [
    ...new Set(list(g, path, 12, (c, at) => pattern(c, at, CODE, 'un código tiene solo números y letras'), 2)),
  ]);
  unique(groups.flat(), c => c, 'Asignaturas con las mismas fechas', 'El código');
  return groups;
}

function linkItem(value: unknown, path: string): LinkItem {
  const o = obj(value, path);
  return {
    title: text(o.title, `${path} título`, 120),
    url: url(o.url, `${path} enlace`) as string,
    host: text(o.host, `${path} fuente`, 80),
  };
}

function linkGroup(value: unknown, path: string): LinkGroup {
  const o = obj(value, path);
  const g: LinkGroup = {
    id: pattern(o.id, `${path} identificador`, ID, ID_HINT),
    title: text(o.title, `${path} título`, 80),
    kind: oneOf(o.kind, `${path} tipo`, ['doc', 'whatsapp'] as const),
    items: list(o.items, `${path} enlaces`, 60, linkItem),
  };
  const intro = optText(o.intro, `${path} descripción`, 300, true);
  if (intro) g.intro = intro;
  return g;
}

function featured(value: unknown, path: string): Featured {
  const o = obj(value, path);
  return {
    title: text(o.title, `${path} título`, 80),
    detail: text(o.detail, `${path} detalle`, 120),
    url: url(o.url, `${path} enlace`) as string,
    icon: oneOf(o.icon, `${path} icono`, FEATURED_ICONS),
  };
}

function resultFile(value: unknown, path: string): ResultFile {
  const o = obj(value, path);
  // `file` va primero: el servidor busca `"file":12,` en el contenido guardado.
  const f: ResultFile = {
    file: int(o.file, `${path} archivo`, 1, 1_000_000_000),
    kind: oneOf(o.kind, `${path} tipo`, ['pdf', 'photo'] as const),
    bytes: int(o.bytes, `${path} peso`, 1, 100_000_000),
    title: text(o.title, `${path} título`, 120),
    date: date(o.date, `${path} fecha`) as string,
  };
  if (o.code) f.code = pattern(o.code, `${path} código`, CODE, 'el código va sin espacios, por ejemplo 116', 8);
  return f;
}

function results(value: unknown): ResultsSettings {
  const o = obj(value, 'Consulta de notas');
  const r: ResultsSettings = {
    links: list(o.links, 'Consulta de notas, enlace', RESULT_LINKS_MAX, featured),
    files: list(o.files, 'Consulta de notas, archivo', RESULT_FILES_MAX, resultFile),
  };
  if (o.hidden === true) r.hidden = true;
  const intro = optText(o.intro, 'Consulta de notas, texto de entrada', 300, true);
  if (intro) r.intro = intro;
  const note = optText(o.note, 'Consulta de notas, aviso', 300, true);
  if (note) r.note = note;
  unique(r.files, f => String(f.file), 'Consulta de notas', 'El archivo');
  return r;
}

function stripItem(value: unknown, path: string): StripItem {
  const o = obj(value, path);
  const item: StripItem = { text: text(o.text, `${path} texto`, 160), icon: oneOf(o.icon, `${path} icono`, STRIP_ICONS) };
  const link = url(o.url, `${path} enlace`, true);
  if (link) item.url = link;
  const until = date(o.until, `${path} mostrar hasta`, true);
  if (until) item.until = until;
  return item;
}

function slide(value: unknown, path: string): Slide {
  const o = obj(value, path);
  // `media` va primero: al limpiar fotos viejas el servidor busca `"media":12,` en el contenido guardado.
  const item: Slide = {
    media: int(o.media, `${path} foto`, 1, 1_000_000_000),
    w: int(o.w, `${path} ancho`, 1, 4000),
    h: int(o.h, `${path} alto`, 1, 4000),
    alt: text(o.alt, `${path} descripción`, 200),
  };
  const link = url(o.url, `${path} enlace`, true);
  if (link) item.url = link;
  const until = date(o.until, `${path} mostrar hasta`, true);
  if (until) item.until = until;
  return item;
}

function concept(value: unknown, path: string): Concept {
  const o = obj(value, path);
  return {
    id: pattern(o.id, `${path} identificador`, ID, ID_HINT),
    short: text(o.short, `${path} sigla`, 20),
    name: text(o.name, `${path} nombre`, 80),
    what: text(o.what, `${path} explicación`, 600, { multiline: true }),
    example: text(o.example, `${path} ejemplo`, 600, { multiline: true }),
    steps: list(
      o.steps,
      `${path} pasos`,
      8,
      (v, p) => {
        const s = obj(v, p);
        return { title: text(s.title, `${p} título`, 60), detail: text(s.detail, `${p} detalle`, 300, { multiline: true }) };
      },
      1,
    ),
  };
}

function faq(value: unknown, path: string): Faq {
  const o = obj(value, path);
  const a = text(o.a, `${path} respuesta`, 1200, { multiline: true });
  for (const match of a.matchAll(/\[([^\]]*)\]\(([^)]*)\)/g)) url(match[2], `${path} enlace "${match[1]}"`);
  return { q: text(o.q, `${path} pregunta`, 160), a };
}

export function validateContent(value: unknown): SiteContent {
  const o = obj(value, 'Contenido');
  const lapso = obj(o.lapso, 'Lapso');
  const site = obj(o.site, 'Datos generales');
  const colorsIn = obj(o.colors ?? {}, 'Colores');

  const content: SiteContent = {
    version: typeof o.version === 'number' ? o.version : 0,
    updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : 0,
    lapso: {
      id: pattern(lapso.id, 'Lapso', /^\d{4}-\d$/, 'usa la forma 2026-2', 6),
      end: date(lapso.end, 'Fin del lapso', true),
      tspHours: int(lapso.tspHours, 'Horas para entregar un TSP', 1, 24 * 30),
    },
    lapsos: o.lapsos === undefined ? undefined : list(o.lapsos, 'Lapsos', 40, lapsoRange),
    site: {
      title: text(site.title, 'Título', 80),
      tagline: text(site.tagline, 'Frase de la cabecera', 160),
      attention: text(site.attention, 'Horario de atención', 120),
      disclaimer: text(site.disclaimer, 'Aviso de sitio no oficial', 300, { multiline: true }),
      sedeName: text(site.sedeName, 'Nombre de la sede', 80),
      sedeEmail: email(site.sedeEmail, 'Correo de la sede') as string,
      footer: text(site.footer, 'Texto del pie', 200, { multiline: true }),
      showPast: site.showPast !== false,
      ...(site.showMissing === false ? { showMissing: false } : {}),
      ...(text(site.careersLine, 'Renglón de carreras', 160, { optional: true })
        ? { careersLine: text(site.careersLine, 'Renglón de carreras', 160) }
        : {}),
      ...(text(site.lapsoLine, 'Renglón del lapso', 80, { optional: true })
        ? { lapsoLine: text(site.lapsoLine, 'Renglón del lapso', 80) }
        : {}),
    },
    colors: {},
    careers: list(
      o.careers,
      'Carreras',
      30,
      (item, at) => {
        const id = typeof (item as { id?: unknown })?.id === 'string' ? (item as { id: string }).id.trim() : '';
        return career(item, id ? `Carrera ${id}` : at);
      },
      1,
    ),
    advisors: list(o.advisors, 'Asesores', 300, person),
    central: list(o.central, 'Correctores de nivel central', 300, person),
    evaluations: list(o.evaluations, 'Cronograma', 500, evaluation),
    featured: list(o.featured, 'Enlaces destacados', 6, featured),
    linkGroups: list(o.linkGroups, 'Grupos de enlaces', 10, linkGroup),
    concepts: list(o.concepts, 'Conceptos de ayuda', 8, concept),
    faq: list(o.faq, 'Preguntas frecuentes', 60, faq),
    mistakes: list(o.mistakes, 'Errores que debes evitar', 12, (v, p) => text(v, p, 200)),
  };

  if (o.strip !== undefined) {
    const strip = obj(o.strip, 'Cinta');
    const speed = strip.speed === undefined ? 'normal' : oneOf(strip.speed, 'Velocidad de la cinta', STRIP_SPEEDS);
    content.strip = {
      items: list(strip.items, 'Cinta, aviso', STRIP_MAX, stripItem),
      ...(speed !== 'normal' ? { speed } : {}),
      ...(strip.hidden === true ? { hidden: true } : {}),
    };
  }
  if (o.slides !== undefined) {
    const slides = obj(o.slides, 'Carrusel');
    content.slides = {
      items: list(slides.items, 'Carrusel, imagen', SLIDES_MAX, slide),
      ...(slides.hidden === true ? { hidden: true } : {}),
    };
  }

  if (o.branches !== undefined) {
    content.branches = list(o.branches, 'Ramas de carreras', BRANCHES_MAX, branch, 1);
    unique(content.branches, b => b.id, 'Ramas de carreras', 'La rama');
  }
  if (o.enroll !== undefined) {
    const enroll = enrollSettings(o.enroll);
    if (Object.keys(enroll).length) content.enroll = enroll;
  }
  if (o.sameDates !== undefined) content.sameDates = sameDates(o.sameDates);
  if (o.grades !== undefined) {
    const grades = gradesSettings(o.grades);
    if (Object.keys(grades).length) content.grades = grades;
  }

  if (o.results !== undefined) content.results = results(o.results);
  else Object.assign(content, withResults(content));

  const codes = Object.keys(colorsIn);
  if (codes.length > 300) bad('Colores', 'demasiados colores');
  for (const code of codes) {
    if (!CODE.test(code)) bad('Colores', `código "${code}" no válido`);
    content.colors[code] = oneOf(colorsIn[code], `Color de ${code}`, COLOR_NAMES);
  }

  // Lapsos: sin repetir ni encimarse. El lapso en curso se toma de las fechas.
  if (!content.lapsos?.length) content.lapsos = [{ id: content.lapso.id, start: null, end: content.lapso.end }];
  unique(content.lapsos, l => l.id, 'Lapsos', 'El lapso');
  content.lapso.id = autoLapsoId(content);
  const current = content.lapsos.find(l => l.id === content.lapso.id);
  if (!current) bad('Lapso en curso', `el lapso ${content.lapso.id} no está en la lista de lapsos`);
  content.lapso.end = current!.end;
  const sorted = [...content.lapsos].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = [sorted[i - 1], sorted[i]];
    if (!a.end || !b.start || a.end >= b.start)
      bad(`Lapsos ${a.id} y ${b.id}`, 'se enciman: el anterior debe cerrar antes de que empiece el siguiente');
  }
  content.lapsos = sorted.reverse();

  unique(content.careers, c => c.id, 'Carreras', 'La carrera');
  unique(content.advisors, p => p.id, 'Asesores', 'El asesor');
  unique(content.central, p => p.id, 'Correctores', 'El corrector');
  unique(content.evaluations, e => String(e.id), 'Cronograma', 'La evaluación número');
  unique(content.linkGroups, g => g.id, 'Grupos de enlaces', 'El grupo');
  unique(content.concepts, c => c.id, 'Conceptos', 'El concepto');

  // Referencias: cada asignatura apunta a un asesor que existe, y cada entrega a una asignatura y carreras que existen.
  const advisorIds = new Set(content.advisors.map(p => p.id));
  const centralIds = new Set(content.central.map(p => p.id));
  for (const c of content.careers) {
    for (const sem of c.semesters) {
      for (const s of sem.subjects) {
        const where = `${c.short}, ${sem.label}, ${s.code}`;
        if (s.advisor && !advisorIds.has(s.advisor) && !centralIds.has(s.advisor)) bad(where, 'el asesor elegido ya no existe');
        if (s.central && !centralIds.has(s.central)) bad(where, 'el corrector de nivel central ya no existe');
      }
    }
  }
  const careerIds = new Set(content.careers.map(c => c.id));
  for (const e of content.evaluations) {
    const where = `Cronograma, ${e.code} ${e.evalType}`;
    for (const id of e.careers) if (!careerIds.has(id)) bad(where, `la carrera ${id} no existe`);
    if (!findSubject(content, e.code, e.careers)) bad(where, 'esa asignatura no está en ninguna carrera');
  }
  return content;
}
