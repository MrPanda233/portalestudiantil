// Lo justo para armar un PDF en el navegador: texto, cajas, rayas y enlaces. Las medidas van en puntos, desde arriba a la izquierda.
// Las letras van dentro del archivo, así se ve igual en cualquier teléfono o computadora.
import serif from '../letras/CrimsonPro-Bold.bin?url&inline';
import bold from '../letras/NationalPark-Bold.bin?url&inline';
import normal from '../letras/NationalPark-Regular.bin?url&inline';
import { FONT_INFO } from '../letras/medidas';

const FILES = { serif, text: normal, bold };
export type FontName = keyof typeof FILES;
const NAMES = Object.keys(FILES) as FontName[];
const fontFile = (name: FontName) => atob(FILES[name].slice(FILES[name].indexOf(',') + 1));

// Signos que en esta codificación tienen otro número que en Unicode.
const SPECIAL: Record<string, number> = {
  '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Ÿ': 159,
}; // prettier-ignore

// Las letras del texto que existen en el PDF; las demás se quitan.
const known = (text: string) =>
  [...text.normalize('NFC')].flatMap(ch => {
    const code = ch.codePointAt(0)!;
    if (code < 32) return [' '];
    return SPECIAL[ch] || code < 127 || (code >= 160 && code < 256) ? [ch] : [];
  });
const codes = (text: string) => known(text).map(ch => SPECIAL[ch] ?? ch.codePointAt(0)!);
const encode = (text: string) => String.fromCharCode(...codes(text)).replace(/[\\()]/g, '\\$&');

const n = (v: number) => String(Math.round(v * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map(i => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const unicode = (text: string) =>
  `<FEFF${[...Array(text.length)].map((_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

export interface TextStyle {
  size: number;
  font?: FontName;
  color?: string;
  align?: 'left' | 'right' | 'center';
}
type Face = Pick<TextStyle, 'size' | 'font'>;

export function textWidth(text: string, { size, font = 'text' }: Face) {
  const { widths } = FONT_INFO[font];
  return (codes(text).reduce((sum, code) => sum + widths[code - 32], 0) * size) / 1000;
}

// Recorta con puntos suspensivos lo que no cabe en una línea.
export function fitText(text: string, width: number, style: Face) {
  if (textWidth(text, style) <= width) return text;
  let cut = text;
  while (cut && textWidth(`${cut}…`, style) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

export function wrapText(text: string, width: number, style: Face) {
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

// Las mismas letras, para mostrar las hojas en pantalla.
export const fontFamily = (font: FontName) => `'Pensum ${font}', sans-serif`;
let loaded: Promise<unknown> | undefined;
export function loadFonts() {
  loaded ??= Promise.all(
    NAMES.map(async name => {
      const packed = Uint8Array.from(fontFile(name), ch => ch.charCodeAt(0));
      const open = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
      const face = new FontFace(`Pensum ${name}`, await new Response(open).arrayBuffer());
      document.fonts.add(await face.load());
    }),
  );
  return loaded;
}

// Lo que hay en una hoja, para dibujarla también en pantalla.
export type Shape =
  | { kind: 'text'; value: string; x: number; y: number; size: number; font: FontName; color: string }
  | { kind: 'box'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; radius: number }
  | { kind: 'line'; points: [number, number][]; color: string; width: number }
  | { kind: 'link'; url: string; label: string; x: number; y: number; w: number; h: number };

interface Page {
  ops: string[];
  links: string[];
  shapes: Shape[];
}

export class Pdf {
  private pages: Page[] = [];
  private current!: Page;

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

  get sheets(): readonly (readonly Shape[])[] {
    return this.pages.map(p => p.shapes);
  }

  addPage() {
    this.current = { ops: [], links: [], shapes: [] };
    this.pages.push(this.current);
  }

  goTo(page: number) {
    this.current = this.pages[page];
  }

  // `y` es la línea donde se apoya el texto.
  text(value: string, x: number, y: number, style: TextStyle) {
    const { size, font = 'text', color = '#10223a', align = 'left' } = style;
    const left = align === 'left' ? x : x - textWidth(value, style) / (align === 'right' ? 1 : 2);
    this.current.shapes.push({ kind: 'text', value: known(value).join(''), x: left, y, size, font, color });
    this.current.ops.push(`BT /${font} ${n(size)} Tf ${rgb(color)} rg ${n(left)} ${n(this.height - y)} Td (${encode(value)}) Tj ET`);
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
    this.current.shapes.push({ kind: 'box', x, y, w, h, fill, stroke, radius: r });
    const paint = fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.current.ops.push(`${fill ? `${rgb(fill)} rg ` : ''}${stroke ? `${rgb(stroke)} RG 0.8 w ` : ''}${path} ${paint}`);
  }

  line(points: [number, number][], color: string, width = 0.6) {
    const path = points.map(([x, y], i) => `${n(x)} ${n(this.height - y)} ${i ? 'l' : 'm'}`).join(' ');
    this.current.shapes.push({ kind: 'line', points, color, width });
    this.current.ops.push(`${rgb(color)} RG ${n(width)} w 1 J 1 j ${path} S`);
  }

  link(url: string, label: string, x: number, y: number, w: number, h: number) {
    this.current.shapes.push({ kind: 'link', url, label, x, y, w, h });
    const area = [x, this.height - y - h, x + w, this.height - y].map(n).join(' ');
    this.current.links.push(
      `<< /Type /Annot /Subtype /Link /Rect [${area}] /Border [0 0 0] /A << /S /URI /URI (${encode(encodeURI(url))}) >> >>`,
    );
  }

  private pageObject(page: number) {
    return 4 + NAMES.length * 3 + page * 2;
  }

  toBytes(): Uint8Array<ArrayBuffer> {
    const fonts = NAMES.map((name, i) => `/${name} ${4 + i * 3} 0 R`).join(' ');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (es) /ViewerPreferences << /DisplayDocTitle true >> >>',
      `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${this.pageObject(i)} 0 R`).join(' ')}] >>`,
      `<< /Title ${unicode(this.title)} >>`,
      ...NAMES.flatMap((key, i) => {
        const { name, box, ascent, descent, cap, widths, length } = FONT_INFO[key];
        const file = fontFile(key);
        const at = 4 + i * 3;
        return [
          `<< /Type /Font /Subtype /TrueType /BaseFont /PORTAL+${name} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${widths.join(' ')}] /FontDescriptor ${at + 1} 0 R >>`,
          `<< /Type /FontDescriptor /FontName /PORTAL+${name} /Flags 32 /FontBBox [${box.join(' ')}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} /CapHeight ${cap} /StemV ${key === 'text' ? 80 : 130} /FontFile2 ${at + 2} 0 R >>`,
          `<< /Length ${file.length} /Length1 ${length} /Filter /FlateDecode >>\nstream\n${file}\nendstream`,
        ];
      }),
      ...this.pages.flatMap((p, i) => {
        const ops = p.ops.join('\n');
        return [
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.width)} ${n(this.height)}] /Resources << /Font << ${fonts} >> >> /Contents ${this.pageObject(i) + 1} 0 R /Annots [${p.links.join(' ')}] >>`,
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
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`;
    return Uint8Array.from(out, ch => ch.charCodeAt(0));
  }
}
