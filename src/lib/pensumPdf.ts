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
  type SiteContent,
  type Subject,
} from '../../shared/content';
import { careerEntries, freeCodes } from '../../shared/enroll';
import { formatDate } from './dates';
import { Pdf, fitText, textWidth, wrapText } from './pdf';

// Carta vertical y letra grande: el ancho de la hoja es el de la pantalla del teléfono y ahí también se tiene que leer.
const W = 612;
const H = 792;
const M = 36;
const RIGHT = W - M;
const FULL = W - M * 2;
const BOTTOM = H - 58; // debajo va el pie de página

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

// Columnas del pensum.
const CODE = M + 28;
const NAME = M + 68;
const UC = M + 398;
const PREREQ = M + 422;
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

export function pensumPdf(content: SiteContent, career: Career, { done, pick }: Progress): Uint8Array<ArrayBuffer> {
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

  // Portada: carrera, avance y el pensum completo por códigos.
  let titleSize = 34;
  while (titleSize > 22 && wrapText(name, FULL, { size: titleSize, font: 'serif' }).length > 1) titleSize -= 2;
  const titleLines = wrapText(name, FULL, { size: titleSize, font: 'serif' }).slice(0, 2);
  const mentionLines = mention ? wrapText(mention, FULL, { size: 19, font: 'serif' }).slice(0, 2) : [];
  const band = 76 + titleLines.length * titleSize * 1.02 + mentionLines.length * 22;
  pdf.box(0, 0, W, band, { fill: NAVY });
  pdf.box(0, band, W, 3, { fill: GOLD });
  pdf.text(content.site.title, M, 32, { size: 12, color: '#c9d9f2' });
  pdf.text(`Lapso ${lapso}`, RIGHT, 32, { size: 12, color: '#c9d9f2', align: 'right' });
  let y = 40;
  for (const words of titleLines) pdf.text(words, M, (y += titleSize * 1.02), { size: titleSize, font: 'serif', color: '#ffffff' });
  for (const words of mentionLines) pdf.text(words, M, (y += 22), { size: 19, font: 'serif', color: '#ffffff' });
  pdf.text(`Pensum ${career.id}, con el avance al ${formatDate(caracasToday())}`, M, y + 21, { size: 13, color: '#dfe9f8' });

  y = band + 36;
  pdf.text(career.totalUC > 0 ? `${approved} de ${career.totalUC} U.C. aprobadas` : `${approved} U.C. aprobadas`, M, y, TITLE);
  if (career.totalUC > 0) pdf.text(`${Math.round(part * 100)} %`, RIGHT, y, { ...TITLE, color: LOOK.done.mark, align: 'right' });
  pdf.box(M, y + 10, FULL, 9, { fill: '#e2e8f0', radius: 4.5 });
  if (part > 0) pdf.box(M, y + 10, Math.max(9, FULL * part), 9, { fill: LOOK.done.mark, radius: 4.5 });
  y += 40;
  let x = M;
  for (const state of STATES) {
    const words = `${count[state]} ${count[state] === 1 ? LOOK[state].one : LOOK[state].many}`;
    mark(state, x + 6.5, y - 4.3);
    pdf.text(words, x + 19, y, BODY);
    x += 19 + textWidth(words, BODY) + 26;
  }
  y += 22;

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

  const [chipLeft, chipW, chipH] = [M + 157, 38.5, 20];
  const perRow = Math.floor((RIGHT - 44 - chipLeft + 3) / (chipW + 3));
  const rowsOf = (s: (typeof groups)[number]) => Math.ceil(s.subjects.length / perRow);
  const lines = groups.reduce((sum, s) => sum + rowsOf(s), 0);
  // Se estira o se aprieta un poco para llenar la portada.
  const step = Math.min(40, Math.max(24, (BOTTOM - y) / Math.max(1, lines)));
  const index: { page: number; top: number; height: number }[] = [];
  for (const s of groups) {
    const height = rowsOf(s) * step;
    room(Math.min(height, BOTTOM - 60));
    index.push({ page: pdf.page, top: y, height });
    pdf.line([[M, y], [RIGHT, y]], RULE, 0.6); // prettier-ignore
    const middle = y + step / 2;
    const ready = s.subjects.filter(z => done.has(z.code)).length;
    const all = ready === s.subjects.length;
    pdf.text(fitText(s.label, chipLeft - M - 8, { size: 13, font: 'bold' }), M, middle + 4.6, { size: 13, font: 'bold', color: NAVY });
    pdf.text(`${ready} de ${s.subjects.length}`, RIGHT, middle + 4.4, {
      size: 12,
      font: all ? 'bold' : 'text',
      color: all ? LOOK.done.mark : SOFT,
      align: 'right',
    });
    s.subjects.forEach((z, i) => {
      if (i && i % perRow === 0) {
        y += step;
        if (y + step > BOTTOM) nextPage();
      }
      const { fill, mark: edge, ink } = LOOK[stateOf(z.code)];
      const left = chipLeft + (i % perRow) * (chipW + 3);
      const top = y + (step - chipH) / 2;
      pdf.box(left, top, chipW, chipH, { fill, stroke: stateOf(z.code) === 'later' ? RULE : edge, radius: 3 });
      pdf.text(z.code, left + chipW / 2, top + 14.4, { size: 12.5, font: 'bold', color: ink, align: 'center' });
    });
    y += step;
  }

  // El pensum, semestre por semestre.
  const layout = (s: Subject) => {
    const names = wrapText(nameText(s.name), UC - 16 - NAME, BODY);
    const needs = s.prereq ? wrapText(prereqText(s.prereq), RIGHT - 8 - PREREQ, { size: 11.5 }) : [];
    return { names, needs, height: 9 + Math.max(names.length, needs.length) * LINE };
  };
  const sectionTop = (label: string, detail: string) => {
    const shown = fitText(label, UC - 32 - M - textWidth(detail, { size: 11.5 }), TITLE);
    pdf.text(shown, M, y + 17, { ...TITLE, color: NAVY });
    pdf.text(detail, M + textWidth(shown, TITLE) + 10, y + 17, { size: 11.5, color: SOFT });
    pdf.text('U.C.', UC, y + 17, { size: 11, font: 'bold', color: SOFT, align: 'center' });
    pdf.text('Prelación', PREREQ, y + 17, { size: 11, font: 'bold', color: SOFT });
    pdf.box(M, y + 23, FULL, 1.5, { fill: NAVY });
    y += 26;
  };
  nextPage();
  groups.forEach((s, g) => {
    const rows = s.subjects.map(layout);
    const total = 26 + rows.reduce((sum, r) => sum + r.height + 1.5, 0);
    room(Math.min(total, BOTTOM - 60));
    const { page, top, height } = index[g];
    const [here, at] = [pdf.page, y];
    pdf.goTo(page);
    pdf.jump(here, Math.max(0, at - 12), M, top, FULL, height);
    pdf.goTo(here);
    const ready = s.subjects.filter(z => done.has(z.code)).length;
    const credits = /^semestre/i.test(s.label) ? `${s.subjects.reduce((sum, z) => sum + z.uc, 0)} U.C.` : '';
    const detail = [credits, ready ? `${ready} de ${s.subjects.length} aprobadas` : ''].filter(Boolean).join(', ');
    sectionTop(s.label, detail);
    s.subjects.forEach((z, i) => {
      const { names, needs, height: tall } = rows[i];
      if (y + tall > BOTTOM) {
        nextPage();
        sectionTop(s.label, 'sigue');
      }
      const state = stateOf(z.code);
      const { fill, ink } = LOOK[state];
      const line = y + 16;
      pdf.box(M, y, FULL, tall, { fill });
      mark(state, M + 14, line - 4.3);
      pdf.text(z.code, CODE, line, { ...BODY, font: 'bold', color: ink });
      names.forEach((words, l) => pdf.text(words, NAME, line + l * LINE, { ...BODY, color: ink }));
      pdf.text(String(z.uc), UC, line, { ...BODY, color: ink, align: 'center' });
      needs.forEach((words, l) => pdf.text(words, PREREQ, line + l * LINE, { size: 11.5, color: ink }));
      y += tall + 1.5;
    });
    y += 16;
  });

  // Al final, como en el pensum de la universidad: total de la carrera y máximo por semestre.
  if (career.totalUC > 0 || career.maxUC > 0) {
    const outside = [...entries].filter(([c, e]) => free.has(c) && e.subject.uc > 0).map(([c]) => c);
    const facts = [
      career.totalUC > 0 ? `Total de la carrera: ${career.totalUC} U.C.` : '',
      career.maxUC > 0 ? `Máximo por semestre: ${career.maxUC} U.C.` : '',
    ].filter(Boolean);
    const extra =
      career.maxUC > 0 && outside.length > 0
        ? wrapText(`${outside.length > 1 ? 'No cuentan' : 'No cuenta'} para el máximo: ${outside.sort(byCode).join(', ')}.`, FULL, {
            size: 11.5,
          })
        : [];
    room(24 + extra.length * 15 + 20);
    pdf.text(facts.join('   '), M, y + 12, { ...BODY, font: 'bold', color: NAVY });
    extra.forEach((words, l) => pdf.text(words, M, y + 29 + l * 15, { size: 11.5, color: SOFT }));
    y += 24 + extra.length * 15 + 20;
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

export function downloadPensum(content: SiteContent, career: Career, progress: Progress) {
  const url = URL.createObjectURL(new Blob([pensumPdf(content, career, progress)], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `pensum-${career.id}-${caracasToday()}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  // Algunos teléfonos tardan en leer el archivo: se suelta después.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
