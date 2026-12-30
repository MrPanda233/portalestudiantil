// Vista previa del PDF del pensum. Se dibuja aquí mismo con las letras del archivo, porque muchos teléfonos
// no muestran un PDF dentro de una página.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { fontFamily, loadFonts, textWidth, type Pdf, type Shape } from '../lib/pdf';
import type { Sheet } from '../lib/pensumPdf';
import { DownloadButton, PreviewDialog, paperWidth } from './PreviewDialog';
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
  const paper = useRef<HTMLDivElement>(null);
  const pdf = useMemo(() => make(sheet), [make, sheet]);
  const [near, setNear] = useState(false);
  const [saved, setSaved] = useState(false);
  const [letters, setLetters] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    let here = true;
    loadFonts().then(
      () => here && setLetters('ready'),
      () => here && setLetters('missing'),
    );
    return () => {
      here = false;
    };
  }, []);

  useEffect(() => {
    paper.current?.scrollTo(0, 0);
    setSaved(false);
  }, [sheet]);

  return (
    <PreviewDialog
      title="Vista previa"
      detail={`${pdf.pageCount} ${pdf.pageCount === 1 ? 'hoja' : 'hojas'}`}
      label="Hojas del PDF"
      paper={paper}
      near={near}
      onNear={setNear}
      onClose={onClose}
      footer={
        <>
          <SheetPicker value={sheet} onChange={onSheet} />
          <DownloadButton
            saved={saved}
            onClick={() => {
              onDownload(pdf);
              setSaved(true);
            }}
          />
        </>
      }
    >
      {letters !== 'loading' && (
        <div className={`space-y-3 p-3 sm:space-y-5 sm:p-5 ${near ? 'w-max' : ''}`}>
          <Sheets pdf={pdf} exact={letters === 'ready'} className={paperWidth(sheet === 'horizontal', near)} />
        </div>
      )}
    </PreviewDialog>
  );
}
