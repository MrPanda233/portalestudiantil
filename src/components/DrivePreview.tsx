// Vista previa de los archivos de Drive. Atiende a todos los enlaces del sitio, también los que se escriben en el panel:
// el enlace sigue siendo normal, y con Ctrl o el botón del medio abre en otra pestaña.
import { useEffect, useState } from 'react';
import { ExternalLink, FileDown, Loader2 } from 'lucide-react';
import { driveFile } from '../lib/links';
import { PreviewDialog, downloadClass } from './PreviewDialog';

interface Shown {
  title: string;
  address: string;
  preview: string;
  download: string;
}

export function DrivePreview() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element && e.target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.closest('dialog')) return;
      const file = driveFile(link.href);
      if (!file) return;
      e.preventDefault();
      setReady(false);
      setShown({ ...file, address: link.href, title: link.dataset.title || link.textContent?.trim().slice(0, 120) || 'Vista previa' });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  if (!shown) return null;
  return (
    <PreviewDialog
      title={shown.title}
      label="Archivo"
      onClose={() => setShown(null)}
      footer={
        <>
          <a
            href={shown.address}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-brand-700 hover:bg-blue-50"
          >
            Abrir en Drive <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          <a href={shown.download} data-m="Descargar desde la vista previa" className={downloadClass}>
            <FileDown className="h-4 w-4" aria-hidden="true" /> Descargar
          </a>
        </>
      }
    >
      <div className="relative h-full">
        {!ready && (
          <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-700">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando
          </p>
        )}
        <iframe
          src={shown.preview}
          title={shown.title}
          onLoad={() => setReady(true)}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
          className="relative block h-full w-full border-0"
        />
      </div>
    </PreviewDialog>
  );
}
