// "¿Qué puedo inscribir?": lee las prelaciones como están escritas en Carreras y dice qué asignaturas se abren
// según lo que el estudiante ya aprobó. Lo usan el sitio y el panel.
import { byCode, type Career, type SiteContent, type Subject } from './content';

export const ENROLL_INTRO = 'Marca las que ya aprobaste y te salen las que puedes inscribir.';
export const ENROLL_NOTE =
  'Esto no es la inscripción oficial, se saca de las prelaciones cargadas aquí. Si algo no te cuadra, pregúntale a tu asesor antes de inscribir.';

// Lo que pide una prelación. `codes`: hay que cumplir todos los grupos, y de cada grupo basta una asignatura.
export interface Need {
  uc: number;
  codes: string[][];
  unread: string; // lo que quedó sin entender
}

const UC = /(\d+)\s*(?:u\.?\s*c\b\.?|unidades?(?:\s+de)?\s+cr[eé]ditos?|cr[eé]ditos?)/gi;
const FILLER =
  /(?<!\p{L})(?:y|e|o|u|ó|de|del|la|las|el|los|haber|tener|aprobad[oa]s?|aprobar|requiere|cualquiera|una?|asignaturas?)(?!\p{L})/giu;

// "116 y 177" pide las dos; "811, 814 u 816, y 75 UC" pide una de las tres y 75 U.C.
export function readPrereq(text: string | undefined, own?: string): Need {
  const need: Need = { uc: 0, codes: [], unread: '' };
  if (!text) return need;
  const rest = ` ${text} `.replace(UC, (_, n: string) => {
    need.uc = Math.max(need.uc, Number(n));
    return ' ';
  });
  for (const part of rest.split(/\s(?:y|e)\s|[;+&]/i)) {
    const codes = [...new Set(part.match(/\b\d{3,4}\b/g) ?? [])].filter(c => c !== own);
    if (!codes.length) continue;
    if (/\s(?:o|u|ó)\s|\//i.test(part)) need.codes.push(codes);
    else need.codes.push(...codes.map(c => [c]));
  }
  need.unread = rest
    .replace(/\b\d{3,4}\b/g, ' ')
    .replace(FILLER, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return need;
}

const either = (codes: string[]) => (codes.length < 2 ? codes[0] : `${codes.slice(0, -1).join(', ')} o ${codes.at(-1)}`);

// En palabras: "116, 177 y 75 U.C. aprobadas".
export function needText(need: Need) {
  const parts = [...need.codes.map(either), ...(need.uc ? [`${need.uc} U.C. aprobadas`] : [])];
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join('; ')} y ${parts.at(-1)}`.replaceAll('; ', ', ');
}

export interface Entry {
  subject: Subject;
  semester: string;
  need: Need;
}

// Asignaturas de la carrera sin repetir: un código en dos semestres cuenta una sola vez.
export function careerEntries(career: Career): Map<string, Entry> {
  const map = new Map<string, Entry>();
  for (const s of career.semesters)
    for (const x of s.subjects)
      if (!map.has(x.code)) map.set(x.code, { subject: x, semester: s.label, need: readPrereq(x.prereq, x.code) });
  return map;
}

const OUTSIDE = /^(extensi[oó]n|egreso)/i;

// Códigos que no cuentan para el máximo: los elegidos en el panel o, sin elegir, los de Extensión y Egreso (Inglés).
export const freeCodes = (content: Pick<SiteContent, 'careers' | 'enroll'>): string[] =>
  content.enroll?.free ??
  [
    ...new Set(
      content.careers.flatMap(c => c.semesters.filter(s => OUTSIDE.test(s.label.trim())).flatMap(s => s.subjects.map(x => x.code))),
    ),
  ].sort(byCode);

export interface Option extends Entry {
  missing: string[][]; // grupos de códigos que faltan
  shortUC: number; // U.C. que faltan
  outside: string[]; // pide códigos que no están en la carrera: no se puede comprobar
  unsure: boolean; // la prelación está sin confirmar en el panel
}

export interface Outlook {
  uc: number; // U.C. aprobadas
  open: Option[];
  locked: Option[];
}

export function outlook(entries: Map<string, Entry>, done: ReadonlySet<string>): Outlook {
  let uc = 0;
  for (const [code, e] of entries) if (done.has(code)) uc += e.subject.uc;
  const result: Outlook = { uc, open: [], locked: [] };
  for (const [code, e] of entries) {
    if (done.has(code)) continue;
    // Un grupo sin ningún código de la carrera no se puede marcar, así que no tranca: se avisa.
    const known = e.need.codes.map(g => g.filter(c => entries.has(c)));
    const missing = known.filter(g => g.length > 0 && !g.some(c => done.has(c)));
    const outside = e.need.codes.filter((_, i) => known[i].length === 0).map(either);
    const shortUC = Math.max(0, e.need.uc - uc);
    (missing.length || shortUC ? result.locked : result.open).push({
      ...e,
      missing,
      shortUC,
      outside,
      unsure: !e.subject.prereqOk && (Boolean(e.need.unread) || readPrereq(e.subject.prereq).codes.flat().includes(code)),
    });
  }
  return result;
}

// De lo que marcó para inscribir, lo que de verdad se puede: con la prelación cumplida y ofrecida en el lapso.
export function validPicks(entries: Map<string, Entry>, marks: { done: string[]; pick: string[] }, closed: string[] = []): string[] {
  const open = new Set(outlook(entries, new Set(marks.done)).open.map(o => o.subject.code));
  return [...entries.keys()].filter(c => marks.pick.includes(c) && open.has(c) && !closed.includes(c));
}

// Prelaciones que faltan por marcar: si aprobó la 300, también tuvo que aprobar la 179 y la 177.
export function skipped(entries: Map<string, Entry>, done: ReadonlySet<string>): string[] {
  const found = new Set<string>();
  const queue = [...done];
  const seen = new Set(queue);
  while (queue.length) {
    const entry = entries.get(queue.pop()!);
    for (const group of entry?.need.codes ?? []) {
      if (group.length !== 1 || !entries.has(group[0]) || seen.has(group[0])) continue;
      seen.add(group[0]);
      found.add(group[0]);
      queue.push(group[0]);
    }
  }
  return [...entries.keys()].filter(c => found.has(c));
}

// Lo que conviene confirmar de una prelación, dicho para el administrador. Vacío si está bien o ya la confirmó.
export function prereqProblems(career: Career, semIndex: number, subject: Subject): string[] {
  if (!subject.prereq || subject.prereqOk) return [];
  const need = readPrereq(subject.prereq);
  const at = new Map<string, number>();
  career.semesters.forEach((s, i) => s.subjects.forEach(x => at.has(x.code) || at.set(x.code, i)));
  const label = (i: number) => career.semesters[i].label;
  const numbered = (i: number) => /^semestre\b/i.test(label(i).trim());
  const out: string[] = [];
  const all = need.codes.flat();
  if (all.includes(subject.code)) out.push(`La ${subject.code} tiene como prelación a la misma ${subject.code}.`);
  const absent = need.codes.filter(g => !g.some(c => at.has(c)));
  if (absent.length)
    out.push(
      absent.flat().length === 1
        ? `La prela la ${absent[0][0]}, y esa asignatura no está cargada en esta carrera.`
        : `La prelan ${absent.map(either).join(' y ')}, y esas asignaturas no están cargadas en esta carrera.`,
    );
  if (numbered(semIndex))
    for (const c of all)
      if (c !== subject.code && at.has(c) && numbered(at.get(c)!) && at.get(c)! > semIndex)
        out.push(`Se ve en ${label(semIndex)} y la prela la ${c}, que se ve después, en ${label(at.get(c)!)}.`);
  if (career.totalUC > 0 && need.uc > career.totalUC) out.push(`La prelan ${need.uc} U.C., y la carrera completa tiene ${career.totalUC}.`);
  if (need.unread) out.push(`El sitio no entiende «${need.unread}».`);
  return out;
}

// Todas las prelaciones por confirmar, con su lugar en el contenido.
export const pendingPrereqs = (careers: Career[]) =>
  careers.flatMap((career, careerIndex) =>
    career.semesters.flatMap((s, semIndex) =>
      s.subjects.flatMap((subject, subIndex) =>
        prereqProblems(career, semIndex, subject).length ? [{ careerIndex, semIndex, subIndex, career, subject }] : [],
      ),
    ),
  );
