// El PDF de "¿Qué puedo inscribir?": el pensum completo con lo aprobado en verde, lo que se piensa inscribir
// y los asesores del lapso en curso. Se arma en el equipo del estudiante, no se envía nada.
import {
  byCode,
  caracasToday,
  planViewUrl,
  subjectAdvisor,
  workInPlan,
  worksToPublish,
  type Career,
  type SemesterGroup,
  type SiteContent,
  type Subject,
} from '../../shared/content';
import { careerEntries, freeCodes } from '../../shared/enroll';
import { formatDate } from './dates';
import { Pdf, fitText, textWidth, wrapText } from './pdf';

// Hoja carta. Vertical: dos semestres por fila. Horizontal: una columna por semestre.
export type Sheet = 'vertical' | 'horizontal';
const M = 36;

const NAVY = '#0a2a5e';
const GOLD = '#d9a92f';
const SOFT = '#475569';
const RULE = '#cbd5e1';
const LINK = '#1257ab';

type State = 'done' | 'pick' | 'later';
const LOOK: Record<State, { fill: string; mark: string; ink: string; one: string; many: string }> = {
  done: { fill: '#d3f3dd', mark: '#15803d', ink: '#0f4a28', one: 'aprobada', many: 'aprobadas' },
  pick: { fill: '#d9e8fc', mark: '#1565c0', ink: '#0d3b80', one: 'por inscribir', many: 'por inscribir' },
  later: { fill: '#f1f4f8', mark: '#8593a6', ink: '#3d4c60', one: 'pendiente', many: 'pendientes' },
};
const STATES = ['done', 'pick', 'later'] as const;

// Se escribe igual en todas, aunque en el panel esté "75UC" o "75 UC".
const prereqText = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/(\d) ?u\.? ?c\b\.?/gi, '$1\u00a0U.C.')
    .replace(/ (O|U|Y) /g, w => w.toLowerCase());

// Los nombres escritos todo en mayúsculas se pasan a minúsculas para que la lista quede pareja.
const ROMAN = /^[IVX]+[,.]?$/;
const nameText = (name: string) => {
  const spaced = name.replace(/,(?=\S)/g, ', ');
  if (/\p{Ll}/u.test(spaced)) return spaced;
  return spaced
    .split(' ')
    .map((word, i, all) => {
      if (i && ROMAN.test(word)) return word;
      const small = word.toLowerCase();
      if (i && !ROMAN.test(all[i - 1]) && /^(de|del|la|las|el|los|en|y|e|o|u|a|al|para|con|por)$/.test(small)) return small;
      return small.charAt(0).toUpperCase() + small.slice(1);
    })
    .join(' ');
};

export interface Progress {
  done: ReadonlySet<string>;
  pick: string[];
}

const isSemester = (group: SemesterGroup) => /^semestre/i.test(group.label);

// Parte los grupos que no caben en `limit` de alto (una carrera con muchas electivas, por ejemplo).
function splitGroups(groups: SemesterGroup[], limit: number, heightOf: (s: Subject) => number) {
  const parts: { label: string; subjects: Subject[]; semester: boolean }[] = [];
  for (const group of groups) {
    const semester = isSemester(group);
    let used = Infinity;
    let first = true;
    for (const subject of group.subjects) {
      const tall = heightOf(subject);
      if (used + tall > limit) {
        parts.push({ label: first ? group.label : `${group.label} (sigue)`, subjects: [], semester });
        used = 0;
        first = false;
      }
      parts.at(-1)!.subjects.push(subject);
      used += tall;
    }
  }
  return parts;
}

// Tamaño con el que un texto un poco largo cabe entero en su renglón.
const shrink = (text: string, width: number, style: { size: number; font?: 'serif' | 'bold' }) =>
  Math.max(style.size * 0.7, Math.min(style.size, (style.size * width * 0.995) / textWidth(text, style)));

// Un pedazo de lista que no se parte: un título, una asignatura, un asesor.
interface Block {
  tall: number;
  draw: (left: number, top: number) => void;
  gap?: number; // espacio antes, si no está al empezar la columna
  glue?: boolean; // va siempre junto al siguiente
  again?: string; // título que se repite si la columna empieza por aquí
  quiet?: boolean; // ese título solo se repite al empezar la hoja, no en cada columna
}

export function pensumPdf(content: SiteContent, career: Career, progress: Progress, sheet: Sheet = 'vertical'): Uint8Array<ArrayBuffer> {
  // Se arma con más y con menos aire entre renglones, y queda la que gaste menos hojas. Si empatan, la más holgada.
  const tries = [6, 4, 2, 0].map(air => buildPensum(content, career, progress, sheet, air));
  return tries.reduce((best, next) => (next.pageCount < best.pageCount ? next : best)).toBytes();
}

