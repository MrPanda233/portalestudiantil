// Copia lo que el visor de PDF pide aparte según el archivo: lectores de hojas escaneadas y letras que el PDF no trae.
import { cpSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';

const from = 'node_modules/pdfjs-dist';
const { version } = JSON.parse(readFileSync(`${from}/package.json`, 'utf8'));
const to = `dist/assets/pdfjs-${version}`; // la misma dirección que usa src/lib/pdfView.ts

mkdirSync(to, { recursive: true });
for (const name of ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) cpSync(`${from}/wasm/${name}`, `${to}/${name}`);
for (const name of readdirSync(`${from}/standard_fonts`)) cpSync(`${from}/standard_fonts/${name}`, `${to}/${name}`);
