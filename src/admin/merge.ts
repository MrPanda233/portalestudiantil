// Junta los cambios de dos administradores que editaron a la vez.
// base = lo que había cuando empecé a editar, mine = mi borrador, theirs = lo que el otro guardó.
// Si tocamos cosas distintas, se juntan solas. Si tocamos lo mismo, se avisa qué parte chocó.
import type { SiteContent } from '../../shared/content';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Partes del contenido con su nombre, para el aviso.
const SECTIONS: { key: keyof SiteContent; label: string; id?: (item: never) => string }[] = [
  { key: 'lapso', label: 'Datos generales (lapso)' },
  { key: 'lapsos', label: 'Lapsos' },
  { key: 'site', label: 'Datos generales' },
  { key: 'careers', label: 'Carreras', id: (c: { id: string }) => c.id },
  { key: 'branches', label: 'Ramas de carreras' },
  { key: 'enroll', label: 'Qué puedo inscribir' },
  { key: 'grades', label: 'Nota final' },
  { key: 'results', label: 'Consulta de notas' },
  { key: 'sameDates', label: 'Asignaturas con las mismas fechas' },
  { key: 'advisors', label: 'Asesores', id: (p: { id: string }) => p.id },
  { key: 'central', label: 'Correctores', id: (p: { id: string }) => p.id },
  { key: 'evaluations', label: 'Cronograma', id: (e: { id: number }) => String(e.id) },
  { key: 'featured', label: 'Blogs de los asesores' },
  { key: 'strip', label: 'Cinta de avisos' },
  { key: 'slides', label: 'Carrusel' },
  { key: 'linkGroups', label: 'Enlaces', id: (g: { id: string }) => g.id },
  { key: 'concepts', label: 'Ayuda', id: (c: { id: string }) => c.id },
  { key: 'faq', label: 'Preguntas frecuentes' },
  { key: 'mistakes', label: 'Errores comunes' },
];

// Una lista con identificadores se junta elemento por elemento.
function mergeList<T>(base: T[], mine: T[], theirs: T[], id: (item: T) => string, preferMine: boolean): { value: T[]; clash: boolean } {
  const index = (list: T[]) => new Map(list.map(item => [id(item), item]));
  const [b, m, t] = [index(base), index(mine), index(theirs)];
  let clash = false;
  const pick = (key: string): T | undefined => {
    const [bi, mi, ti] = [b.get(key), m.get(key), t.get(key)];
    if (same(mi, bi)) return ti; // yo no lo toqué: vale lo del otro (incluso si lo borró)
    if (same(ti, bi)) return mi; // el otro no lo tocó: vale lo mío
    if (same(mi, ti)) return mi; // los dos hicimos lo mismo
    clash = true;
    return preferMine ? mi : ti;
  };
  // Orden: el del otro, y al final lo nuevo mío. Si yo reordené y él no tocó la lista, queda mi orden.
  const order = same(theirs.map(id), base.map(id)) ? mine.map(id) : theirs.map(id);
  for (const key of mine.map(id)) if (!order.includes(key)) order.push(key);
  const value: T[] = [];
  for (const key of order) {
    const item = pick(key);
    if (item !== undefined) value.push(item);
  }
  return { value, clash };
}

// En lo que chocó gana lo del otro, salvo con preferMine (cuando el administrador lo elige a sabiendas).
export function mergeContent(base: SiteContent, mine: SiteContent, theirs: SiteContent, preferMine = false) {
  const merged = structuredClone(theirs) as SiteContent & Record<string, unknown>;
  const clashes: string[] = [];
  for (const { key, label, id } of SECTIONS) {
    const [b, m, t] = [base[key], mine[key], theirs[key]];
    if (same(m, b)) continue; // no lo toqué
    if (same(t, b) || same(m, t)) {
      (merged as Record<string, unknown>)[key] = structuredClone(m);
      continue;
    }
    if (id && Array.isArray(b) && Array.isArray(m) && Array.isArray(t)) {
      const r = mergeList(b, m, t, id as (item: unknown) => string, preferMine);
      (merged as Record<string, unknown>)[key] = structuredClone(r.value);
      if (r.clash) clashes.push(label);
      continue;
    }
    if (preferMine) (merged as Record<string, unknown>)[key] = structuredClone(m);
    clashes.push(label);
  }
  // Colores: uno por código, se juntan código por código.
  for (const code of new Set([...Object.keys(base.colors), ...Object.keys(mine.colors), ...Object.keys(theirs.colors)])) {
    const [b, m, t] = [base.colors[code], mine.colors[code], theirs.colors[code]];
    if (m === b) continue;
    if (t === b || t === m) {
      if (m) merged.colors[code] = m;
      else delete merged.colors[code];
    } else {
      if (preferMine) {
        if (m) merged.colors[code] = m;
        else delete merged.colors[code];
      }
      if (!clashes.includes('Colores')) clashes.push('Colores');
    }
  }
  return { merged: merged as SiteContent, clashes };
}
