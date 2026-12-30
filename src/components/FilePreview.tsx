// Vista previa de una lista de notas, en PDF o foto. El archivo se baja una sola vez: el mismo sirve para verlo y guardarlo.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { resultFileUrl, type ResultFile } from '../../shared/content';
import { fileSize } from '../lib/fileSize';
import { saveFile } from '../lib/saveFile';
import { DownloadButton, PreviewDialog, paperWidth } from './PreviewDialog';

type Tools = typeof import('../lib/pdfView');
type View = { kind: 'photo'; url: string } | { kind: 'pdf'; doc: PDFDocumentProxy; draw: Tools['drawPage'] };

const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

const fileName = (file: ResultFile, blob: Blob) => {
  const name = [file.code, file.title]
    .filter(Boolean)
    .join(' ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${name || 'notas'}.${EXTENSION[blob.type] ?? 'pdf'}`;
};

async function download(file: ResultFile, signal: AbortSignal, onPart: (percent: number) => void) {
  const response = await fetch(resultFileUrl(file.file), { signal });
  if (!response.ok || !response.body) throw new Error(response.status === 404 ? 'gone' : 'failed');
  const reader = response.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    read += value.length;
    onPart(Math.min(99, Math.round((read / file.bytes) * 100)));
  }
  return new Blob(parts, { type: response.headers.get('content-type') ?? '' });
}

// Solo se dibujan las hojas que están cerca de verse; las demás guardan su lugar.
function Page({
  view,
  n,
  ratio,
  near,
  paper,
  onRatio,
  onFail,
}: {
  view: Extract<View, { kind: 'pdf' }>;
  n: number;
  ratio: number;
  near: boolean;
  paper: RefObject<HTMLDivElement | null>;
  onRatio: (ratio: number) => void;
  onFail: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [close, setClose] = useState(n === 1);
  const [own, setOwn] = useState<number>();
  const shape = own ?? ratio;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setClose(entry.isIntersecting), { root: paper.current, rootMargin: '100% 0px' });
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, [paper]);

  useEffect(() => {
    const box = holder.current!;
    if (!close) return box.replaceChildren();
    const stop = new AbortController();
    const known = (r: number) => {
      setOwn(r);
      if (n === 1) onRatio(r);
    };
    view.draw(view.doc, n, box.clientWidth, stop.signal, known).then(
      canvas => {
        if (!canvas) return;
        canvas.className = 'block h-full w-full';
        box.replaceChildren(canvas);
      },
      () => !stop.signal.aborted && onFail(),
    );
    return () => stop.abort();
  }, [close, near, view, n]);

  return (
    <div
      ref={holder}
      role="img"
      aria-label={`Hoja ${n} de ${view.doc.numPages}`}
      style={{ aspectRatio: shape }}
      className={`mx-auto bg-white shadow-md ring-1 ring-slate-300 ${paperWidth(shape > 1, near)}`}
    />
  );
}

export function FilePreview({ file, onClose }: { file: ResultFile; onClose: () => void }) {
  const paper = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(0);
  const [blob, setBlob] = useState<Blob>();
  const [view, setView] = useState<View>();
  const [ratio, setRatio] = useState(file.kind === 'pdf' ? 8.5 / 11 : 3 / 4);
  const [failed, setFailed] = useState<'gone' | 'failed'>();
  const [near, setNear] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    let leave = () => {};
    const open = async () => {
      const tools = file.kind === 'pdf' ? import('../lib/pdfView') : null;
      tools?.catch(() => {});
      const data = await download(file, stop.signal, setPercent);
      if (stop.signal.aborted) return;
      setBlob(data);
      if (!tools) {
        const url = URL.createObjectURL(data);
        leave = () => URL.revokeObjectURL(url);
        return setView({ kind: 'photo', url });
      }
      const { openPdf, drawPage } = await tools;
      const doc = await openPdf(data);
      leave = () => void doc.loadingTask.destroy();
      if (stop.signal.aborted) return leave();
      setView({ kind: 'pdf', doc, draw: drawPage });
    };
    open().catch(err => !stop.signal.aborted && setFailed(err instanceof Error && err.message === 'gone' ? 'gone' : 'failed'));
    return () => {
      stop.abort();
      leave();
    };
  }, [file]);

  const pages = view?.kind === 'pdf' ? view.doc.numPages : 0;

  return (
    <PreviewDialog
      title={file.title}
      detail={pages ? `${pages} ${pages === 1 ? 'hoja' : 'hojas'}` : undefined}
      label={file.kind === 'pdf' ? 'Hojas del PDF' : 'Foto'}
      paper={paper}
      near={near}
      onNear={setNear}
      onClose={onClose}
      footer={
        <>
          <span className="pl-1 text-sm tabular-nums text-slate-600">
            {file.kind === 'pdf' ? 'PDF' : 'Imagen'}, {fileSize(file.bytes)}
          </span>
          <DownloadButton
            saved={saved}
            disabled={!blob}
            onClick={() => {
              if (!blob) return;
              saveFile(blob, fileName(file, blob));
              setSaved(true);
            }}
          />
        </>
      }
    >
      {failed ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-700">
          <p className="font-bold text-ink">{failed === 'gone' ? 'Esta lista ya no está publicada' : 'No se pudo mostrar aquí'}</p>
          {failed === 'failed' && (
            <a
              href={resultFileUrl(file.file)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-brand-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              Abrir en otra pestaña <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>
      ) : !view ? (
        <p role="status" className="flex h-full items-center justify-center gap-2 text-sm tabular-nums text-slate-700">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando{percent > 0 && percent < 99 ? ` ${percent} %` : ''}
        </p>
      ) : (
        <div className={`space-y-3 p-3 sm:space-y-5 sm:p-5 ${near ? 'w-max' : ''}`}>
          {view.kind === 'photo' ? (
            <img
              src={view.url}
              alt={file.title}
              onLoad={e => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
              onError={() => setFailed('failed')}
              className={`mx-auto block h-auto bg-white shadow-md ring-1 ring-slate-300 ${paperWidth(ratio > 1, near)}`}
            />
          ) : (
            Array.from({ length: pages }, (_, i) => (
              <Page
                key={i}
                view={view}
                n={i + 1}
                ratio={ratio}
                near={near}
                paper={paper}
                onRatio={setRatio}
                onFail={() => setFailed('failed')}
              />
            ))
          )}
        </div>
      )}
    </PreviewDialog>
  );
}
