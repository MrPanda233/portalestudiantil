// Cortafuegos de /api y /admin. Corta lo que no viene de un navegador y frena a quien pide demasiado seguido.
// Lo que se corta aquí no llega a la base de datos, pero Cloudflare igual lo cuenta como pedido del día.
// Para frenarlo antes de que cuente hace falta un dominio propio con las reglas de Cloudflare.
import { fail, json, type Env } from './http';
import { attackInUrl } from './attacks';
import { isBlocked } from './metrics';
import { isPaused, strike } from './mitigation';

// Programas y robots que no son un navegador. Un atacante puede disfrazarse, pero esto corta los scripts sencillos.
const NOT_A_BROWSER =
  /curl|wget|python|httpie|go-http|java\/|okhttp|libwww|scrapy|axios|node-fetch|undici|aiohttp|powershell|postman|insomnia|headless|phantom|selenium|puppeteer|playwright|masscan|nikto|sqlmap|zgrab/i;

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);

const tooMany = () => {
  const response = fail('Demasiadas solicitudes seguidas. Espera unos segundos e intenta de nuevo.', 429);
  response.headers.set('retry-after', '10');
  return response;
};

interface Cut {
  response: Response;
  reason: string; // sale en las métricas del panel
  attack?: string; // si además parece un ataque, cuál
}

const cut = (reason: string, response: Response, attack?: string): Cut => ({ reason, response, attack });

// Devuelve la respuesta y el motivo si hay que cortar el pedido; null si puede seguir.
export async function guard(request: Request, env: Env): Promise<Cut | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  const attack = attackInUrl(url);
  // La misma respuesta que da cualquier dirección que no existe: no da pistas.
  if (attack) {
    strike(request, env, attack);
    return cut('Intento de ataque', fail('No encontrado.', 404), attack);
  }
  if (!ALLOWED_METHODS.has(request.method)) return cut('Método no permitido', fail('Método no permitido.', 405));
  if (request.url.length > 2000) return cut('Dirección demasiado larga', fail('Dirección demasiado larga.', 414));

  const agent = request.headers.get('User-Agent') ?? '';
  if (agent.length < 10 || NOT_A_BROWSER.test(agent)) return cut('Programa o robot', fail('Acceso no permitido.', 403));
  // Otra página no puede usar el navegador del visitante para pedirle datos a la API.
  // /admin queda fuera: a ese enlace se llega desde WhatsApp u otro sitio.
  if (pathname.startsWith('/api/') && request.headers.get('Sec-Fetch-Site') === 'cross-site')
    return cut('Pedido desde otra página', fail('Acceso no permitido.', 403));

  // Al panel no se le aplica el bloqueo: ya está cerrado con la llave y un administrador no puede quedarse fuera.
  if (pathname !== '/admin' && !pathname.startsWith('/api/admin/')) {
    const blocked = () => json({ error: 'Acceso bloqueado.', blocked: true }, 403);
    if (await isBlocked(request, env)) return cut('IP bloqueada', blocked());
    if (await isPaused(request, env)) return cut('Pausa automática', blocked());
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const writes = request.method !== 'GET' && request.method !== 'HEAD';
  // Las fotos van aparte: una sola visita puede pedir muchas a la vez.
  const photo = /^\/api\/(news\/)?media\/\d+$/.test(pathname);
  const limiter =
    pathname === '/api/metrics' ? env.LIMITE_METRICAS : writes ? env.LIMITE_ESCRITURA : photo ? env.LIMITE_FOTOS : env.LIMITE_LECTURA;
  if (limiter) {
    const { success } = await limiter.limit({ key: ip });
    if (!success) return cut('Demasiados pedidos seguidos', tooMany(), 'Saturar el sitio');
  }
  return null;
}
