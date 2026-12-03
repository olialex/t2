// Resolución del negocio (tenant) a partir de la URL.
// Hoy: /t/<slug> (tienda) y /panel/<slug> (panel). Mañana: host / dominio propio,
// cambiando solo este archivo y routes.ts.

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_RE.test(value);
}

export type TenantRoute =
  | { area: 'store'; slug: string; rest: string }
  | { area: 'panel'; slug: string; rest: string };

/** "/t/mi-tienda/producto/x" → { area:'store', slug:'mi-tienda', rest:'/producto/x' } */
export function parseTenantPath(pathname: string): TenantRoute | null {
  const m = /^\/(t|panel)\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!m) return null;
  const slug = decodeURIComponent(m[2]!);
  if (!isValidSlug(slug)) return null;
  return { area: m[1] === 't' ? 'store' : 'panel', slug, rest: m[3] ?? '/' };
}
