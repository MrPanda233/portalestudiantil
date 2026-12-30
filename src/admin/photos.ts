// Fotos de Novedades y del carrusel: se achican y comprimen en este navegador antes de subirlas,
// así una foto del teléfono de 5 MB queda en unos 200 KB y carga rápido para los estudiantes.
import { NEWS_IMAGE_BYTES, NEWS_IMAGE_SIDE, type NewsImage } from '../../shared/news';
import { ApiError } from './api';

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));

export async function compressPhoto(
  file: File,
  side = NEWS_IMAGE_SIDE,
  maxBytes = NEWS_IMAGE_BYTES,
): Promise<{ blob: Blob; w: number; h: number }> {
  if (!file.type.startsWith('image/')) throw new Error(`"${file.name}" no es una foto.`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`No se pudo abrir "${file.name}". Prueba con una foto JPG o PNG.`);
  }
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador no puede preparar la foto.');
  ctx.fillStyle = '#ffffff'; // las partes transparentes quedan blancas
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  for (const quality of [0.82, 0.72, 0.62, 0.5]) {
    let blob = await toBlob(canvas, 'image/webp', quality);
    // Safari viejo no sabe crear WebP: usa JPEG.
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= maxBytes) return { blob, w, h };
  }
  throw new Error(`"${file.name}" sigue pesando demasiado aun comprimida.`);
}

export async function uploadPhoto(file: File, path: 'news/media' | 'media' = 'news/media'): Promise<NewsImage> {
  const { blob, w, h } = await compressPhoto(file);
  const response = await fetch(`/api/admin/${path}?w=${w}&h=${h}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': blob.type, accept: 'application/json' },
    body: blob,
  }).catch(() => {
    throw new ApiError('Sin conexión. Revisa tu internet e intenta de nuevo.', 0);
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string; image?: NewsImage };
  if (!response.ok || !data.image) throw new ApiError(data.error ?? 'No se pudo subir la foto.', response.status);
  return data.image;
}
