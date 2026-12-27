// Cortafuegos de /api y /admin. Corta lo que no viene de un navegador y frena a quien pide demasiado seguido.
// Lo que se corta aquí no llega a la base de datos, pero Cloudflare igual lo cuenta como pedido del día.
// Para frenarlo antes de que cuente hace falta un dominio propio con las reglas de Cloudflare.
import { fail, type Env } from './http';

// Programas y robots que no son un navegador. Un atacante puede disfrazarse, pero esto corta los scripts sencillos.
const NOT_A_BROWSER =
  /curl|wget|python|httpie|go-http|java\/|okhttp|libwww|scrapy|axios|node-fetch|undici|aiohttp|powershell|postman|insomnia|headless|phantom|selenium|puppeteer|playwright|masscan|nikto|sqlmap|zgrab/i;

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);

const tooMany = () => {
  const response = fail('Demasiadas solicitudes seguidas. Espera unos segundos e intenta de nuevo.', 429);
  response.headers.set('retry-after', '10');
  return response;
};

// Devuelve una respuesta si hay que cortar el pedido; null si puede seguir.
export async function guard(request: Request, env: Env): Promise<Response | null> {
  if (!ALLOWED_METHODS.has(request.method)) return fail('Método no permitido.', 405);
  if (request.url.length > 2000) return fail('Dirección demasiado larga.', 414);

  const agent = request.headers.get('User-Agent') ?? '';
  if (agent.length < 10 || NOT_A_BROWSER.test(agent)) return fail('Acceso no permitido.', 403);
  // Otra página no puede usar el navegador del visitante para pedirle datos a la API.
  // /admin queda fuera: a ese enlace se llega desde WhatsApp u otro sitio.
  if (new URL(request.url).pathname.startsWith('/api/') && request.headers.get('Sec-Fetch-Site') === 'cross-site')
    return fail('Acceso no permitido.', 403);

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const writes = request.method !== 'GET' && request.method !== 'HEAD';
  // Las fotos van aparte: una sola visita puede pedir muchas a la vez.
  const photo = /^\/api\/(news\/)?media\/\d+$/.test(new URL(request.url).pathname);
  const limiter = writes ? env.LIMITE_ESCRITURA : photo ? env.LIMITE_FOTOS : env.LIMITE_LECTURA;
  if (limiter) {
    const { success } = await limiter.limit({ key: ip });
    if (!success) return tooMany();
  }
  return null;
}
