// Sube una lista de notas. El PDF va tal cual y la foto se comprime antes; los dos viajan en trozos.
import type { ResultFile } from '../../shared/content';
import { FILE_MAX_BYTES, FILE_PART_BYTES } from '../../shared/files';
import { ApiError, api } from './api';
import { compressPhoto } from './photos';

const PHOTO_SIDE = 2200; // una lista tiene letra pequeña
const WAIT = 20_000;
const TRIES = 4;

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(blob);
  });

// Con muchos archivos seguidos el servidor pide esperar un momento.
async function send<T>(path: string, body: unknown): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await api<T>(path, { method: 'POST', body });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 429) || i === TRIES) throw err;
      await new Promise(done => setTimeout(done, WAIT));
    }
  }
}

export async function uploadFile(file: File): Promise<Pick<ResultFile, 'file' | 'kind' | 'bytes'>> {
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!pdf && !file.type.startsWith('image/')) throw new Error(`"${file.name}" no es un PDF ni una foto.`);
  if (pdf && file.size > FILE_MAX_BYTES) throw new Error(`"${file.name}" pesa más de ${FILE_MAX_BYTES / 1_000_000} MB.`);
  if (file.size === 0) throw new Error(`"${file.name}" está vacío.`);
  const blob: Blob = pdf ? file : (await compressPhoto(file, PHOTO_SIDE, FILE_PART_BYTES)).blob;
  const { id } = await send<{ id: number }>('files', { bytes: blob.size });
  let kind: ResultFile['kind'] = 'pdf';
  for (let n = 0; n * FILE_PART_BYTES < blob.size; n++) {
    const data = await base64(blob.slice(n * FILE_PART_BYTES, (n + 1) * FILE_PART_BYTES));
    const answer = await send<{ kind?: ResultFile['kind'] }>(`files/${id}/${n}`, { data });
    if (answer.kind) kind = answer.kind;
  }
  return { file: id, kind, bytes: blob.size };
}
