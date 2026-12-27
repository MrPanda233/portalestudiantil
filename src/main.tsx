import { Suspense } from 'react';
import { lazyPage } from './lib/lazy';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { Recover } from './components/Recover';
import { ContentProvider } from './content/ContentContext';
import './index.css';
import { keepTogglesInPlace } from './lib/keepInPlace';

keepTogglesInPlace();

// El panel de administración vive en /admin y se descarga solo si este dispositivo tiene la puerta abierta
// (el enlace con la llave). Para cualquier otra persona, /admin es el sitio normal: no hay pantalla de entrada.
const AdminApp = lazyPage(() => import('./admin/AdminApp'));
const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
const root = createRoot(document.getElementById('root')!);

const showSite = () =>
  root.render(
    <Recover>
      <ContentProvider>
        <App />
      </ContentProvider>
    </Recover>,
  );

const showAdmin = () =>
  root.render(
    <Suspense fallback={<p className="p-10 text-center text-sm text-slate-600">Cargando el panel</p>}>
      <AdminApp />
    </Suspense>,
  );

if (isAdmin) {
  fetch('/api/admin/me', { credentials: 'same-origin', cache: 'no-store' })
    .then(res => {
      if (res.status === 404) {
        window.history.replaceState(null, '', '/');
        showSite();
      } else showAdmin();
    })
    .catch(showAdmin);
} else {
  showSite();
}
