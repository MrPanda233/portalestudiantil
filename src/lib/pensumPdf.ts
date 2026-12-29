// El PDF de "¿Qué puedo inscribir?": el pensum completo con lo aprobado en verde, lo que se piensa inscribir
// y los asesores del lapso en curso. Se arma en el equipo del estudiante, no se envía nada.
import { byCode, caracasToday, subjectAdvisor, type Career, type SiteContent, type Subject } from '../../shared/content';
import { careerEntries, freeCodes } from '../../shared/enroll';
import { formatDate } from './dates';
import { Pdf, fitText, textWidth, wrapText } from './pdf';

const W = 792; // carta horizontal
const H = 612;
const M = 32;
const FULL = W - M * 2;
const BOTTOM = H - 42; // debajo va el pie de página
const COLS = 5;
const LONGEST = 9;
const GAP = 12;
const COL = (FULL - GAP * (COLS - 1)) / COLS;

const INK = '#10223a';
const SOFT = '#475569';
const RULE = '#cbd5e1';
const BRAND = '#0d47a1';

type State = 'done' | 'pick' | 'later';
const LOOK: Record<State, { fill: string; stroke: string; ink: string; soft: string; label: string }> = {
  done: { fill: '#bbf7d0', stroke: '#16a34a', ink: '#14532d', soft: '#166534', label: 'Aprobada' },
  pick: { fill: '#dbeafe', stroke: '#1565c0', ink: '#0d3b80', soft: '#1e4e94', label: 'Por inscribir' },
  later: { fill: '#f1f5f9', stroke: '#cbd5e1', ink: '#334155', soft: '#526075', label: 'Pendiente' },
};

const NAME = { size: 7.4, bold: true };
const NAME_LINE = 8.4;

