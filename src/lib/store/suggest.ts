// Sugerencias del buscador: limpieza del texto y patrón seguro para ilike.
export const MIN_Q = 2;
export const MAX_Q = 60;

export function cleanQuery(raw: unknown): string {
  return (typeof raw === 'string' ? raw : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_Q);
}

/** "%texto%" con los comodines propios de LIKE (%, _ y \) escritos como texto normal. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
