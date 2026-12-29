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
const INK = '#10223a';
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

// Dónde empiezan el código y el nombre en las listas del final.
const CODE = M + 28;
const NAME = M + 68;
const TITLE = { size: 20, font: 'serif' } as const;
const BODY = { size: 12.5 };
const LINE = 14.5;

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

// Parte los grupos que no caben en `limit` de alto (una carrera con muchas electivas, por ejemplo).
function splitGroups(groups: SemesterGroup[], limit: number, heightOf: (s: Subject) => number) {
  const parts: { label: string; subjects: Subject[]; semester: boolean }[] = [];
  for (const group of groups) {
    const semester = /^semestre/i.test(group.label);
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

export function pensumPdf(
  content: SiteContent,
  career: Career,
  { done, pick }: Progress,
  sheet: Sheet = 'vertical',
): Uint8Array<ArrayBuffer> {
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

  // Franja de arriba: carrera, lapso y avance. En horizontal es más baja para que quepan diez semestres en la primera hoja.
  const top = wide ? { title: 26, first: 22, small: 10.5, mention: 17 } : { title: 34, first: 32, small: 12, mention: 19 };
  const nameWidth = wide ? FULL - 190 : FULL;
  let titleSize = top.title;
  while (titleSize > 20 && wrapText(name, nameWidth, { size: titleSize, font: 'serif' }).length > 1) titleSize -= 2;
  const titleLines = wrapText(name, nameWidth, { size: titleSize, font: 'serif' }).slice(0, 2);
  const mentionLines = mention ? wrapText(mention, nameWidth, { size: top.mention, font: 'serif' }).slice(0, 2) : [];
  const band = (wide ? 52 : 76) + titleLines.length * titleSize * 1.02 + mentionLines.length * (top.mention + 3);
  pdf.box(0, 0, W, band, { fill: NAVY });
  pdf.box(0, band, W, 3, { fill: GOLD });
  pdf.text(content.site.title, M, top.first, { size: top.small, color: '#c9d9f2' });
  pdf.text(`Lapso ${lapso}`, RIGHT, top.first, { size: top.small, color: '#c9d9f2', align: 'right' });
  let y = wide ? 26 : 40;
  for (const words of titleLines) pdf.text(words, M, (y += titleSize * 1.02), { size: titleSize, font: 'serif', color: '#ffffff' });
  for (const words of mentionLines) pdf.text(words, M, (y += top.mention + 3), { size: top.mention, font: 'serif', color: '#ffffff' });
  pdf.text(`Pensum ${career.id}, con el avance al ${formatDate(caracasToday())}`, M, y + (wide ? 16 : 21), {
    size: wide ? 11 : 13,
    color: '#dfe9f8',
  });

  const total = career.totalUC > 0 ? `${approved} de ${career.totalUC} U.C.` : `${approved} U.C.`;
  const percent = career.totalUC > 0 ? `${Math.round(part * 100)} %` : '';
  const thick = wide ? 6 : 9;
  if (wide) {
    pdf.text(total, RIGHT, 50, { size: 22, font: 'serif', color: '#ffffff', align: 'right' });
    pdf.text(['aprobadas', percent].filter(Boolean).join(', '), RIGHT, 68, { size: 11, color: '#dfe9f8', align: 'right' });
    y = band + 11;
  } else {
    y = band + 36;
    pdf.text(`${total} aprobadas`, M, y, TITLE);
    if (percent) pdf.text(percent, RIGHT, y, { ...TITLE, color: LOOK.done.mark, align: 'right' });
    y += 10;
  }
  pdf.box(M, y, FULL, thick, { fill: '#e2e8f0', radius: thick / 2 });
  if (part > 0) pdf.box(M, y, Math.max(thick, FULL * part), thick, { fill: LOOK.done.mark, radius: thick / 2 });
  y += wide ? 21 : 30;
  let x = M;
  for (const state of STATES) {
    const words = `${count[state]} ${count[state] === 1 ? LOOK[state].one : LOOK[state].many}`;
    const style = wide ? { size: 10.5 } : BODY;
    mark(state, x + 6.5, y - 4.3);
    pdf.text(words, x + 19, y, style);
    x += 19 + textWidth(words, style) + 24;
  }
  y += wide ? 16 : 22;

  const nextPage = () => {
    pdf.addPage();
    pdf.text(fitText(career.name.replace(/\s*\|\s*/, ', '), FULL - 90, { size: 11, font: 'bold' }), M, 32, {
      size: 11,
      font: 'bold',
      color: NAVY,
    });
    pdf.text(`Pensum ${career.id}`, RIGHT, 32, { size: 11, color: SOFT, align: 'right' });
    pdf.box(M, 40, FULL, 1.5, { fill: GOLD });
    y = 56;
  };
  const room = (height: number) => {
    if (y + height > BOTTOM) nextPage();
  };

  // Título de un semestre: nombre, U.C. y cuántas lleva.
  type Part = ReturnType<typeof splitGroups>[number];
  const readyOf = (part: Part) => part.subjects.filter(s => done.has(s.code)).length;
  const partTitle = (part: Part, left: number, width: number, size: number, detail: string, allDone: boolean) => {
    const small = { size: wide ? 9 : 10 };
    const free = width - (detail ? textWidth(detail, small) + 6 : 0);
    pdf.text(fitText(part.label, free, { size, font: 'serif' }), left, y + size - 2, { size, font: 'serif', color: NAVY });
    pdf.text(detail, left + width, y + size - 2, { ...small, color: allDone ? LOOK.done.mark : SOFT, align: 'right' });
    pdf.box(left, y + size + 3, width, 1.3, { fill: NAVY });
  };

  // Horizontal: cinco columnas, una por semestre, y cada asignatura en su recuadro.
  const drawColumns = () => {
    const GAP = 9;
    const COLS = 5;
    const COL = (FULL - GAP * (COLS - 1)) / COLS;
    const NAMES = { size: 9.2 };
    // La prelación va al lado de las U.C. si cabe; si no, en su propia línea.
    const cornerOf = (s: Subject) => {
      const words = s.prereq ? `Pide ${prereqText(s.prereq)}, ${s.uc} U.C.` : `${s.uc} U.C.`;
      return !s.prereq || textWidth(words, { size: 8 }) <= COL - 50 ? words : '';
    };
    const tallOf = (s: Subject) => 20 + wrapText(nameText(s.name), COL - 14, NAMES).length * 10.4 + (cornerOf(s) ? 0 : 9.5);
    const parts = splitGroups(groups, BOTTOM - 56 - 24, s => tallOf(s) + 3);
    for (let i = 0; i < parts.length; i += COLS) {
      const row = parts.slice(i, i + COLS);
      const height = 21 + Math.max(...row.map(p => p.subjects.reduce((sum, s) => sum + tallOf(s) + 3, 0)));
      room(height);
      row.forEach((part, col) => {
        const left = M + col * (COL + GAP);
        const ready = readyOf(part);
        const all = ready === part.subjects.length;
        partTitle(part, left, COL, 13, part.semester ? `${ready} de ${part.subjects.length}` : '', all);
        let at = y + 20;
        for (const s of part.subjects) {
          const { fill, ink } = LOOK[stateOf(s.code)];
          const tall = tallOf(s);
          const corner = cornerOf(s);
          pdf.box(left, at, COL, tall, { fill, radius: 2 });
          mark(stateOf(s.code), left + 11, at + 9.5, 4.6);
          pdf.text(s.code, left + 19, at + 13, { size: 10.5, font: 'bold', color: ink });
          pdf.text(corner || `${s.uc} U.C.`, left + COL - 6, at + 12.6, { size: 8, color: ink, align: 'right' });
          let line = at + 13;
          for (const words of wrapText(nameText(s.name), COL - 14, NAMES))
            pdf.text(words, left + 7, (line += 10.4), { ...NAMES, color: ink });
          if (!corner)
            pdf.text(fitText(`Pide ${prereqText(s.prereq!)}`, COL - 12, { size: 7.8 }), left + 7, line + 9.6, { size: 7.8, color: ink });
          at += tall + 3;
        }
      });
      y += height + 13;
    }
  };

  // Vertical: dos semestres por fila, cada uno con su lista. Lo demás (electivas, egreso) va en la columna más corta.
  const drawPairs = () => {
    const GAP = 16;
    const COL = (FULL - GAP) / 2;
    const NAMES = { size: 10.5 };
    const namesOf = (s: Subject) => wrapText(nameText(s.name), COL - 72, NAMES);
    const tallOf = (s: Subject) => 8 + namesOf(s).length * 12 + (s.prereq ? 11 : 0);
    const parts = splitGroups(groups, BOTTOM - 56 - 30, s => tallOf(s) + 1.5);
    const heightOf = (part: Part) => 24 + part.subjects.reduce((sum, s) => sum + tallOf(s) + 1.5, 0);
    const draw = (part: Part, col: number) => {
      const left = M + col * (COL + GAP);
      const ready = readyOf(part);
      const credits = part.semester ? `${part.subjects.reduce((sum, s) => sum + s.uc, 0)} U.C.` : '';
      const detail = [credits, ready ? `${ready} de ${part.subjects.length}` : ''].filter(Boolean).join(', ');
      partTitle(part, left, COL, 16, detail, ready === part.subjects.length);
      let at = y + 22.5;
      for (const s of part.subjects) {
        const { fill, ink } = LOOK[stateOf(s.code)];
        const names = namesOf(s);
        const line = at + 13;
        pdf.box(left, at, COL, tallOf(s), { fill });
        mark(stateOf(s.code), left + 10, line - 3.7, 5);
        pdf.text(s.code, left + 20, line, { ...NAMES, font: 'bold', color: ink });
        names.forEach((words, l) => pdf.text(words, left + 46, line + l * 12, { ...NAMES, color: ink }));
        pdf.text(String(s.uc), left + COL - 12, line, { ...NAMES, font: 'bold', color: ink, align: 'center' });
        if (s.prereq)
          pdf.text(fitText(`Pide ${prereqText(s.prereq)}`, COL - 52, { size: 9 }), left + 46, line + names.length * 12 - 1, {
            size: 9,
            color: ink,
          });
        at += tallOf(s) + 1.5;
      }
      return y + heightOf(part) + 12;
    };
    const semesters = parts.filter(p => p.semester);
    for (let i = 0; i < semesters.length; i += 2) {
      const pair = semesters.slice(i, i + 2);
      room(Math.max(...pair.map(heightOf)));
      y = Math.max(...pair.map(draw));
    }
    let ends = [y, y];
    for (const part of parts.filter(p => !p.semester)) {
      const tall = heightOf(part);
      let col = ends[0] <= ends[1] ? 0 : 1;
      if (ends[col] + tall > BOTTOM) {
        nextPage();
        ends = [y, y];
        col = 0;
      }
      y = ends[col];
      ends[col] = draw(part, col);
    }
    y = Math.max(...ends);
    // Hueco que queda en la columna corta: ahí va el total si no cabe debajo.
    const short = ends[0] < ends[1] ? 0 : 1;
    return { left: M + short * (COL + GAP), top: ends[short], width: COL };
  };

  let gap: ReturnType<typeof drawPairs> | undefined;
  if (wide) drawColumns();
  else gap = drawPairs();

  // Al final, como en el pensum de la universidad: total de la carrera y máximo por semestre.
  if (career.totalUC > 0 || career.maxUC > 0) {
    const outside = [...entries].filter(([c, e]) => free.has(c) && e.subject.uc > 0).map(([c]) => c);
    const facts = [
      career.totalUC > 0 ? `Total de la carrera: ${career.totalUC} U.C.` : '',
      career.maxUC > 0 ? `Máximo por semestre: ${career.maxUC} U.C.` : '',
    ].filter(Boolean);
    const note =
      career.maxUC > 0 && outside.length > 0
        ? `${outside.length > 1 ? 'No cuentan' : 'No cuenta'} para el máximo: ${outside.sort(byCode).join(', ')}.`
        : '';
    const small = { size: 11.5 };
    const strong = { ...BODY, font: 'bold', color: NAVY } as const;
    const extra = note ? wrapText(note, FULL, small) : [];
    const height = 24 + extra.length * 15;
    const narrow = gap && note ? wrapText(note, gap.width, small) : [];
    if (gap && y + height > BOTTOM && gap.top + facts.length * 16 + narrow.length * 15 + 8 <= BOTTOM) {
      facts.forEach((words, l) => pdf.text(words, gap.left, gap.top + 12 + l * 16, strong));
      narrow.forEach((words, l) => pdf.text(words, gap.left, gap.top + 12 + facts.length * 16 + l * 15, { ...small, color: SOFT }));
      y = BOTTOM;
    } else {
      room(height);
      pdf.text(facts.join('   '), M, y + 12, strong);
      extra.forEach((words, l) => pdf.text(words, M, y + 29 + l * 15, { ...small, color: SOFT }));
      y += height + 20;
    }
  }

  const advisorOf = (s: Subject) => {
    const found = subjectAdvisor(content, s.advisor);
    return {
      name: found ? `${found.person.name}${found.central ? ' (nivel central)' : ''}` : 'Sin asesor publicado',
      email: found?.person.email ?? '',
    };
  };
  const drawEmail = (email: string, right: number, line: number, width: number) => {
    if (!email) return;
    const style = { size: 11.5 };
    const shown = fitText(email, width, style);
    const w = textWidth(shown, style);
    pdf.text(shown, right, line, { ...style, color: LINK, align: 'right' });
    pdf.link(`mailto:${email}`, right - w - 4, line - 14, w + 8, 20);
  };
  const heading = (title: string, detail: string) => {
    pdf.text(title, M, y + 17, { size: 22, font: 'serif', color: NAVY });
    pdf.text(detail, M, y + 34, { size: 12, color: SOFT });
    pdf.box(M, y + 42, FULL, 1.5, { fill: NAVY });
    y += 44;
  };

  // Lo que piensa inscribir, con quien da cada una.
  const load = [...entries].filter(([c]) => picked.has(c));
  if (load.length > 0) {
    const nameWidth = RIGHT - 60 - NAME;
    const heightOf = (s: Subject) => 30 + wrapText(nameText(s.name), nameWidth, { ...BODY, font: 'bold' }).length * LINE;
    room(Math.min(BOTTOM - 60, 44 + 30 + load.reduce((sum, [, e]) => sum + heightOf(e.subject), 0)));
    heading('Carga académica', `Lo que vas a inscribir, con los asesores del lapso ${lapso}.`);
    let credits = 0;
    for (const [c, { subject: s }] of load) {
      const tall = heightOf(s);
      room(tall);
      const who = advisorOf(s);
      const extra = free.has(c) && s.uc > 0;
      if (!free.has(c)) credits += s.uc;
      let line = y + 18;
      mark('pick', M + 14, line - 4.3);
      pdf.text(c, CODE, line, { ...BODY, font: 'bold' });
      pdf.text(`${s.uc} U.C.${extra ? ' *' : ''}`, RIGHT, line, { ...BODY, font: 'bold', align: 'right' });
      wrapText(nameText(s.name), nameWidth, { ...BODY, font: 'bold' }).forEach((words, l) =>
        pdf.text(words, NAME, (line = y + 18 + l * LINE), { ...BODY, font: 'bold' }),
      );
      line += 16;
      const mail = who.email ? Math.min(250, textWidth(who.email, { size: 11.5 })) : 0;
      pdf.text(fitText(who.name, RIGHT - NAME - mail - 12, { size: 12 }), NAME, line, { size: 12, color: SOFT });
      drawEmail(who.email, RIGHT, line, 250);
      y += tall;
      pdf.line([[M, y], [RIGHT, y]], RULE, 0.6); // prettier-ignore
    }
    room(28);
    pdf.text('Total', NAME, y + 19, { ...BODY, font: 'bold' });
    pdf.text(`${credits} U.C.`, RIGHT, y + 19, { ...BODY, font: 'bold', align: 'right' });
    if (load.some(([c, e]) => free.has(c) && e.subject.uc > 0))
      pdf.text('* No cuenta para el máximo de U.C.', NAME + 44, y + 19, { size: 11, color: SOFT });
    y += 44;
  }

  // De lo que va a inscribir, lo que ya puede ir haciendo. Lo mismo que sale en "Para adelantar".
  const ready = load.filter(([, e]) => e.subject.inPlan);
  const rest = load.filter(([, e]) => !e.subject.inPlan);
  if (ready.length > 0) {
    const small = { size: 11.5 };
    const nameWidth = RIGHT - 100 - NAME;
    const items = ready.map(([code, { subject: s }]) => {
      const wait = worksToPublish(s);
      return {
        code,
        plan: s.plan,
        names: wrapText(nameText(s.name), nameWidth, { ...BODY, font: 'bold' }),
        lines: [
          { text: `${workInPlan(s)} ya está en el plan de curso.`, color: LOOK.done.ink },
          ...(wait.count > 0
            ? [{ text: `${wait.text}: ${wait.count > 1 ? 'los publican' : 'lo publican'} según el cronograma.`, color: SOFT }]
            : []),
          ...(s.note ? wrapText(s.note, RIGHT - NAME, small).map(text => ({ text, color: SOFT })) : []),
        ],
      };
    });
    const tallOf = (item: (typeof items)[number]) => 14 + item.names.length * LINE + item.lines.length * 15;
    room(Math.min(BOTTOM - 60, 44 + items.reduce((sum, item) => sum + tallOf(item), 0)));
    heading('Para adelantar', 'De lo que vas a inscribir. Se entrega igual en la fecha del cronograma.');
    for (const item of items) {
      room(Math.min(tallOf(item), BOTTOM - 60));
      mark('pick', M + 14, y + 13.7);
      pdf.text(item.code, CODE, y + 18, { ...BODY, font: 'bold' });
      item.names.forEach((words, l) => pdf.text(words, NAME, y + 18 + l * LINE, { ...BODY, font: 'bold' }));
      if (item.plan) {
        const words = 'Plan de curso';
        const w = textWidth(words, small);
        pdf.text(words, RIGHT, y + 18, { ...small, color: LINK, align: 'right' });
        pdf.link(planViewUrl(item.plan), RIGHT - w - 4, y + 4, w + 8, 20);
      }
      y += 5 + item.names.length * LINE;
      for (const { text, color } of item.lines) {
        room(15);
        pdf.text(text, NAME, y + 14, { ...small, color });
        y += 15;
      }
      y += 9;
      pdf.line([[M, y], [RIGHT, y]], RULE, 0.6); // prettier-ignore
    }
    if (rest.length > 0) {
      const list = rest.map(([c, e]) => `${c}\u00a0${nameText(e.subject.name)}`).join(', ');
      const words = wrapText(`${rest.length > 1 ? 'Estas esperan' : 'Esta espera'} por el cronograma: ${list}.`, FULL, small);
      room(8 + words.length * 15);
      words.forEach((line, l) => pdf.text(line, M, y + 19 + l * 15, { ...small, color: SOFT }));
      y += 8 + words.length * 15;
    }
    y += 26;
  } else if (load.length > 0) {
    room(40);
    pdf.text('De lo que vas a inscribir todavía no hay nada para adelantar.', M, y, { size: 12, color: SOFT });
    y += 30;
  }

  // Todos los asesores de la carrera, cada uno con sus asignaturas.
  const teams = new Map<string, { name: string; email: string; codes: string[] }>();
  for (const [code, { subject }] of entries) {
    const who = advisorOf(subject);
    const key = subject.advisor && who.email ? subject.advisor : who.name;
    const team = teams.get(key) ?? { ...who, codes: [] };
    team.codes.push(code);
    teams.set(key, team);
  }
  const rows = [...teams.values()]
    .sort((a, b) => Number(a.name.startsWith('Sin ')) - Number(b.name.startsWith('Sin ')) || a.name.localeCompare(b.name, 'es'))
    .map(t => ({
      ...t,
      lines: wrapText(t.codes.sort(byCode).map(c => `${c}\u00a0${nameText(entries.get(c)!.subject.name)}`).join(', '), FULL, { size: 11.5 }), // prettier-ignore
    }));
  if (rows.length > 0) {
    room(150);
    heading(`Asesores del lapso ${lapso}`, 'Son los de este lapso. Para el siguiente pueden cambiar.');
    // Si por poco no caben en la hoja, se juntan más para que no quede uno solo en la siguiente.
    const size = rows.reduce((sum, row) => sum + 20 + row.lines.length * 14, 0);
    const pad = y + size + rows.length * 12 > BOTTOM && y + size + rows.length * 7 <= BOTTOM ? 7 : 12;
    for (const row of rows) {
      const tall = 20 + pad + row.lines.length * 14;
      room(Math.min(tall, BOTTOM - 60));
      const mail = row.email ? Math.min(270, textWidth(row.email, { size: 11.5 })) : 0;
      pdf.text(fitText(row.name, FULL - mail - 12, { ...BODY, font: 'bold' }), M, y + 18, { ...BODY, font: 'bold' });
      drawEmail(row.email, RIGHT, y + 18, 270);
      y += 20;
      for (const words of row.lines) {
        room(14);
        pdf.text(words, M, y + 13, { size: 11.5, color: SOFT });
        y += 14;
      }
      y += pad;
      pdf.line([[M, y], [RIGHT, y]], RULE, 0.6); // prettier-ignore
    }
  }

  // Pie de página, cuando ya se sabe cuántas son.
  const small = { size: 9, color: SOFT };
  const notice = wrapText(
    `Lo aprobado lo marcó el estudiante, no es un récord académico. ${content.site.disclaimer}`,
    FULL - 80,
    small,
  ).slice(0, 2);
  for (let i = 0; i < pdf.pageCount; i++) {
    pdf.goTo(i);
    pdf.line([[M, H - 50], [RIGHT, H - 50]], RULE); // prettier-ignore
    notice.forEach((words, l) => pdf.text(words, M, H - 36 + l * 11, small));
    pdf.text(`${i + 1} de ${pdf.pageCount}`, RIGHT, H - 36, { size: 11, color: SOFT, align: 'right' });
  }
  return pdf.toBytes();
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
