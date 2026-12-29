// Prepara las letras del PDF del pensum: deja solo las que se usan en español, las comprime y anota sus anchos.
// Se corre a mano cuando se cambia una letra: node scripts/letras-pdf.mjs <carpeta con los .ttf>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const FONTS = { serif: 'CrimsonPro-Bold', text: 'NationalPark-Regular', bold: 'NationalPark-Bold' };

// Los signos que en el PDF tienen otro número que en Unicode.
const SPECIAL = { 128: 0x20ac, 130: 0x201a, 132: 0x201e, 133: 0x2026, 138: 0x160, 142: 0x17d, 145: 0x2018, 146: 0x2019, 147: 0x201c, 148: 0x201d, 149: 0x2022, 150: 0x2013, 151: 0x2014, 153: 0x2122, 154: 0x161, 158: 0x17e, 159: 0x178 }; // prettier-ignore
const CODES = Array.from({ length: 224 }, (_, i) => i + 32);
const charOf = code => SPECIAL[code] ?? (code > 126 && code < 160 ? undefined : code);

function read(file) {
  const buf = readFileSync(file);
  const tables = {};
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    const start = buf.readUInt32BE(at + 8);
    tables[buf.toString('latin1', at, at + 4)] = buf.subarray(start, start + buf.readUInt32BE(at + 12));
  }
  return tables;
}

