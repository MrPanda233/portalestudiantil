// Arranque del panel: la sesión y el contenido llegan en un solo pedido, que empieza antes de descargar el panel.
const FLAG = 'panel-usado';

let first: Promise<Response> | null = null;

export function startPanel() {
  first = fetch('/api/admin/me?contenido', { credentials: 'same-origin', cache: 'no-store' });
  return first;
}

// El panel usa esa respuesta la primera vez; después pide la suya.
export function takeStart() {
  const start = first;
  first = null;
  return start;
}

// Solo en los equipos donde ya se abrió el panel se descarga su código sin esperar la respuesta.
export function panelUsed() {
  try {
    return localStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}

export function rememberPanel(open: boolean) {
  try {
    if (open) localStorage.setItem(FLAG, '1');
    else localStorage.removeItem(FLAG);
  } catch {
    // Sin almacenamiento el panel abre igual, un poco más despacio.
  }
}
