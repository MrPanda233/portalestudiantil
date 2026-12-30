// Servidor del sitio. Todo lo que no empieza por /api/ lo sirve Cloudflare como archivo estático.
//   /api/content    contenido público del sitio (carreras, cronograma, asesores, enlaces, ayuda)
//   /api/media/*    fotos del carrusel (worker/media.ts)
//   /api/archivos/* listas de notas (worker/files.ts)
//   /api/news       novedades del administrador (worker/news.ts)
//   /api/comments/* comentarios (worker/comments.ts)
//   /api/metrics    visitas y clics (worker/metrics.ts)
//   /api/admin/*    panel de administración (worker/admin.ts)
import { handleAdmin, handleDoor } from './admin';
import { handleComments } from './comments';
import { waitUntil } from 'cloudflare:workers';
import { attackInBody } from './attacks';
import { handleFile } from './files';
import { guard } from './guard';
import { handleMedia } from './media';
import { handleReport, recordAttack, recordRequest } from './metrics';
import { handlePublicNews } from './news';
import { handlePublicContent } from './content';
import { fail, signingKey, sitePage, type Env } from './http';

async function handleApi(request: Request, env: Env) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/content') return handlePublicContent(request, env);
  if (pathname === '/api/metrics') return handleReport(request, env);
  if (pathname.startsWith('/api/media/')) return handleMedia(request, env);
  if (pathname.startsWith('/api/archivos/')) return handleFile(request, env);
  if (pathname === '/api/news' || pathname.startsWith('/api/news/')) return handlePublicNews(request, env);
  if (pathname === '/api/comments' || pathname.startsWith('/api/comments/')) return handleComments(request, env, await signingKey(env));
  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, await signingKey(env));
  return fail('No encontrado.', 404);
}

async function answer(request: Request, env: Env) {
  const { pathname, searchParams } = new URL(request.url);
  if (pathname === '/admin' && (searchParams.has('llave') || searchParams.has('pase')))
    return handleDoor(request, env, await signingKey(env));
  // Un archivo que no existe responde 404. Si respondiera la página, el navegador la guardaría un año
  // en lugar del archivo y el sitio le quedaría roto a quien entre justo cuando se publica.
  if (!pathname.startsWith('/api/')) return /\.[a-z0-9]+$/i.test(pathname) ? fail('No encontrado.', 404) : sitePage(request, env);
  return handleApi(request, env);
}

// Los textos que manda la gente se guardan sin riesgo; aquí solo se mira si traían un ataque, para contarlo.
function watchBody(request: Request, env: Env) {
  const { pathname } = new URL(request.url);
  const open = pathname.startsWith('/api/comments') || pathname === '/api/admin/login' || pathname === '/api/admin/setup';
  const size = Number(request.headers.get('content-length'));
  if (request.method !== 'POST' || !open || !size || size > 6000) return;
  const copy = request.clone();
  waitUntil(
    copy
      .text()
      .then(text => {
        const attack = attackInBody(text);
        if (attack) recordAttack(copy, env, `${attack} en un formulario`);
      })
      .catch(() => {}),
  );
}

export default {
  async fetch(request, env) {
    const start = Date.now();
    let response: Response;
    let reason: string | undefined;
    try {
      const cut = await guard(request, env);
      reason = cut?.reason;
      if (cut?.attack) recordAttack(request, env, cut.attack);
      if (!cut) watchBody(request, env);
      response = cut?.response ?? (await answer(request, env));
    } catch (error) {
      console.error('api', error);
      response = fail('Algo falló en el servidor. Inténtalo más tarde.', 500);
    }
    recordRequest(request, env, response.status, Date.now() - start, reason);
    return response;
  },
} satisfies ExportedHandler<Env>;
