// Guarda un archivo en las descargas del equipo.
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Algunos teléfonos tardan en leer el archivo: se suelta después.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
