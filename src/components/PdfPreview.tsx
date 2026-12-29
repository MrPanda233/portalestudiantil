// Vista previa del PDF del pensum. Se dibuja aquí mismo con las letras del archivo, porque muchos teléfonos
// no muestran un PDF dentro de una página.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileDown, X, ZoomIn, ZoomOut } from 'lucide-react';
import { fontFamily, loadFonts, textWidth, type Pdf, type Shape } from '../lib/pdf';
import type { Sheet } from '../lib/pensumPdf';
import { SheetPicker } from './SheetPicker';

function Drawing({ shape: s, exact }: { shape: Shape; exact: boolean }) {
  if (s.kind === 'text')
    return (
      <text
        x={s.x}
        y={s.y}
        fontSize={s.size}
        fontFamily={fontFamily(s.font)}
        fill={s.color}
        {...(!exact && { textLength: textWidth(s.value, s), lengthAdjust: 'spacingAndGlyphs' })}
      >
        {s.value}
      </text>
    );
  if (s.kind === 'box')
    return (
      <rect
        x={s.x}
        y={s.y}
        width={s.w}
        height={s.h}
        rx={s.radius}
        fill={s.fill ?? 'none'}
        stroke={s.stroke}
        strokeWidth={s.stroke && 0.8}
      />
    );
  if (s.kind === 'line')
    return (
      <polyline
        points={s.points.map(p => p.join()).join(' ')}
        fill="none"
        stroke={s.color}
        strokeWidth={s.width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  return (
    <a href={s.url} aria-label={s.label} {...(!s.url.startsWith('mailto:') && { target: '_blank', rel: 'noopener noreferrer' })}>
      <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="transparent" />
    </a>
  );
}

const Sheets = memo(function Sheets({ pdf, exact, className }: { pdf: Pdf; exact: boolean; className: string }) {
  return pdf.sheets.map((shapes, i) => (
    <svg
      key={i}
      viewBox={`0 0 ${pdf.width} ${pdf.height}`}
      role="group"
      aria-label={`Hoja ${i + 1} de ${pdf.pageCount}`}
      className={`mx-auto block h-auto bg-white shadow-md ring-1 ring-slate-300 ${className}`}
    >
      {shapes.map((shape, j) => (
        <Drawing key={j} shape={shape} exact={exact} />
      ))}
    </svg>
  ));
});

export function PdfPreview({
  make,
  sheet,
  onSheet,
  onDownload,
  onClose,
}: {
  make: (sheet: Sheet) => Pdf;
  sheet: Sheet;
  onSheet: (sheet: Sheet) => void;
  onDownload: (pdf: Pdf) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const pdf = useMemo(() => make(sheet), [make, sheet]);
  const [near, setNear] = useState(false);
  const [saved, setSaved] = useState(false);
  const [letters, setLetters] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let here = true;
    loadFonts().then(
      () => here && setLetters('ready'),
      () => here && setLetters('missing'),
    );
    return () => {
      here = false;
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    paper.current?.scrollTo(0, 0);
    setSaved(false);
  }, [sheet]);

  const width = near
    ? sheet === 'vertical'
      ? 'w-[52rem] max-w-none'
      : 'w-[64rem] max-w-none'
    : sheet === 'vertical'
      ? 'w-full max-w-[52rem]'
      : 'w-full';

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      aria-labelledby="vista-previa"
      className="m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden bg-white p-0 font-sans text-ink opacity-100 transition-opacity duration-200 ease-out backdrop:bg-slate-950/60 starting:opacity-0 sm:h-[calc(100dvh-3rem)] sm:w-[min(100vw-3rem,66rem)] sm:rounded-2xl"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-slate-200 py-2 pl-4 pr-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <h2 id="vista-previa" className="min-w-0 flex-1 text-base font-bold">
            Vista previa{' '}
            <span className="ml-1 text-sm font-normal tabular-nums text-slate-600">
              {pdf.pageCount} {pdf.pageCount === 1 ? 'hoja' : 'hojas'}
            </span>
          </h2>
          <button
            type="button"
            onClick={() => setNear(v => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 hover:bg-blue-50 lg:hidden"
          >
            {near ? <ZoomOut className="h-4 w-4" aria-hidden="true" /> : <ZoomIn className="h-4 w-4" aria-hidden="true" />}
            {near ? 'Alejar' : 'Acercar'}
          </button>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Cerrar vista previa"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div
          ref={paper}
          tabIndex={0}
          role="region"
          aria-label="Hojas del PDF"
          className="flex-1 overflow-auto overscroll-contain bg-slate-200 focus-visible:-outline-offset-2"
        >
          {letters !== 'loading' && (
            <div className={`space-y-3 p-3 sm:space-y-5 sm:p-5 ${near ? 'w-max' : ''}`}>
              <Sheets pdf={pdf} exact={letters === 'ready'} className={width} />
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <SheetPicker value={sheet} onChange={onSheet} />
          <button
            type="button"
            onClick={() => {
              onDownload(pdf);
              setSaved(true);
            }}
            data-m="Descargar desde la vista previa"
            className="inline-flex min-h-13 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-800"
          >
            {saved ? <Check className="h-4 w-4" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />}
            <span aria-live="polite">{saved ? 'Descargado' : 'Descargar'}</span>
          </button>
        </footer>
      </div>
    </dialog>
  );
}