// Número del dibujo de cada letra (tabla cmap, formato 4).
function glyphFinder(cmap) {
  let sub;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const t = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4));
    if (t.readUInt16BE(0) === 4) sub = t;
  }
  const n = sub.readUInt16BE(6) / 2;
  return ch => {
    for (let i = 0; i < n; i++) {
      if (sub.readUInt16BE(14 + i * 2) < ch) continue;
      const start = sub.readUInt16BE(16 + (n + i) * 2);
      if (start > ch) return 0;
      const delta = sub.readUInt16BE(16 + (2 * n + i) * 2);
      const at = 16 + (3 * n + i) * 2;
      const range = sub.readUInt16BE(at);
      if (!range) return (ch + delta) & 0xffff;
      const g = sub.readUInt16BE(at + range + (ch - start) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
}

// Dónde nombra un dibujo compuesto a los que lo forman (la í es una i sin punto más el acento).
function parts(glyph) {
  const found = [];
  if (glyph.length < 10 || glyph.readInt16BE(0) >= 0) return found;
  for (let at = 10, flags = 0x20; flags & 0x20;) {
    flags = glyph.readUInt16BE(at);
    found.push(at + 2);
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
  }
  return found;
}

const pad = b => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const u16 = (...v) => Buffer.from(v.flatMap(x => [(x >> 8) & 255, x & 255]));
const sum = b => {
  let total = 0;
  for (let i = 0; i < b.length; i += 4) total = (total + b.readUInt32BE(i)) >>> 0;
  return total;
};

function subset(t) {
  const long = t.head.readInt16BE(50) === 1;
  const where = g => (long ? t.loca.readUInt32BE(g * 4) : t.loca.readUInt16BE(g * 2) * 2);
  const glyphOf = g => t.glyf.subarray(where(g), where(g + 1));
  const find = glyphFinder(t.cmap);
  const metrics = t.hhea.readUInt16BE(34);
  const metric = g => {
    const i = Math.min(g, metrics - 1);
    const side = g < metrics ? t.hmtx.readInt16BE(g * 4 + 2) : t.hmtx.readInt16BE(metrics * 4 + (g - metrics) * 2);
    return [t.hmtx.readUInt16BE(i * 4), side];
  };

  const chars = CODES.map(charOf).filter(c => c !== undefined && find(c));
  const keep = [0, ...new Set(chars.map(find))];
  for (let i = 0; i < keep.length; i++) {
    const g = glyphOf(keep[i]);
    for (const at of parts(g)) if (!keep.includes(g.readUInt16BE(at))) keep.push(g.readUInt16BE(at));
  }
  const place = new Map(keep.map((g, i) => [g, i]));

  const drawings = keep.map(g => {
    const copy = Buffer.from(glyphOf(g));
    for (const at of parts(copy)) copy.writeUInt16BE(place.get(copy.readUInt16BE(at)), at);
    return pad(copy);
  });
  const loca = Buffer.alloc((keep.length + 1) * 4);
  drawings.reduce((at, d, i) => (loca.writeUInt32BE(at + d.length, (i + 1) * 4), at + d.length), 0);

  const sorted = [...new Set(chars)].sort((a, b) => a - b);
  const segments = [...sorted, 0xffff];
  const deltas = [...sorted.map(c => (place.get(find(c)) - c) & 0xffff), 1];
  const power = 2 ** Math.floor(Math.log2(segments.length));
  const body = Buffer.concat([u16(...segments), u16(0), u16(...segments), u16(...deltas), u16(...segments.map(() => 0))]);
  const cmap = Buffer.concat([
    u16(0, 1, 3, 1, 0, 12),
    u16(4, 14 + body.length, 0, segments.length * 2, power * 2, Math.log2(power), (segments.length - power) * 2),
    body,
  ]);

  const head = Buffer.from(t.head);
  head.writeInt16BE(1, 50);
  head.writeUInt32BE(0, 8);
  const hhea = Buffer.from(t.hhea);
  hhea.writeUInt16BE(keep.length, 34);
  const maxp = Buffer.from(t.maxp);
  maxp.writeUInt16BE(keep.length, 4);
  const post = Buffer.alloc(32);
  post.writeUInt32BE(0x00030000, 0);
  const out = {
    'OS/2': t['OS/2'],
    cmap,
    ...(t['cvt '] && { 'cvt ': t['cvt '] }),
    ...(t.fpgm && { fpgm: t.fpgm }),
    glyf: Buffer.concat(drawings),
    head,
    hhea,
    hmtx: Buffer.concat(keep.map(g => u16(metric(g)[0], metric(g)[1] & 0xffff))),
    loca,
    maxp,
    name: u16(0, 0, 6), // vacía: los navegadores la exigen para mostrar la letra en pantalla
    post,
    ...(t.prep && { prep: t.prep }),
  };
  const names = Object.keys(out);
  const top = 2 ** Math.floor(Math.log2(names.length));
  const index = [];
  let at = 12 + names.length * 16;
  for (const name of names) {
    const row = Buffer.alloc(16);
    row.write(name, 0, 'latin1');
    row.writeUInt32BE(sum(pad(out[name])), 4);
    row.writeUInt32BE(at, 8);
    row.writeUInt32BE(out[name].length, 12);
    index.push(row);
    at += pad(out[name]).length;
  }
  const font = Buffer.concat([
    Buffer.from([0, 1, 0, 0]),
    u16(names.length, top * 16, Math.log2(top), (names.length - top) * 16),
    ...index,
    ...names.map(name => pad(out[name])),
  ]);

  const scale = 1000 / t.head.readUInt16BE(18);
  const r = v => Math.round(v * scale);
  return {
    font,
    info: {
      length: font.length,
      box: [36, 38, 40, 42].map(o => r(t.head.readInt16BE(o))),
      ascent: r(t.hhea.readInt16BE(4)),
      descent: r(t.hhea.readInt16BE(6)),
      cap: r(t['OS/2'].readUInt16BE(0) >= 2 ? t['OS/2'].readInt16BE(88) : 700),
      widths: CODES.map(c => r(metric(find(charOf(c) ?? 0))[0])),
    },
  };
}

const lines = Object.entries(FONTS).map(([key, name]) => {
  const { font, info } = subset(read(join(process.argv[2], `${name}.ttf`)));
  const small = deflateSync(font, { level: 9 });
  writeFileSync(`src/letras/${name}.bin`, small);
  console.log(name, `${Math.round(small.length / 1024)} KB`);
  return `  ${key}: ${JSON.stringify({ name, ...info })},`;
});
writeFileSync(
  'src/letras/medidas.ts',
  `// Lo escribe scripts/letras-pdf.mjs. Los anchos van del código 32 al 255, en milésimas del tamaño.\nexport const FONT_INFO = {\n${lines.join('\n')}\n};\n`,
);
