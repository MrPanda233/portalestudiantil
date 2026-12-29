// Lo justo para armar un PDF en el navegador: texto, cajas, rayas y enlaces. Las medidas van en puntos, desde arriba a la izquierda.
// Usa Helvetica, que todo lector de PDF ya trae: así el archivo pesa poco y no hay que cargar una librería.

// Ancho de cada letra (del espacio a la ~), en milésimas del tamaño.
const NORMAL = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278,
  278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556,
  556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333,
  333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611,
  611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
const WIDE: Record<string, number> = {
  '\u00a0': 278,
  í: 278,
  ì: 278,
  ï: 278,
  î: 278,
  '—': 1000,
  '…': 1000,
  '•': 350,
  '·': 278,
  '¿': 611,
  '¡': 333,
  '°': 400,
};

// Signos que en esta codificación tienen otro número que en Unicode.
const SPECIAL: Record<string, number> = {
  '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Ÿ': 159,
}; // prettier-ignore

const encode = (text: string) =>
  [...text.normalize('NFC')]
    .map(ch => {
      const code = SPECIAL[ch] ?? ch.codePointAt(0)!;
      return code < 32 ? ' ' : code < 256 && (code < 127 || code >= 160 || SPECIAL[ch]) ? String.fromCharCode(code) : '';
    })
    .join('')
    .replace(/[\\()]/g, '\\$&');

const n = (v: number) => String(Math.round(v * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map(i => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const unicode = (text: string) =>
  `<FEFF${[...Array(text.length)].map((_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

export interface TextStyle {
  size: number;
  bold?: boolean;
  color?: string;
  align?: 'left' | 'right' | 'center';
}

export function textWidth(text: string, { size, bold }: Pick<TextStyle, 'size' | 'bold'>) {
  const table = bold ? BOLD : NORMAL;
  let total = 0;
  for (const ch of text.normalize('NFC')) total += WIDE[ch] ?? table[ch.normalize('NFD').charCodeAt(0) - 32] ?? 556;
  return (total * size) / 1000;
}

// Recorta con puntos suspensivos lo que no cabe en una línea.
export function fitText(text: string, width: number, style: Pick<TextStyle, 'size' | 'bold'>) {
  if (textWidth(text, style) <= width) return text;
  let cut = text;
  while (cut && textWidth(`${cut}…`, style) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

export function wrapText(text: string, width: number, style: Pick<TextStyle, 'size' | 'bold'>) {
  const lines: string[] = [];
  let line = '';
  // Un número romano no se queda solo al empezar el renglón: "Computación I" va junto.
  const glued = text.replace(/ (?=[IVX]+(?:[ ,]|$))/g, '\u00a0');
  for (const word of glued.split(/ +/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (textWidth(longer, style) <= width) line = longer;
    else {
      if (line) lines.push(line);
      line = fitText(word, width, style);
    }
  }
  if (line) lines.push(line);
  return lines;
}

export class Pdf {
  private pages: { ops: string[]; links: string[] }[] = [];
  private current!: { ops: string[]; links: string[] };

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly title: string,
  ) {
    this.addPage();
  }

  get pageCount() {
    return this.pages.length;
  }

  addPage() {
    this.current = { ops: [], links: [] };
    this.pages.push(this.current);
  }

  goTo(page: number) {
    this.current = this.pages[page];
  }

  // `y` es la línea donde se apoya el texto.
  text(value: string, x: number, y: number, style: TextStyle) {
    const { size, bold, color = '#10223a', align = 'left' } = style;
    const left = align === 'left' ? x : x - textWidth(value, style) / (align === 'right' ? 1 : 2);
    this.current.ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${rgb(color)} rg ${n(left)} ${n(this.height - y)} Td (${encode(value)}) Tj ET`,
    );
  }

  box(x: number, y: number, w: number, h: number, { fill, stroke, radius = 0 }: { fill?: string; stroke?: string; radius?: number }) {
    const r = Math.min(radius, w / 2, h / 2);
    const k = r * 0.448; // aproxima la esquina redonda con una curva
    const [l, t, right, b] = [x, this.height - y, x + w, this.height - y - h];
    const path = r
      ? [
          `${n(l + r)} ${n(t)} m ${n(right - r)} ${n(t)} l ${n(right - k)} ${n(t)} ${n(right)} ${n(t - k)} ${n(right)} ${n(t - r)} c`,
          `${n(right)} ${n(b + r)} l ${n(right)} ${n(b + k)} ${n(right - k)} ${n(b)} ${n(right - r)} ${n(b)} c`,
          `${n(l + r)} ${n(b)} l ${n(l + k)} ${n(b)} ${n(l)} ${n(b + k)} ${n(l)} ${n(b + r)} c`,
          `${n(l)} ${n(t - r)} l ${n(l)} ${n(t - k)} ${n(l + k)} ${n(t)} ${n(l + r)} ${n(t)} c h`,
        ].join(' ')
      : `${n(l)} ${n(b)} ${n(w)} ${n(h)} re`;
    const paint = fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.current.ops.push(`${fill ? `${rgb(fill)} rg ` : ''}${stroke ? `${rgb(stroke)} RG 0.8 w ` : ''}${path} ${paint}`);
  }

  line(points: [number, number][], color: string, width = 0.6) {
    const path = points.map(([x, y], i) => `${n(x)} ${n(this.height - y)} ${i ? 'l' : 'm'}`).join(' ');
    this.current.ops.push(`${rgb(color)} RG ${n(width)} w 1 J 1 j ${path} S`);
  }

  link(url: string, x: number, y: number, w: number, h: number) {
    const area = [x, this.height - y - h, x + w, this.height - y].map(n).join(' ');
    this.current.links.push(
      `<< /Type /Annot /Subtype /Link /Rect [${area}] /Border [0 0 0] /A << /S /URI /URI (${encode(encodeURI(url))}) >> >>`,
    );
  }

  toBytes(): Uint8Array<ArrayBuffer> {
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (es) /ViewerPreferences << /DisplayDocTitle true >> >>',
      `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title ${unicode(this.title)} >>`,
      ...this.pages.flatMap((p, i) => {
        const ops = p.ops.join('\n');
        return [
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.width)} ${n(this.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R /Annots [${p.links.join(' ')}] >>`,
          `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`,
        ];
      }),
    ];
    let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
    const starts = objects.map((body, i) => {
      const at = out.length;
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return at;
    });
    const table = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map(s => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
    return Uint8Array.from(out, ch => ch.charCodeAt(0));
  }
}