function buildPensum(content: SiteContent, career: Career, { done, pick }: Progress, sheet: Sheet, air: number): Pdf {
  const wide = sheet === 'horizontal';
  const [W, H] = wide ? [792, 612] : [612, 792];
  const RIGHT = W - M;
  const FULL = W - M * 2;
  const BOTTOM = H - 58; // debajo va el pie de página
  const entries = careerEntries(career);
  const free = new Set(freeCodes(content));
  const lapso = content.lapso.id;
  const picked = new Set(pick);
  const stateOf = (code: string): State => (done.has(code) ? 'done' : picked.has(code) ? 'pick' : 'later');
  const groups = career.semesters.filter(s => s.subjects.length > 0);
  const [name, mention] = career.name.split(/\s*\|\s*/);
  const pdf = new Pdf(W, H, `Pensum de ${name}${mention ? `, ${mention}` : ''} (${career.id})`);

  // Redondel de cada asignatura: lleno con el visto, con un punto o vacío. Así se distingue también en blanco y negro.
  const mark = (state: State, x: number, y: number, r = 6.5) => {
    const color = LOOK[state].mark;
    if (state === 'done') {
      pdf.box(x - r, y - r, r * 2, r * 2, { fill: color, radius: r });
      pdf.line([[x - r * 0.45, y + r * 0.05], [x - r * 0.1, y + r * 0.4], [x + r * 0.5, y - r * 0.35]], '#ffffff', r * 0.25); // prettier-ignore
      return;
    }
    pdf.box(x - r + 0.6, y - r + 0.6, r * 2 - 1.2, r * 2 - 1.2, { fill: '#ffffff', stroke: color, radius: r });
    if (state === 'pick') pdf.box(x - r * 0.45, y - r * 0.45, r * 0.9, r * 0.9, { fill: color, radius: r });
  };

  let approved = 0;
  const count: Record<State, number> = { done: 0, pick: 0, later: 0 };
  for (const [code, { subject }] of entries) {
    count[stateOf(code)]++;
    if (done.has(code)) approved += subject.uc;
  }
  const part = career.totalUC > 0 ? Math.min(1, approved / career.totalUC) : 0;

  // Franja de arriba: carrera, lapso y avance.
  const top = wide ? { title: 26, first: 22, small: 10.5, mention: 17 } : { title: 34, first: 30, small: 12, mention: 19 };
  const nameWidth = wide ? FULL - 190 : FULL;
  let titleSize = top.title;
  while (titleSize > 20 && wrapText(name, nameWidth, { size: titleSize, font: 'serif' }).length > 1) titleSize -= 2;
  const titleLines = wrapText(name, nameWidth, { size: titleSize, font: 'serif' }).slice(0, 2);
  const mentionLines = mention ? wrapText(mention, nameWidth, { size: top.mention, font: 'serif' }).slice(0, 2) : [];
  const band = (wide ? 50 : 72) + titleLines.length * titleSize * 1.02 + mentionLines.length * (top.mention + 3);
  pdf.box(0, 0, W, band, { fill: NAVY });
  pdf.box(0, band, W, 3, { fill: GOLD });
  pdf.text(content.site.title, M, top.first, { size: top.small, color: '#c9d9f2' });
  pdf.text(`Lapso ${lapso}`, RIGHT, top.first, { size: top.small, color: '#c9d9f2', align: 'right' });
  let y = wide ? 26 : 36;
  for (const words of titleLines) pdf.text(words, M, (y += titleSize * 1.02), { size: titleSize, font: 'serif', color: '#ffffff' });
  for (const words of mentionLines) pdf.text(words, M, (y += top.mention + 3), { size: top.mention, font: 'serif', color: '#ffffff' });
  y += wide ? 16 : 22;
  pdf.text(`Pensum ${career.id}, con el avance al ${formatDate(caracasToday())}`, M, y, { size: wide ? 11 : 12.5, color: '#dfe9f8' });

  const total = career.totalUC > 0 ? `${approved} de ${career.totalUC} U.C.` : `${approved} U.C.`;
  const percent = career.totalUC > 0 ? `${Math.round(part * 100)} %` : '';
  const passed = ['aprobadas', percent].filter(Boolean).join(', ');
  if (wide) {
    pdf.text(total, RIGHT, 50, { size: 22, font: 'serif', color: '#ffffff', align: 'right' });
    pdf.text(passed, RIGHT, 68, { size: 11, color: '#dfe9f8', align: 'right' });
  } else pdf.text(`${total} ${passed}`, RIGHT, y, { size: 17, font: 'serif', color: '#ffffff', align: 'right' });

  // Cuántas lleva de cada una y la barra de avance: en horizontal, en el mismo renglón.
  const bar = (left: number, line: number, width: number, thick: number) => {
    pdf.box(left, line, width, thick, { fill: '#e2e8f0', radius: thick / 2 });
    if (part > 0) pdf.box(left, line, Math.max(thick, width * part), thick, { fill: LOOK.done.mark, radius: thick / 2 });
  };
  if (!wide) bar(M, band + 14, FULL, 8);
  y = band + (wide ? 21 : 41);
  let x = M;
  for (const state of STATES) {
    const words = `${count[state]} ${count[state] === 1 ? LOOK[state].one : LOOK[state].many}`;
    const style = { size: wide ? 10.5 : 12 };
    mark(state, x + 6.5, y - 4);
    pdf.text(words, x + 19, y, style);
    x += 19 + textWidth(words, style) + 22;
  }
  if (wide) bar(x, y - 7.5, RIGHT - x, 7);
  y += wide ? 13 : 16;

  const nextPage = () => {
    pdf.addPage();
    pdf.text(fitText(career.name.replace(/\s*\|\s*/, ', '), FULL - 90, { size: 11, font: 'bold' }), M, 32, {
      size: 11,
      font: 'bold',
      color: NAVY,
    });
    pdf.text(`Pensum ${career.id}`, RIGHT, 32, { size: 11, color: SOFT, align: 'right' });
    pdf.box(M, 40, FULL, 1.5, { fill: GOLD });
    y = FIRST;
  };
  const FIRST = 54;

  type Part = ReturnType<typeof splitGroups>[number];
  const title = (label: string, left: number, at: number, width: number, size: number, detail = '', color = SOFT) => {
    const small = { size: size < 15 ? 9 : 10 };
    const room = width - (detail ? textWidth(detail, small) + 6 : 0);
    const letter = { size: shrink(label, room, { size, font: 'serif' }), font: 'serif' } as const;
    pdf.text(fitText(label, room, letter), left, at + size - 2, { ...letter, color: NAVY });
    if (detail) pdf.text(detail, left + width, at + size - 2, { ...small, color, align: 'right' });
    pdf.box(left, at + size + 3, width, 1.3, { fill: NAVY });
  };
  // Título de un semestre: nombre, U.C. y cuántas lleva.
  const partTitle = (p: Part, left: number, at: number, width: number, size: number) => {
    const ready = p.subjects.filter(s => done.has(s.code)).length;
    const credits = p.semester && size > 15 ? `${p.subjects.reduce((sum, s) => sum + s.uc, 0)} U.C.` : '';
    const detail = [credits, ready || (p.semester && size < 15) ? `${ready} de ${p.subjects.length}` : ''].filter(Boolean).join(', ');
    title(p.label, left, at, width, size, detail, ready === p.subjects.length ? LOOK.done.mark : SOFT);
  };

  // Asignatura en un renglón. Lo que pide va al lado del nombre si cabe; si no, debajo.
  const ROW = { size: 10.5 };
  const PRE = { size: 9 };
  const rowOf = (s: Subject, width: number) => {
    const names = wrapText(nameText(s.name), width - 72, ROW);
    const pre = s.prereq ? `Pide ${prereqText(s.prereq)}` : '';
    const beside = !pre || textWidth(names.at(-1) ?? '', ROW) + textWidth(pre, PRE) + 10 <= width - 72;
    return { names, pre, beside, tall: 6 + names.length * 12 + (beside ? 0 : 11) };
  };
  const drawRow = (s: Subject, left: number, at: number, width: number, extra: number) => {
    const { fill, ink } = LOOK[stateOf(s.code)];
    const { names, pre, beside, tall } = rowOf(s, width);
    const line = at + 12.4 + extra / 2;
    pdf.box(left, at, width, tall + extra, { fill });
    mark(stateOf(s.code), left + 10, line - 3.7, 5);
    pdf.text(s.code, left + 20, line, { ...ROW, font: 'bold', color: ink });
    names.forEach((words, l) => pdf.text(words, left + 46, line + l * 12, { ...ROW, color: ink }));
    pdf.text(String(s.uc), left + width - 12, line, { ...ROW, font: 'bold', color: ink, align: 'center' });
    const last = line + (names.length - 1) * 12;
    if (pre && beside) pdf.text(pre, left + width - 26, last, { ...PRE, color: ink, align: 'right' });
    else if (pre) pdf.text(fitText(pre, width - 52, PRE), left + 46, last + 11, { ...PRE, color: ink });
  };

  // Total de la carrera y máximo por semestre, como en el pensum de la universidad.
  const factsOf = (width: number, size: number): Block | null => {
    const facts = [
      career.totalUC > 0 ? ['Total', career.totalUC] : null,
      career.maxUC > 0 ? ['Máximo por semestre', career.maxUC] : null,
    ].filter(f => f !== null);
    if (facts.length === 0) return null;
    const outside = [...entries].filter(([c, e]) => free.has(c) && e.subject.uc > 0).map(([c]) => c);
    const small = { size: size < 15 ? 9.2 : 10.5 };
    const step = small.size + 4;
    const note =
      career.maxUC > 0 && outside.length > 0
        ? wrapText(`${outside.length > 1 ? 'No cuentan' : 'No cuenta'} para el máximo: ${outside.sort(byCode).join(', ')}.`, width, small)
        : [];
    return {
      tall: size + 9 + (facts.length + note.length) * step,
      gap: 12,
      draw: (left, at) => {
        title('U.C. de la carrera', left, at, width, size);
        let line = at + size + 5;
        for (const [label, value] of facts) {
          pdf.text(String(label), left, (line += step), small);
          pdf.text(`${value} U.C.`, left + width, line, { ...small, font: 'bold', align: 'right' });
        }
        for (const words of note) pdf.text(words, left, (line += step), { ...small, color: SOFT });
      },
    };
  };

  // Reparte el espacio que sobra entre los renglones para que la hoja quede llena.
  const stretch = (endAt: (extra: number) => number, most: number) => {
    let extra = most;
    while (extra > 0 && endAt(extra) > BOTTOM) extra -= 0.25;
    return Math.max(0, extra);
  };

  // Electivas, egreso y lo que no es un semestre.
  let loose: Part[] = groups.filter(g => !isSemester(g)).map(({ label, subjects }) => ({ label, subjects, semester: false }));
  let factsDone = false;
  let tops: number[];

  // Horizontal: cinco columnas, una por semestre, y cada asignatura en su recuadro.
  const drawColumns = () => {
    const GAP = 9;
    const COLS = 5;
    const COL = (FULL - GAP * (COLS - 1)) / COLS;
    const NAMES = { size: 9.2 };
    const HEAD = 19.5;
    // La prelación va al lado de las U.C. si cabe; si no, en su propia línea.
    const cornerOf = (s: Subject) => {
      const words = s.prereq ? `Pide ${prereqText(s.prereq)}, ${s.uc} U.C.` : `${s.uc} U.C.`;
      return !s.prereq || textWidth(words, { size: 8 }) <= COL - 50 ? words : '';
    };
    const tallOf = (s: Subject) => 18 + wrapText(nameText(s.name), COL - 14, NAMES).length * 10.4 + (cornerOf(s) ? 0 : 9.5);
    const heightOf = (p: Part, extra: number) => HEAD + p.subjects.reduce((sum, s) => sum + tallOf(s) + 2.5 + extra, 0);
    const drawPart = (p: Part, left: number, start: number, extra: number) => {
      partTitle(p, left, start, COL, 13);
      let at = start + HEAD;
      for (const s of p.subjects) {
        const { fill, ink } = LOOK[stateOf(s.code)];
        const tall = tallOf(s) + extra * 0.7;
        const from = at + extra * 0.35;
        const corner = cornerOf(s);
        pdf.box(left, at, COL, tall, { fill, radius: 2 });
        mark(stateOf(s.code), left + 11, from + 8.5, 4.6);
        pdf.text(s.code, left + 19, from + 12, { size: 10.5, font: 'bold', color: ink });
        pdf.text(corner || `${s.uc} U.C.`, left + COL - 6, from + 11.6, { size: 8, color: ink, align: 'right' });
        let line = from + 12;
        for (const words of wrapText(nameText(s.name), COL - 14, NAMES))
          pdf.text(words, left + 7, (line += 10.4), { ...NAMES, color: ink });
        if (!corner)
          pdf.text(fitText(`Pide ${prereqText(s.prereq!)}`, COL - 12, { size: 7.8 }), left + 7, line + 9.4, { size: 7.8, color: ink });
        at += tallOf(s) + 2.5 + extra;
      }
    };
    const parts = splitGroups(groups, BOTTOM - FIRST - HEAD, s => tallOf(s) + 2.5);
    const semesters = parts.filter(p => p.semester);
    const facts = factsOf(COL, 13);
    const rowEnd = (row: Part[], extra: number) => Math.max(...row.map(p => heightOf(p, extra)));
    let i = 0;
    while (i < semesters.length) {
      const rows: Part[][] = [];
      let end = y;
      for (; i < semesters.length; i += COLS) {
        const row = semesters.slice(i, i + COLS);
        const tall = rowEnd(row, 0) + (rows.length ? 12 : 0);
        if (rows.length && end + tall > BOTTOM) break;
        rows.push(row);
        end += tall;
      }
      // Debajo de los semestres cortos de la última fila cabe algún grupo suelto y el total.
      const under: { draw: (left: number, at: number, extra: number) => void; tall: (extra: number) => number }[][] = Array.from({ length: COLS }, () => []); // prettier-ignore
      const partBlock = (p: Part) => ({
        tall: (extra: number) => heightOf(p, extra),
        draw: (left: number, at: number, extra: number) => drawPart(p, left, at, extra),
      });
      const start = y;
      const lastTop = (extra: number) => rows.slice(0, -1).reduce((at, row) => at + rowEnd(row, extra) + 12, start);
      const colEnd = (col: number, extra: number) => {
        const own = rows.at(-1)![col];
        const first = lastTop(extra) + (own ? heightOf(own, extra) : -12);
        return under[col].reduce((at, b) => at + 12 + b.tall(extra), first);
      };
      // Si la fila siguiente no cabe por poco, cada semestre va pegado al de arriba en su columna.
      const next = semesters.slice(i, i + COLS);
      if (next.length > 0 && next.every((p, col) => colEnd(col, 0) + 12 + heightOf(p, 0) <= BOTTOM)) {
        next.forEach((p, col) => under[col].push(partBlock(p)));
        i += COLS;
      }
      if (i >= semesters.length) {
        const put = (block: (typeof under)[number][number]) => {
          const cols = under.map((_, col) => col).filter(col => colEnd(col, 0) + 12 + block.tall(0) <= BOTTOM);
          if (cols.length === 0) return false;
          under[cols.reduce((a, b) => (colEnd(b, 0) < colEnd(a, 0) ? b : a))].push(block);
          return true;
        };
        loose = loose.filter(p => !put(partBlock(p)));
        if (facts) factsDone = put({ tall: () => facts.tall, draw: facts.draw });
      }
      const endAt = (extra: number) => Math.max(...under.map((_, col) => colEnd(col, extra)), lastTop(extra) + rowEnd(rows.at(-1)!, extra));
      const extra = stretch(endAt, 5);
      let at = start;
      for (const row of rows) {
        row.forEach((p, col) => drawPart(p, M + col * (COL + GAP), at, extra));
        at += rowEnd(row, extra) + 12;
      }
      under.forEach((blocks, col) => {
        let from = colEnd(col, extra) - blocks.reduce((sum, b) => sum + 12 + b.tall(extra), 0);
        for (const b of blocks) {
          b.draw(M + col * (COL + GAP), from + 12, extra);
          from += 12 + b.tall(extra);
        }
      });
      y = endAt(extra) + 14;
      if (i < semesters.length) nextPage();
    }
  };

  const COLS = wide ? 3 : 2;
  const GAP = 18;
  const COL = (FULL - GAP * (COLS - 1)) / COLS;
  const HEAD = 21.5;

  // Vertical: dos semestres por fila, cada uno con su lista.
  const drawPairs = () => {
    const parts = splitGroups(groups, BOTTOM - FIRST - HEAD, s => rowOf(s, COL).tall + 1.5);
    const semesters = parts.filter(p => p.semester);
    const heightOf = (p: Part, extra: number) => HEAD + p.subjects.reduce((sum, s) => sum + rowOf(s, COL).tall + 1.5 + extra, 0);
    let i = 0;
    while (i < semesters.length) {
      const rows: Part[][] = [];
      const start = y;
      tops = [y, y];
      const endAt = (extra: number, list = rows) =>
        list.reduce((at, row) => at + Math.max(...row.map(p => heightOf(p, extra))) + 11, start) - 11;
      for (; i < semesters.length; i += 2) {
        const row = semesters.slice(i, i + 2);
        if (rows.length && endAt(0, [...rows, row]) > BOTTOM) break;
        rows.push(row);
      }
      const last = i >= semesters.length && endAt(0) < BOTTOM - 130;
      const extra = last ? Math.min(air / 2, stretch(endAt, 6)) : stretch(endAt, 6);
      let at = start;
      for (const row of rows) {
        tops = [0, 1].map(col => (row[col] ? at + heightOf(row[col], extra) + 12 : tops[col]));
        row.forEach((p, col) => {
          const left = M + col * (COL + GAP);
          partTitle(p, left, at, COL, 16);
          let line = at + HEAD;
          for (const s of p.subjects) {
            drawRow(s, left, line, COL, extra);
            line += rowOf(s, COL).tall + 1.5 + extra;
          }
        });
        at += Math.max(...row.map(p => heightOf(p, extra))) + 11;
      }
      if (i < semesters.length) nextPage();
    }
  };

  tops = Array<number>(COLS).fill(y);
  if (wide) {
    drawColumns();
    tops = Array<number>(COLS).fill(y);
  } else drawPairs();

  // Lo que sigue va por columnas: se llena una y continúa en la otra.
  const blocks: Block[] = [];
  const small = { size: 10 };
  const strong = { size: 10.5, font: 'bold' } as const;
  const NAME = 46;
  const rule = (left: number, at: number) => pdf.line([[left, at], [left + COL, at]], RULE, 0.6); // prettier-ignore
  const heading = (label: string, detail: string) => {
    const words = wrapText(detail, COL, small);
    blocks.push({
      tall: 22 + words.length * 12.5,
      gap: 14,
      glue: true,
      draw: (left, at) => {
        title(label, left, at, COL, 17);
        words.forEach((line, l) => pdf.text(line, left, at + 32 + l * 12.5, { ...small, color: SOFT }));
      },
    });
  };
  const paragraph = (text: string, again?: string) => {
    const words = wrapText(text, COL, small);
    blocks.push({
      tall: words.length * 12.5 + 5,
      again,
      draw: (left, at) => words.forEach((line, l) => pdf.text(line, left, at + 12.5 + l * 12.5, { ...small, color: SOFT })),
    });
  };
  const drawLink = (words: string, url: string, right: number, line: number, style = small) => {
    const w = textWidth(words, style);
    pdf.text(words, right, line, { ...style, color: LINK, align: 'right' });
    pdf.link(url, right - w - 3, line - 11, w + 6, 15);
  };

  const sections: Block[][] = loose.map(p => [
    { tall: HEAD, gap: 12, glue: true, draw: (left, at) => partTitle(p, left, at, COL, 16) },
    ...p.subjects.map(s => ({
      tall: rowOf(s, COL).tall + 1.5 + air / 2,
      again: p.label,
      draw: (left, at) => drawRow(s, left, at, COL, air / 2),
    })),
  ]);
  const facts = factsDone ? null : factsOf(COL, 16);
  if (facts) sections.push([facts]);
  // Si debajo de los semestres queda poco sitio, va primero el grupo que mejor lo llena.
  const left = BOTTOM - Math.min(...tops);
  if (left < 220) {
    const size = (section: Block[]) => section.reduce((sum, b) => sum + b.tall, 0);
    const fits = sections.filter(section => size(section) <= left).sort((a, b) => size(b) - size(a))[0];
    if (fits) sections.unshift(...sections.splice(sections.indexOf(fits), 1));
  }
  blocks.push(...sections.flat());

  const advisorOf = (s: Subject) => {
    const found = subjectAdvisor(content, s.advisor);
    return {
      name: found ? `${found.person.name}${found.central ? ' (nivel central)' : ''}` : 'Sin asesor publicado',
      email: found?.person.email ?? '',
    };
  };
  // Nombre y correo en el mismo renglón; si no caben, el correo baja al siguiente.
  type Who = ReturnType<typeof advisorOf>;
  type Letter = { size: number; font?: 'bold'; color?: string };
  const besideOf = (who: Who, width: number, style: Letter) =>
    !who.email || textWidth(who.name, style) + textWidth(who.email, small) + 10 <= width;
  const contactTall = (who: Who, width: number, style: Letter) => (besideOf(who, width, style) ? 12.5 : 25);
  const drawContact = (who: Who, left: number, line: number, width: number, style: Letter) => {
    pdf.text(fitText(who.name, width, style), left, line, style);
    if (!who.email) return;
    const url = `mailto:${who.email}`;
    if (besideOf(who, width, style)) return drawLink(who.email, url, left + width, line);
    const letter = { size: shrink(who.email, width, small) };
    const email = fitText(who.email, width, letter);
    drawLink(email, url, left + textWidth(email, letter), line + 12.5, letter);
  };

  // Una lista larga se puede cortar entre columnas, sin dejar una línea sola a ningún lado.
  const cut = <T>(lines: T[], from: number) =>
    lines.length > from ? [lines.slice(0, 3), ...lines.slice(3, -2).map(l => [l]), lines.slice(-2)] : [lines];

  // Lo que piensa inscribir, con quien da cada una.
  const load = [...entries].filter(([c]) => picked.has(c));
  if (load.length > 0) {
    const label = 'Carga académica';
    heading(label, `Con los asesores del lapso ${lapso}.`);
    let credits = 0;
    let starred = false;
    for (const [c, { subject: s }] of load) {
      const outside = free.has(c) && s.uc > 0;
      if (outside) starred = true;
      if (!free.has(c)) credits += s.uc;
      const who = advisorOf(s);
      const names = wrapText(nameText(s.name), COL - NAME - 48, strong);
      const tall = 9 + air + names.length * 12.5 + contactTall(who, COL - NAME, small);
      blocks.push({
        tall,
        again: label,
        glue: c === load.at(-1)![0],
        draw: (left, at) => {
          const line = at + 13 + air / 2;
          mark('pick', left + 10, line - 3.7, 5);
          pdf.text(c, left + 20, line, strong);
          pdf.text(`${s.uc} U.C.${outside ? ' *' : ''}`, left + COL, line, { ...strong, align: 'right' });
          names.forEach((words, l) => pdf.text(words, left + NAME, line + l * 12.5, strong));
          drawContact(who, left + NAME, line + names.length * 12.5, COL - NAME, { ...small, color: SOFT });
          rule(left, at + tall);
        },
      });
    }
    blocks.push({
      tall: starred ? 32 : 19,
      again: label,
      draw: (left, at) => {
        pdf.text('Total', left + NAME, at + 14, strong);
        pdf.text(`${credits} U.C.`, left + COL, at + 14, { ...strong, align: 'right' });
        if (starred) pdf.text('* No cuenta para el máximo de U.C.', left + NAME, at + 27, { ...small, color: SOFT });
      },
    });
  }

  // De lo que va a inscribir, lo que ya puede ir haciendo. Lo mismo que sale en "Para adelantar".
  const ready = load.filter(([, e]) => e.subject.inPlan);
  const rest = load.filter(([, e]) => !e.subject.inPlan);
  if (ready.length > 0) {
    const label = 'Para adelantar';
    heading(label, 'Se entrega igual en la fecha del cronograma.');
    for (const [code, { subject: s }] of ready) {
      const wait = worksToPublish(s);
      const plan = s.plan ? 'Plan de curso' : '';
      const names = wrapText(nameText(s.name), COL - NAME - (plan ? 74 : 0), strong);
      const about = (text: string, color: string) => wrapText(text, COL - NAME, small).map(words => ({ words, color }));
      const lines = [
        ...about(`${workInPlan(s)} ya está en el plan de curso.`, LOOK.done.ink),
        ...(wait.count > 0 ? about(`${wait.text}: ${wait.count > 1 ? 'los publican' : 'lo publican'} según el cronograma.`, SOFT) : []),
        ...(s.note ? about(s.note, SOFT) : []),
      ];
      cut(lines, 5).forEach((group, g, all) => {
        const head = g === 0 ? 3.5 + air / 2 + names.length * 12.5 : 0;
        const end = g === all.length - 1;
        const tall = head + group.length * 12.5 + (end ? 5.5 + air / 2 : 0);
        blocks.push({
          tall,
          again: g > 0 ? nameText(s.name) : label,
          draw: (left, at) => {
            const line = at + 13 + air / 2;
            if (g === 0) {
              mark('pick', left + 10, line - 3.7, 5);
              pdf.text(code, left + 20, line, strong);
              if (plan) drawLink(plan, planViewUrl(s.plan!), left + COL, line);
              names.forEach((words, l) => pdf.text(words, left + NAME, line + l * 12.5, strong));
            }
            group.forEach(({ words, color }, l) => pdf.text(words, left + NAME, at + head + 9.5 + l * 12.5, { ...small, color }));
            if (end) rule(left, at + tall);
          },
        });
      });
    }
    if (rest.length > 0) {
      const list = rest.map(([c, e]) => `${c}\u00a0${nameText(e.subject.name)}`).join(', ');
      paragraph(`${rest.length > 1 ? 'Estas esperan' : 'Esta espera'} por el cronograma: ${list}.`, label);
    }
  } else if (load.length > 0) paragraph('De lo que vas a inscribir todavía no hay nada para adelantar.', 'Carga académica');

  // Todos los asesores de la carrera, cada uno con sus asignaturas.
  const teams = new Map<string, { name: string; email: string; codes: string[] }>();
  for (const [code, { subject }] of entries) {
    const who = advisorOf(subject);
    const key = subject.advisor && who.email ? subject.advisor : who.name;
    const team = teams.get(key) ?? { ...who, codes: [] };
    team.codes.push(code);
    teams.set(key, team);
  }
  const people = [...teams.values()].sort(
    (a, b) => Number(a.name.startsWith('Sin ')) - Number(b.name.startsWith('Sin ')) || a.name.localeCompare(b.name, 'es'),
  );
  if (people.length > 0) {
    const label = `Asesores del lapso ${lapso}`;
    heading(label, 'Para el siguiente lapso pueden cambiar.');
    for (const who of people) {
      const list = who.codes.sort(byCode).map(c => `${c}\u00a0${nameText(entries.get(c)!.subject.name)}`);
      const lines = wrapText(`${list.join(', ')}.`, COL, small);
      const contact = contactTall(who, COL, strong);
      cut(lines, 4).forEach((group, g, all) => {
        const head = g === 0 ? 3.5 + air / 2 + contact : 0;
        const end = g === all.length - 1;
        const tall = head + group.length * 12.5 + (end ? 5.5 + air / 2 : 0);
        blocks.push({
          tall,
          again: g > 0 ? who.name : label,
          quiet: g === 0,
          draw: (left, at) => {
            if (g === 0) drawContact(who, left, at + 13 + air / 2, COL, strong);
            group.forEach((words, l) => pdf.text(words, left, at + head + 9.5 + l * 12.5, { ...small, color: SOFT }));
            if (end) rule(left, at + tall);
          },
        });
      });
    }
  }

  // Coloca lo que quepa desde el bloque `from` y dice hasta cuál llegó.
  const place = (from: number, starts: number[], bottom: number) => {
    const spots: { block: Block; col: number; at: number; again: boolean }[] = [];
    let i = from;
    let col = 0;
    let at = starts[0];
    let fresh = true;
    while (i < blocks.length) {
      const block = blocks[i];
      const again = fresh && Boolean(block.again) && !(block.quiet && col > 0);
      let need = block.tall + (again ? HEAD : 0) + (fresh ? 0 : (block.gap ?? 0));
      for (let j = i; blocks[j].glue && j + 1 < blocks.length; j++) need += blocks[j + 1].tall;
      if (at + need > bottom && !(fresh && starts[col] === FIRST && need > bottom - FIRST)) {
        if (++col === starts.length) break;
        at = starts[col];
        fresh = true;
        continue;
      }
      at += (fresh ? 0 : (block.gap ?? 0)) + (again ? HEAD : 0);
      spots.push({ block, col, at, again });
      at += block.tall;
      fresh = false;
      i++;
    }
    return { next: i, spots };
  };
  let from = 0;
  while (from < blocks.length) {
    let page = place(from, tops, BOTTOM);
    // En la última hoja las columnas quedan parejas.
    if (page.next === blocks.length)
      for (let bottom = Math.max(...tops) + 30; bottom < BOTTOM; bottom += 6) {
        const even = place(from, tops, bottom);
        if (even.next < blocks.length) continue;
        page = even;
        break;
      }
    for (const { block, col, at, again } of page.spots) {
      const left = M + col * (COL + GAP);
      if (again) title(`${block.again} (sigue)`, left, at - HEAD, COL, 16);
      block.draw(left, at);
    }
    from = page.next;
    if (from < blocks.length) {
      nextPage();
      tops = Array<number>(COLS).fill(FIRST);
    }
  }

  // Pie de página, cuando ya se sabe cuántas son.
  const foot = { size: 9, color: SOFT };
  const notice = wrapText(
    `Lo aprobado lo marcó el estudiante, no es un récord académico. ${content.site.disclaimer}`,
    FULL - 80,
    foot,
  ).slice(0, 2);
  for (let i = 0; i < pdf.pageCount; i++) {
    pdf.goTo(i);
    pdf.line([[M, H - 50], [RIGHT, H - 50]], RULE); // prettier-ignore
    notice.forEach((words, l) => pdf.text(words, M, H - 36 + l * 11, foot));
    pdf.text(`${i + 1} de ${pdf.pageCount}`, RIGHT, H - 36, { size: 11, color: SOFT, align: 'right' });
  }
  return pdf;
}

export function downloadPensum(content: SiteContent, career: Career, progress: Progress, sheet: Sheet) {
  const url = URL.createObjectURL(new Blob([pensumPdf(content, career, progress, sheet)], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `pensum-${career.id}-${caracasToday()}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  // Algunos teléfonos tardan en leer el archivo: se suelta después.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
