// Con espacio que no se parte: el número y su unidad van en la misma línea.
export const fileSize = (bytes: number) =>
  bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))}\u00a0KB`
    : `${(bytes / 1_000_000).toLocaleString('es-VE', { maximumFractionDigits: 1 })}\u00a0MB`;
