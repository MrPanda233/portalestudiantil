// Ventana de las vistas previas: ocupa toda la pantalla en el teléfono, con las hojas en el medio y los botones abajo.
import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Check, FileDown, X, ZoomIn, ZoomOut } from 'lucide-react';

// Ancho de una hoja según esté parada o acostada, normal o acercada.
export const paperWidth = (wide: boolean, near: boolean) =>
  near ? (wide ? 'w-[64rem] max-w-none' : 'w-[52rem] max-w-none') : wide ? 'w-full' : 'w-full max-w-[52rem]';

export function PreviewDialog({
  title,
  detail,
  label,
  paper,
  near,
  onNear,
  onClose,
  footer,
  children,
}: {
  title: string;
  detail?: string;
  label: string; // qué se lee en el centro
  paper?: Ref<HTMLDivElement>;
  near?: boolean;
  onNear?: (near: boolean) => void; // sin esto no sale el botón de acercar
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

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
          <h2 id="vista-previa" className="line-clamp-2 min-w-0 flex-1 text-base font-bold leading-snug [overflow-wrap:anywhere]">
            {title} {detail && <span className="ml-1 text-sm font-normal tabular-nums text-slate-600">{detail}</span>}
          </h2>
          {onNear && (
            <button
              type="button"
              onClick={() => onNear(!near)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-700 hover:bg-blue-50 lg:hidden"
            >
              {near ? <ZoomOut className="h-4 w-4" aria-hidden="true" /> : <ZoomIn className="h-4 w-4" aria-hidden="true" />}
              {near ? 'Alejar' : 'Acercar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Cerrar vista previa"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div
          ref={paper}
          tabIndex={0}
          role="region"
          aria-label={label}
          className="flex-1 overflow-auto overscroll-contain bg-slate-200 focus-visible:-outline-offset-2"
        >
          {children}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      </div>
    </dialog>
  );
}

export const downloadClass =
  'inline-flex min-h-13 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-800 disabled:opacity-50';

export function DownloadButton({ saved, disabled, onClick }: { saved: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-m="Descargar desde la vista previa" className={downloadClass}>
      {saved ? <Check className="h-4 w-4" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />}
      <span aria-live="polite">{saved ? 'Descargado' : 'Descargar'}</span>
    </button>
  );
}
