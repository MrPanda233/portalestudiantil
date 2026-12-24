// Vigila la sesión del panel en el navegador:
// - Si hay actividad (tocar, escribir, desplazar), avisa al servidor como mucho una vez por minuto.
// - Tras 28 minutos sin uso muestra un aviso con cuenta atrás; a los 30 cierra la sesión.
// - Al volver a la pestaña comprueba si la sesión sigue abierta (pudo cerrarse desde otro dispositivo).
// El servidor aplica las mismas reglas por su cuenta; esto solo las muestra en pantalla.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock3 } from 'lucide-react';
import type { AdminMe } from '../../shared/admin';
import { api } from './api';
import { Button } from './ui';

const IDLE = 29 * 60_000; // un minuto antes que el servidor (30), para que el aviso nunca llegue tarde
const WARN = 2 * 60_000;
const PING_EVERY = 60_000;

export const EXPIRED_IDLE = 'Se cerró la sesión tras 30 minutos sin uso. Vuelve a entrar.';
export const EXPIRED_ELSEWHERE = 'Tu sesión se cerró: venció o la cerraste desde otro dispositivo. Vuelve a entrar.';

export function SessionGuard({ onExpired }: { onExpired: (reason: string) => void }) {
  const lastActivity = useRef(Date.now());
  const lastPing = useRef(Date.now());
  const done = useRef(false);
  const [left, setLeft] = useState<number | null>(null);
  const keepButton = useRef<HTMLButtonElement>(null);

  const expire = useCallback(
    (reason: string) => {
      if (done.current) return;
      done.current = true;
      onExpired(reason);
    },
    [onExpired],
  );

  const ping = useCallback(async () => {
    lastPing.current = Date.now();
    try {
      const me = await api<AdminMe>('me');
      if (!me.user) expire(EXPIRED_ELSEWHERE);
    } catch {
      // Sin conexión: se vuelve a intentar en el siguiente minuto.
    }
  }, [expire]);

  useEffect(() => {
    const touch = () => {
      if (left === null) lastActivity.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, touch, { passive: true }));

    const onVisible = () => {
      if (document.visibilityState === 'visible') void ping();
    };
    document.addEventListener('visibilitychange', onVisible);

    const timer = window.setInterval(() => {
      const now = Date.now();
      const idle = now - lastActivity.current;
      if (idle >= IDLE) {
        void api('logout', { method: 'POST' }).catch(() => {});
        expire(EXPIRED_IDLE);
      } else if (idle >= IDLE - WARN) {
        setLeft(IDLE - idle);
      } else {
        setLeft(null);
        if (now - lastPing.current >= PING_EVERY && lastActivity.current > lastPing.current) void ping();
      }
    }, 1000);

    return () => {
      events.forEach(e => window.removeEventListener(e, touch));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [left, ping, expire]);

  const warning = left !== null;
  useEffect(() => {
    if (warning) keepButton.current?.focus();
  }, [warning]);

  if (left === null) return null;
  const seconds = Math.ceil(left / 1000);
  const keep = () => {
    lastActivity.current = Date.now();
    setLeft(null);
    void ping();
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-ink/40 p-3 sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sesion-titulo"
        aria-describedby="sesion-texto"
        className="dropdown-pop w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_18px_40px_-12px_rgba(15,34,58,0.45)] ring-1 ring-slate-200"
      >
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <Clock3 className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id="sesion-titulo" className="text-base font-extrabold text-ink">
            ¿Sigues ahí?
          </h2>
        </div>
        <p id="sesion-texto" className="mb-4 text-sm leading-relaxed text-slate-700">
          La sesión se cierra en{' '}
          <strong className="tabular-nums text-ink">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </strong>{' '}
          porque llevas rato sin usar el panel. Lo que no guardaste queda en este navegador.
        </p>
        <Button ref={keepButton} tone="primary" className="w-full" onClick={keep}>
          Seguir conectado
        </Button>
      </div>
    </div>
  );
}