// Se escribe igual en todas, aunque en el panel esté "75UC" o "75 UC".
const prereqText = (text: string) =>
  text
    .replace(/(\d)\s*u\.?\s*c\b\.?/gi, '$1 U.C.')
    .replace(/ (O|U|Y) /g, w => w.toLowerCase())
    .replace(/\s+/g, ' ');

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
  const pdf = new Pdf(W, H, `Pensum y avance: ${career.name} (${career.id})`);

  const check = (x: number, y: number, color: string) =>
    pdf.line([[x, y - 2.6], [x + 2, y - 0.6], [x + 5.6, y - 5.4]], color, 1.3); // prettier-ignore

  let approved = 0;
  const count: Record<State, number> = { done: 0, pick: 0, later: 0 };
  for (const [code, { subject }] of entries) {
    count[stateOf(code)]++;
    if (done.has(code)) approved += subject.uc;
  }
  const part = career.totalUC > 0 ? Math.min(1, approved / career.totalUC) : 0;

  // Encabezado de la primera página.
  pdf.box(0, 0, W, 60, { fill: BRAND });
  const title = { size: Math.min(18, Math.max(12, (18 * 500) / textWidth(career.name, { size: 18, bold: true }))), bold: true };
  pdf.text(fitText(career.name, 501, title), M, 29, { ...title, color: '#ffffff' });
  pdf.text(`Código ${career.id}. Pensum y avance al ${formatDate(caracasToday())}`, M, 46, { size: 9.5, color: '#dbeafe' });
  pdf.text(career.totalUC > 0 ? `${approved} de ${career.totalUC} U.C.` : `${approved} U.C.`, W - M, 29, { size: 18, bold: true, color: '#ffffff', align: 'right' }); // prettier-ignore
  pdf.text(career.totalUC > 0 ? `aprobadas (${Math.round(part * 100)} %)` : 'aprobadas', W - M, 46, { size: 9.5, color: '#dbeafe', align: 'right' }); // prettier-ignore

  pdf.box(M, 70, FULL, 6, { fill: '#e2e8f0', radius: 3 });
  if (part > 0) pdf.box(M, 70, Math.max(6, FULL * part), 6, { fill: '#16a34a', radius: 3 });

  let x = M;
  for (const state of ['done', 'pick', 'later'] as const) {
    const { fill, stroke, label } = LOOK[state];
    const words = `${label}: ${count[state]}`;
    pdf.box(x, 84, 11, 9, { fill, stroke, radius: 2 });
    if (state === 'done') check(x + 2.7, 91.4, stroke);
    pdf.text(words, x + 16, 91.5, { size: 8.5 });
    x += 16 + textWidth(words, { size: 8.5 }) + 18;
  }

  let y = 104;
  const nextPage = () => {
    pdf.addPage();
    pdf.text(`${career.name} (${career.id})`, M, 30, { size: 9.5, bold: true, color: BRAND });
    pdf.line([[M, 37], [W - M, 37]], RULE); // prettier-ignore
    y = 48;
  };
  const room = (height: number) => {
    if (y + height > BOTTOM) nextPage();
  };

  // Pensum: una columna por semestre.
  const cellHeight = (s: Subject) => 4 + 8.5 + wrapText(s.name, COL - 12, NAME).length * NAME_LINE + (s.prereq ? 7.6 : 0) + 3.6;
  const drawCell = (s: Subject, left: number, top: number, height: number) => {
    const state = stateOf(s.code);
    const { fill, stroke, ink, soft } = LOOK[state];
    pdf.box(left, top, COL, height, { fill, stroke, radius: 4 });
    let line = top + 11;
    pdf.text(s.code, left + 6, line, { size: 8.6, bold: true, color: ink });
    if (state === 'done') check(left + 6 + textWidth(s.code, { size: 8.6, bold: true }) + 4, line, stroke);
    pdf.text(s.uc ? `${s.uc} U.C.` : 'Sin U.C.', left + COL - 6, line, { size: 7, color: soft, align: 'right' });
    for (const words of wrapText(s.name, COL - 12, NAME)) pdf.text(words, left + 6, (line += NAME_LINE), { ...NAME, color: ink });
    if (s.prereq) {
      const size = 6.4;
      pdf.text(fitText(`Pide: ${prereqText(s.prereq)}`, COL - 12, { size }), left + 6, line + 7.8, { size, color: soft });
    }
  };

  // Una lista muy larga (las electivas) sigue en otra columna para que quepa en la hoja.
  const groups = career.semesters.flatMap(s =>
    Array.from({ length: Math.ceil(s.subjects.length / LONGEST) }, (_, i) => ({
      label: i ? `${s.label} (sigue)` : s.label,
      subjects: s.subjects.slice(i * LONGEST, (i + 1) * LONGEST),
    })),
  );
  const bands = Array.from({ length: Math.ceil(groups.length / COLS) }, (_, i) => groups.slice(i * COLS, (i + 1) * COLS));
  const plan = (band: typeof groups, even: boolean) => {
    const rows = Math.max(...band.map(s => s.subjects.length));
    const tallest = Array.from({ length: rows }, (_, i) => Math.max(...band.map(s => (s.subjects[i] ? cellHeight(s.subjects[i]) : 0))));
    const columns = band.map(s => s.subjects.map((z, i) => (even ? tallest[i] : cellHeight(z))));
    return { columns, height: 13 + Math.max(...columns.map(c => c.reduce((sum, h) => sum + h + 3.5, 0))) };
  };
  // Los primeros diez semestres van en una sola hoja: si emparejados no caben, cada casilla queda con su alto.
  const even = y + bands.slice(0, 2).reduce((sum, b) => sum + plan(b, true).height + 8, -8) <= BOTTOM;
  bands.forEach((band, i) => {
    const { columns, height } = plan(band, even || i > 1);
    room(height);
    band.forEach((s, col) => {
      const left = M + col * (COL + GAP);
      const ready = s.subjects.filter(z => done.has(z.code)).length;
      const full = ready === s.subjects.length;
      pdf.text(fitText(s.label, COL - 34, { size: 9, bold: true }), left, y + 8, { size: 9, bold: true, color: BRAND });
      pdf.text(`${ready} de ${s.subjects.length}`, left + COL, y + 8, {
        size: 7.5,
        bold: full,
        color: full ? LOOK.done.soft : SOFT,
        align: 'right',
      });
      let top = y + 13;
      s.subjects.forEach((z, row) => {
        drawCell(z, left, top, columns[col][row]);
        top += columns[col][row] + 3.5;
      });
    });
    y += height + 8;
  });

  const advisorOf = (s: Subject) => {
    const found = subjectAdvisor(content, s.advisor);
    return {
      name: found ? `${found.person.name}${found.central ? ' (nivel central)' : ''}` : 'Sin asesor publicado',
      email: found?.person.email ?? '',
    };
  };
  const drawEmail = (email: string, left: number, line: number, width: number) => {
    const style = { size: 8 };
    const shown = fitText(email, width, style);
    pdf.text(shown, left, line, { ...style, color: '#1565c0' });
    if (email) pdf.link(`mailto:${email}`, left, line - 8, textWidth(shown, style), 11);
  };
  const heading = (title: string, detail: string) => {
    pdf.text(title, M, y + 13, { size: 13, bold: true, color: INK });
    pdf.text(detail, M, y + 26, { size: 8.5, color: SOFT });
    y += 34;
  };
  const columns = (names: [string, number][]) => {
    pdf.box(M, y, FULL, 16, { fill: '#e2e8f0', radius: 3 });
    for (const [name, left] of names) pdf.text(name, left, y + 11, { size: 7.8, bold: true, color: SOFT });
    y += 16;
  };

  // Lo que piensa inscribir, con quien da cada una.
  if (pick.length > 0) {
    const [code, name, semester, uc, advisor, email] = [M + 6, M + 46, M + 276, M + 368, M + 424, M + 580];
    const names: [string, number][] = [
      ['Código', code],
      ['Asignatura', name],
      ['Semestre', semester],
      ['U.C.', uc],
      ['Asesor', advisor],
      ['Correo', email],
    ];
    room(58 + (pick.length + 1) * 18);
    y += 4;
    heading('Carga académica', `Asignaturas por inscribir, con los asesores del lapso ${lapso}.`);
    columns(names);
    let load = 0;
    for (const [c, { subject: s, semester: label }] of entries) {
      if (!picked.has(c)) continue;
      if (y + 18 > BOTTOM) {
        nextPage();
        columns(names);
      }
      const who = advisorOf(s);
      const line = y + 12;
      if (!free.has(c)) load += s.uc;
      pdf.text(c, code, line, { size: 8.5, bold: true });
      pdf.text(fitText(s.name, semester - name - 8, { size: 8.5 }), name, line, { size: 8.5 });
      pdf.text(fitText(label, uc - semester - 6, { size: 8 }), semester, line, { size: 8, color: SOFT });
      pdf.text(`${s.uc}${free.has(c) && s.uc ? ' *' : ''}`, uc, line, { size: 8.5 });
      pdf.text(fitText(who.name, email - advisor - 8, { size: 8.5 }), advisor, line, { size: 8.5 });
      drawEmail(who.email, email, line, W - M - email);
      y += 18;
      pdf.line([[M, y], [W - M, y]], RULE, 0.4); // prettier-ignore
    }
    room(18);
    pdf.text('Total', name, y + 12, { size: 8.5, bold: true });
    pdf.text(`${load} U.C.`, uc, y + 12, { size: 8.5, bold: true });
    if (pick.some(c => free.has(c) && entries.get(c)?.subject.uc))
      pdf.text('* No cuenta para el máximo de U.C.', advisor, y + 12, { size: 7.5, color: SOFT });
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
  const [who, mail, what] = [M + 6, M + 170, M + 330];
  const names: [string, number][] = [
    ['Asesor', who],
    ['Correo', mail],
    ['Asignaturas', what],
  ];
  const rows = [...teams.values()]
    .sort((a, b) => Number(a.name.startsWith('Sin ')) - Number(b.name.startsWith('Sin ')) || a.name.localeCompare(b.name, 'es'))
    .map(t => ({
      ...t,
      lines: wrapText(t.codes.sort(byCode).map(c => `${c}\u00a0${entries.get(c)!.subject.name}`).join(', '), W - M - what - 6, { size: 8 }), // prettier-ignore
    }));
  if (rows.length > 0) {
    room(50 + 7 + rows[0].lines.length * 10 + 40);
    y += 4;
    heading(`Asesores del lapso ${lapso}`, 'Son los de este lapso. Para el siguiente pueden cambiar.');
    columns(names);
    for (const row of rows) {
      const height = 7 + row.lines.length * 10;
      if (y + height > BOTTOM) {
        nextPage();
        columns(names);
      }
      pdf.text(fitText(row.name, mail - who - 8, { size: 8.5, bold: true }), who, y + 12, { size: 8.5, bold: true });
      drawEmail(row.email, mail, y + 12, what - mail - 8);
      row.lines.forEach((words, i) => pdf.text(words, what, y + 12 + i * 10, { size: 8 }));
      y += height;
      pdf.line([[M, y], [W - M, y]], RULE, 0.4); // prettier-ignore
    }
  }

  // Pie de página, cuando ya se sabe cuántas son.
  const small = { size: 7, color: SOFT };
  const notice = wrapText(
    `Lo aprobado lo marcó el estudiante, no es un récord académico. ${content.site.disclaimer}`,
    FULL - 80,
    small,
  ).slice(0, 2);
  for (let i = 0; i < pdf.pageCount; i++) {
    pdf.goTo(i);
    pdf.line([[M, H - 34], [W - M, H - 34]], RULE); // prettier-ignore
    notice.forEach((words, l) => pdf.text(words, M, H - 24 + l * 9, small));
    pdf.text(`Página ${i + 1} de ${pdf.pageCount}`, W - M, H - 24, { ...small, align: 'right' });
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
