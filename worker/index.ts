// Servidor del sitio. Todo lo que no empieza por /api/ lo sirve Cloudflare como archivo estático.
//   /api/content    contenido público del sitio (carreras, cronograma, asesores, enlaces, ayuda)
//   /api/media/*    fotos del carrusel (worker/media.ts)
//   /api/news       novedades del administrador (worker/news.ts)
//   /api/comments/* comentarios (worker/comments.ts)
//   /api/admin/*    panel de administración (worker/admin.ts)
import { handleAdmin, handleDoor } from './admin';
import { handleComments } from './comments';
import { guard } from './guard';
import { handleMedia } from './media';
import { handlePublicNews } from './news';
import { handlePublicContent } from './content';
import { fail, signingKey, sitePage, type Env } from './http';

async function handleApi(request: Request, env: Env) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/content') return handlePublicContent(request, env);
  if (pathname.startsWith('/api/media/')) return handleMedia(request, env);
  if (pathname === '/api/news' || pathname.startsWith('/api/news/')) return handlePublicNews(request, env);
  if (pathname === '/api/comments' || pathname.startsWith('/api/comments/')) return handleComments(request, env, await signingKey(env));
  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, await signingKey(env));
  return fail('No encontrado.', 404);
}

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    try {
      const blocked = await guard(request, env);
      if (blocked) return blocked;
      if (pathname === '/admin' && (searchParams.has('llave') || searchParams.has('pase')))
        return await handleDoor(request, env, await signingKey(env));
      // Un archivo que no existe responde 404. Si respondiera la página, el navegador la guardaría un año
      // en lugar del archivo y el sitio le quedaría roto a quien entre justo cuando se publica.
      if (!pathname.startsWith('/api/')) return /\.[a-z0-9]+$/i.test(pathname) ? fail('No encontrado.', 404) : await sitePage(request, env);
      return await handleApi(request, env);
    } catch (error) {
      console.error('api', error);
      return fail('Algo falló en el servidor. Inténtalo más tarde.', 500);
    }
  },
} satisfies ExportedHandler<Env>;
