// Captcha propio en la entrada del panel: una imagen con 6 letras que se piden al servidor.
// Cada imagen sirve para un solo intento; tras cualquier error se carga otra.
import { useCallback, useEffect, useId, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { CaptchaChallenge } from '../../shared/comments';
import { api } from './api';

export type CaptchaValue = { captcha: string; captchaAnswer: string };

export function Captcha({ round, onChange }: { round: number; onChange: (value: CaptchaValue | null) => void }) {
  const id = useId();
  const [challenge, setChallenge] = useState<CaptchaChallenge | null>(null);
  const [answer, setAnswer] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    setAnswer('');
    onChange(null);
    try {
      setChallenge(await api<CaptchaChallenge>('captcha'));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [onChange]);

  useEffect(() => {
    void load();
  }, [load, round]);

  const type = (value: string) => {
    const clean = value
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, challenge?.length ?? 6);
    setAnswer(clean);
    onChange(challenge && clean.length === challenge.length ? { captcha: challenge.token, captchaAnswer: clean } : null);
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-ink">
        Verificación de seguridad
      </label>
      <div className="flex items-center gap-2">
        <div className="flex h-14 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-slate-100 ring-1 ring-inset ring-slate-200">
          {state === 'ready' && challenge ? (
            <img
              src={challenge.image}
              width={challenge.width}
              height={challenge.height}
              alt="Imagen con letras para escribir abajo"
              className="h-14 w-auto max-w-full select-none"
              draggable={false}
            />
          ) : state === 'loading' ? (
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" />
          ) : (
            <span className="px-2 text-center text-xs text-red-800">No se pudo cargar. Toca el botón para reintentar.</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={state === 'loading'}
          aria-label="Cambiar imagen"
          title="Cambiar imagen"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-blue-50 hover:text-brand-700 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <input
        id={id}
        value={answer}
        onChange={e => type(e.target.value)}
        disabled={state !== 'ready'}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        inputMode="text"
        maxLength={challenge?.length ?? 6}
        placeholder="Escribe las letras"
        aria-describedby={`${id}-hint`}
        className="mt-2 min-h-11 w-full rounded-xl bg-white px-3 py-2 font-mono text-base uppercase tracking-[0.3em] text-ink ring-1 ring-inset ring-slate-300 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-700 disabled:bg-slate-50"
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
        Da igual mayúsculas o minúsculas. Si no se lee, cambia la imagen.
      </p>
    </div>
  );
}
