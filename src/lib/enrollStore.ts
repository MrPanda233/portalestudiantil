// Lo que el estudiante marca en "¿Qué puedo inscribir?". Se queda en su equipo: no se envía a ningún lado.
import { useCallback, useState } from 'react';

const KEY = 'inscripcion';

export interface Marks {
  done: string[]; // aprobadas
  pick: string[]; // las que piensa inscribir
}
interface Saved {
  career?: string;
  marks: Record<string, Marks>;
}

const codes = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : []);

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { career?: unknown; marks?: Record<string, Partial<Marks>> };
    return {
      career: typeof raw.career === 'string' ? raw.career : undefined,
      marks: Object.fromEntries(Object.entries(raw.marks ?? {}).map(([id, m]) => [id, { done: codes(m?.done), pick: codes(m?.pick) }])),
    };
  } catch {
    return { marks: {} };
  }
}

function write(value: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Sin espacio o en privado: sigue funcionando mientras la página esté abierta.
  }
}

// Desde la página de una carrera: la sección se abre con esa carrera puesta.
export const rememberCareer = (career: string) => write({ ...read(), career });

export function useEnrollMarks() {
  const [saved, setSaved] = useState(read);
  const change = useCallback((next: (prev: Saved) => Saved) => {
    setSaved(prev => {
      const value = next(prev);
      write(value);
      return value;
    });
  }, []);
  return { saved, change };
}
