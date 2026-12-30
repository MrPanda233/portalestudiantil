// Límites de los archivos que se suben desde el panel. Van en trozos de texto (base64).
export const FILE_MAX_BYTES = 8_000_000;
export const FILE_PART_BYTES = 1_200_000; // múltiplo de 3: cada trozo se convierte por separado
export const FILE_PART_CHARS = (FILE_PART_BYTES / 3) * 4;
