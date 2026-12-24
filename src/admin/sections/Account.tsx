// Cuenta del administrador: contraseña y sesiones abiertas.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DoorClosed, LogOut, MonitorSmartphone, Users } from 'lucide-react';
import { PASSWORD_MIN, type OtherSession, type SessionInfo } from '../../../shared/admin';
import { api, relative } from '../api';
import { Badge, Button, Panel, SectionTitle, Text, useDraft } from '../ui';

export default function Account({ onError, onOut }: { onError: (err: unknown) => void; onOut: () => void }) {
  const { notify } = useDraft();
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [others, setOthers] = useState<OtherSession[]>([]);

  const loadSessions = useCallback(() => {
    api<{ sessions: SessionInfo[]; others?: OtherSession[] }>('sessions')
      .then(r => {
        setSessions(r.sessions);
        setOthers(r.others ?? []);
      })
      .catch(onError);
  }, [onError]);
  useEffect(loadSessions, [loadSessions]);
  // Se actualiza sola cada minuto para ver quién entra y quién sale.
  useEffect(() => {
    const t = window.setInterval(loadSessions, 60_000);
    return () => window.clearInterval(t);
  }, [loadSessions]);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.next !== form.repeat) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }
    setBusy(true);
    try {
      await api('password', { method: 'POST', body: { current: form.current, next: form.next } });
      setForm({ current: '', next: '', repeat: '' });
      notify('Contraseña cambiada. Se cerraron tus otras sesiones.');
      loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar.');
    } finally {
      setBusy(false);
    }
  };

  const closeOthers = async () => {
    try {
      await api('sessions/close-others', { method: 'POST' });
      notify('Se cerraron las demás sesiones.');
      loadSessions();
    } catch (err) {
      onError(err);
    }
  };

  const closeOne = async (id: string) => {
    try {
      await api(`sessions/${id}/close`, { method: 'POST' });
      notify('Sesión cerrada en ese dispositivo.');
      loadSessions();
    } catch (err) {
      onError(err);
    }
  };

  const [forgetAsk, setForgetAsk] = useState(false);
  const forgetDevice = async () => {
    try {
      await api('forget-device', { method: 'POST' });
      window.location.replace('/');
    } catch (err) {
      onError(err);
    }
  };

  const logout = async () => {
    await api('logout', { method: 'POST' }).catch(() => {});
    onOut();
  };

  return (
    <>
      <SectionTitle title="Mi cuenta" />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Cambiar contraseña">
          <form onSubmit={change} className="max-w-sm space-y-4">
            <Text
              label="Contraseña actual"
              type="password"
              autoComplete="current-password"
              value={form.current}
              onChange={v => setForm({ ...form, current: v })}
              maxLength={200}
            />
            <Text
              label="Contraseña nueva"
              type="password"
              autoComplete="new-password"
              value={form.next}
              onChange={v => setForm({ ...form, next: v })}
              maxLength={200}
              hint={`Al menos ${PASSWORD_MIN} caracteres.`}
            />
            <Text
              label="Repite la nueva"
              type="password"
              autoComplete="new-password"
              value={form.repeat}
              onChange={v => setForm({ ...form, repeat: v })}
              maxLength={200}
            />
            {error && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800 ring-1 ring-inset ring-red-200">
                {error}
              </p>
            )}
            <Button type="submit" tone="primary" busy={busy} disabled={!form.current || !form.next}>
              Cambiar contraseña
            </Button>
          </form>
        </Panel>

        <Panel
          title="Sesiones abiertas"
          description="Se cierran solas a las 8 horas, o a los 30 minutos sin usar el panel."
          actions={
            sessions && sessions.length > 1 ? (
              <Button small onClick={() => void closeOthers()}>
                Cerrar las demás
              </Button>
            ) : undefined
          }
        >
          {!sessions ? (
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {sessions.map(s => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <MonitorSmartphone className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-bold text-ink">
                      {s.device} {s.current && <Badge tone="green">Esta</Badge>}
                    </p>
                    <p className="text-xs text-slate-500">
                      Activa {relative(s.lastSeen)} · entró {relative(s.createdAt)}
                    </p>
                  </div>
                  {!s.current && (
                    <Button small tone="ghost" onClick={() => void closeOne(s.id)}>
                      Cerrar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {sessions && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <Users className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Otros administradores conectados ({others.length})
              </p>
              {others.length === 0 ? (
                <p className="mt-1 text-sm text-slate-500">Ahora no hay nadie más en el panel.</p>
              ) : (
                <>
                  <ul className="mt-1 divide-y divide-slate-100">
                    {others.map((o, i) => (
                      <li key={`${o.name}-${o.createdAt}-${i}`} className="flex items-center gap-3 py-2.5">
                        <MonitorSmartphone className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-bold text-ink">
                            {o.name} <span className="font-normal text-slate-600">· {o.device}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Activa {relative(o.lastSeen)} · entró {relative(o.createdAt)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <Button className="mt-4" tone="ghost" Icon={LogOut} onClick={() => void logout()}>
            Salir de esta sesión
          </Button>
        </Panel>

        <Panel title="Acceso de este dispositivo" description="Si la computadora no es tuya, quítale el acceso cuando termines.">
          {forgetAsk ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-200">
              <span className="text-sm font-bold text-amber-900">Se cierra la sesión y /admin ya no abre en este navegador.</span>
              <Button small tone="danger" onClick={() => void forgetDevice()}>
                Quitar acceso
              </Button>
              <Button small tone="ghost" onClick={() => setForgetAsk(false)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button Icon={DoorClosed} onClick={() => setForgetAsk(true)}>
              Quitar acceso de este dispositivo
            </Button>
          )}
        </Panel>
      </div>
    </>
  );
}
