// Enlaces que se escriben en el panel. Los de este mismo portal cambian de sección sin abrir otra pestaña.
const OWN_HOSTS = ['portal-estudiantil-tachira.hsi281.workers.dev', 'cronograma-una-tachira.hsi281.workers.dev'];

// '#seccion' si la dirección es del portal; null si es de otro sitio.
export function ownSection(address: string): string | null {
  try {
    const url = new URL(address, window.location.href);
    const own = url.host === window.location.host || OWN_HOSTS.includes(url.host);
    return own && url.pathname === '/' ? url.hash || '#cronograma' : null;
  } catch {
    return null;
  }
}

export function linkTo(address: string) {
  const section = ownSection(address);
  return section ? { href: section } : { href: address, target: '_blank', rel: 'noopener noreferrer' };
}

// Direcciones de un archivo guardado en Drive (planes de curso, calendarios...); null si es una carpeta u otra página.
export function driveFile(address: string) {
  try {
    const url = new URL(address);
    if (url.host !== 'drive.google.com') return null;
    const id = /^\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/.exec(url.pathname)?.[1] ?? (url.pathname === '/open' && url.searchParams.get('id'));
    if (!id || !/^[\w-]{10,}$/.test(id)) return null;
    const key = url.searchParams.get('resourcekey'); // lo piden algunos archivos viejos
    const extra = key ? `resourcekey=${encodeURIComponent(key)}` : '';
    return {
      preview: `https://drive.google.com/file/d/${id}/preview${extra && `?${extra}`}`,
      download: `https://drive.google.com/uc?export=download&id=${id}${extra && `&${extra}`}`,
    };
  } catch {
    return null;
  }
}
