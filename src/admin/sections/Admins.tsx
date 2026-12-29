// Administradores: quién está en el panel, desde dónde, y quitar o devolver el acceso.
import { useEffect, useState } from 'react';
import { MonitorSmartphone, ShieldCheck, ShieldOff } from 'lucide-react';
import type { AdminAccount } from '../../../shared/admin';
import { api, dateTime, relative } from '../api';
import { Badge, Button, Panel, useDraft } from '../ui';

export default function Admins({
  tick,
  place,
  onError,
}: {
  tick: number; // cambia con cada refresco de las métricas
  place: (country: string, city: string) => string;
  onError: (err: unknown) => void;
}) {
  const { notify } = useDraft();
  const [list, setList] = useState<AdminAccount[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ accounts: AdminAccount[] }>('accounts')
      .then(r => !cancelled && setList(r.accounts))
      .catch(err => {
        if (!cancelled) onError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [tick, onError]);

  const run = async (target: string, action: 'off' | 'on' | 'close', done: string) => {
    setBusy(target);
    try {
      const { accounts } = await api<{ accounts: AdminAccount[] }>(`accounts/${target}/${action}`, { method: 'POST' });
      setList(accounts);
      notify(done);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
      setAsking(null);
    }
  };

  if (!list)
    return (
      <Panel title="Administradores">
        <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
      </Panel>
    );

  const inside = list.filter(a => a.sessions.length > 0).length;
  const mine = list.some(a => a.you && a.main);
  return (
    <Panel
      title="Administradores"
      description={`${inside} de ${list.length} en el panel ahora.${mine ? '' : ' Solo la cuenta principal puede quitar accesos.'}`}
    >
      <ul className="divide-y divide-slate-100">
        {list.map(a => (
          <li key={a.username} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 text-sm">
                <p className="flex flex-wrap items-center gap-1.5 font-bold text-ink">
                  {a.name}
                  {a.you && <Badge>Tú</Badge>}
                  {a.main && <Badge tone="blue">Cuenta principal</Badge>}
                  {a.off ? <Badge tone="red">Sin acceso</Badge> : a.sessions.length > 0 && <Badge tone="green">En el panel</Badge>}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Usuario {a.username}.{' '}
                  {a.off
                    ? `${a.off.by} le quitó el acceso el ${dateTime(a.off.at)}`
                    : a.lastLogin
                      ? `Entró por última vez ${relative(a.lastLogin)}`
                      : 'No hay entradas anotadas'}
                </p>
              </div>
              {mine && !a.you && asking !== a.username && (
                <Button
                  small
                  Icon={a.off ? ShieldCheck : ShieldOff}
                  busy={busy === a.username}
                  onClick={() => (a.off ? void run(a.username, 'on', `${a.name} ya puede entrar.`) : setAsking(a.username))}
                >
                  {a.off ? 'Devolver acceso' : 'Quitar acceso'}
                </Button>
              )}
            </div>
            {asking === a.username && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-200">
                <span className="text-sm font-bold text-amber-950">
                  {a.name} sale del panel ahora mismo y no puede entrar hasta que le devuelvas el acceso. Lo que publicó se queda.
                </span>
                <Button
                  small
                  tone="danger"
                  busy={busy === a.username}
                  onClick={() => void run(a.username, 'off', `${a.name} ya no tiene acceso.`)}
                >
                  Quitar acceso
                </Button>
                <Button small tone="ghost" onClick={() => setAsking(null)}>
                  Cancelar
                </Button>
              </div>
            )}
            {a.sessions.length > 0 && (
              <ul className="mt-2 space-y-2">
                {a.sessions.map(s => {
                  const [country, city] = s.place.split('|');
                  return (
                    <li key={s.id} className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                      <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-slate-800">
                          {s.device}
                          {s.current && ' (esta)'}
                        </p>
                        <p className="break-words text-xs text-slate-600">
                          {s.ip
                            ? `${place(country, city)}, ${s.ip}${s.isp ? `, ${s.isp}` : ''}`
                            : 'El lugar aparece cuando vuelva a usar el panel'}
                        </p>
                        <p className="text-xs text-slate-600">
                          Activa {relative(s.lastSeen)}, entró {relative(s.createdAt)}
                        </p>
                      </div>
                      {mine && !s.current && (
                        <Button small tone="ghost" busy={busy === s.id} onClick={() => void run(s.id, 'close', 'Sesión cerrada.')}>
                          Cerrar
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
