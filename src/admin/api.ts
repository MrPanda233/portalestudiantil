// Llamadas al servidor del panel. La cookie de sesión viaja sola (HttpOnly); JavaScript nunca la ve.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  return readAnswer<T>(
    fetch(`/api/admin/${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers:
        options.body !== undefined || (options.method && options.method !== 'GET')
          ? { 'content-type': 'application/json', accept: 'application/json' }
          : { accept: 'application/json' },
      body: options.body !== undefined ? JSON.stringify(options.body) : options.method && options.method !== 'GET' ? '{}' : undefined,
    }),
  );
}

export async function readAnswer<T>(request: Promise<Response>): Promise<T> {
  const response = await request.catch(() => {
    throw new ApiError('Sin conexión. Revisa tu internet e intenta de nuevo.', 0);
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(typeof data.error === 'string' ? data.error : 'Algo falló. Intenta de nuevo.', response.status, data);
  }
  return data as T;
}

export const dateTime = (ms: number) =>
  new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms);

export const relative = (ms: number) => {
  const diff = Date.now() - ms;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return dateTime(ms);
};
