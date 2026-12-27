// fetch con tiempo máximo: con mala señal un pedido puede quedarse colgado y la página esperando para siempre.
export function fetchIn(url: string, init: RequestInit = {}, ms = 15_000): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  // Cortar un pedido que ya terminó no hace nada, así que el tiempo cubre también la descarga del cuerpo.
  return fetch(url, { ...init, signal: stop.signal }).catch(error => {
    clearTimeout(timer);
    throw error;
  });
}
