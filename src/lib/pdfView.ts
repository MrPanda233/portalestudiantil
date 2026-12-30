// Abre un PDF cualquiera para dibujarlo en la página (PDF.js). Pesa bastante: se carga solo al abrir una vista previa.
// Se usa la versión para navegadores viejos, porque muchos teléfonos lo son.
import { GlobalWorkerOptions, getDocument, version, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

// Los copia scripts/visor-pdf.mjs al compilar.
const EXTRAS = `${window.location.origin}/assets/pdfjs-${version}/`;
const MAX_PIXELS = 8_000_000; // una hoja más grande agota la memoria de un teléfono

export async function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  return getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    useWasm: false, // la seguridad del sitio no permite WebAssembly; lo escaneado se lee con los archivos de EXTRAS
    wasmUrl: EXTRAS,
    standardFontDataUrl: EXTRAS,
  }).promise;
}

// Dibuja una hoja. Devuelve su proporción apenas la sabe y el lienzo cuando está listo.
export async function drawPage(doc: PDFDocumentProxy, n: number, width: number, signal: AbortSignal, onRatio: (ratio: number) => void) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  if (signal.aborted) return null;
  onRatio(base.width / base.height);
  const wanted = Math.max(width * window.devicePixelRatio, 1200) / base.width;
  const viewport = page.getViewport({ scale: Math.min(wanted, Math.sqrt(MAX_PIXELS / (base.width * base.height))) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = page.render({ canvas, viewport });
  signal.addEventListener('abort', () => task.cancel(), { once: true });
  await task.promise;
  return signal.aborted ? null : canvas;
}
