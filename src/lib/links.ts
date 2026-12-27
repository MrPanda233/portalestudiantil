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
