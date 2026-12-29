// fetch con tiempo máximo: con mala señal un pedido puede quedarse colgado y la página esperando para siempre.
export function fetchIn(url: string, init: RequestInit = {}, ms = 15_000): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  // Cortar un pedido que ya terminó no hace nada, así que el tiempo cubre también la descarga del cuerpo.
  return fetch(url, { ...init, signal: stop.signal })
    .then(response => {
      void noteBlocked(response);
      return response;
    })
    .catch(error => {
      clearTimeout(timer);
      throw error;
    });
}

// IP bloqueada desde el panel: el servidor contesta 403 con `blocked` y el sitio muestra el aviso.
const BLOCKED = 'acceso-bloqueado';

export async function noteBlocked(response: Response) {
  if (response.status !== 403) return;
  const data = (await response
    .clone()
    .json()
    .catch(() => null)) as { blocked?: boolean } | null;
  if (data?.blocked) window.dispatchEvent(new Event(BLOCKED));
}

export function onBlocked(callback: () => void) {
  window.addEventListener(BLOCKED, callback);
  return () => window.removeEventListener(BLOCKED, callback);
}
