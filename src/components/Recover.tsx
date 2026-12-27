// Si algo falla al dibujar, se muestra un aviso con un botón en lugar de dejar la pantalla en blanco.
import { Component, type ReactNode } from 'react';
import { STORAGE_KEY } from '../content/ContentContext';

const FLAG = 'recarga-por-error';

// La primera vez se borra la copia guardada en el equipo, por si es la dañada, y se recarga sola.
function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(FLAG)) || 0;
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(FLAG, String(Date.now()));
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

interface Props {
  children: ReactNode;
  section?: boolean; // solo una parte de la página: el menú sigue funcionando y no se recarga sola
}

export class Recover extends Component<Props, { failed: boolean; reloading: boolean }> {
  state = { failed: false, reloading: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('pantalla', error);
    if (!this.props.section && reloadOnce()) this.setState({ reloading: true });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.state.reloading) return null;
    return (
      <div role="alert" className="mx-auto my-10 max-w-md px-4 text-center text-slate-700">
        <p className="font-bold text-slate-900">{this.props.section ? 'No se pudo abrir esta sección' : 'No se pudo abrir la página'}</p>
        <p className="mt-1 text-sm">Revisa tu conexión y vuelve a cargar.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-11 rounded-xl bg-brand-800 px-5 text-sm font-bold text-white transition-colors hover:bg-brand-600"
        >
          Volver a cargar
        </button>
      </div>
    );
  }
}
