// Tabla de calificación definitiva de la UNA. Cada fila es el total de objetivos evaluados (1, 2, 3...)
// y cada puesto, la nota con 1, 2, 3... objetivos logrados. No es una regla de tres: se copia tal cual.

const TABLE = [
  [10],
  [5, 10],
  [3, 6, 10],
  [3, 5, 7, 10],
  [2, 4, 6, 8, 10],
  [2, 3, 5, 6, 8, 10],
  [2, 3, 4, 5, 7, 9, 10],
  [2, 3, 4, 5, 6, 7, 9, 10],
  [1, 2, 3, 4, 5, 6, 8, 9, 10],
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10],
  [1, 2, 3, 3, 4, 5, 5, 6, 7, 8, 9, 10],
  [1, 2, 2, 3, 4, 4, 5, 6, 7, 8, 9, 9, 10],
  [1, 2, 2, 3, 4, 4, 5, 5, 6, 7, 8, 9, 10, 10],
  [1, 2, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8, 9, 10, 10],
  [1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 8, 10, 10],
  [1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 9, 10, 10],
  [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 10],
  [1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10, 10],
];

export const MAX_GOALS = TABLE.length;
export const PASS_GRADE = 6;

// Nota con `done` objetivos logrados de `total` evaluados. Sin valor si no está en la tabla.
export const gradeOf = (done: number, total: number): number | undefined => TABLE[total - 1]?.[done - 1];

// Con cuántos objetivos se aprueba.
export const goalsToPass = (total: number) => (TABLE[total - 1] ?? []).findIndex(g => g >= PASS_GRADE) + 1;

export const GRADES_INTRO = 'Pon cuántos objetivos te evaluaron y cuántos lograste, o toca la tabla.';
export const GRADES_NOTE = 'Sale de la tabla de calificación definitiva de la UNA. La nota que vale es la que publique la universidad.';
