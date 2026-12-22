// Avisos de que el contenido del sitio cambió, para traerlo sin recargar la página.
// Llegan de dos lados: la revisión periódica de novedades (trae la versión del contenido)
// y el panel abierto en este mismo navegador (al guardar).

export const CONTENT_CHANNEL = 'cronograma-contenido';
const EVENT = 'version-contenido';

export const announceContentVersion = (version: number) => window.dispatchEvent(new CustomEvent(EVENT, { detail: version }));

export function onContentVersion(callback: (version: number) => void) {
  const listener = (e: Event) => callback((e as CustomEvent<number>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

// Lo llama el panel después de guardar.
export function announceContentSaved() {
  try {
    const channel = new BroadcastChannel(CONTENT_CHANNEL);
    channel.postMessage('guardado');
    channel.close();
  } catch {
    // Sin BroadcastChannel, el sitio se entera en su próxima revisión.
  }
}
