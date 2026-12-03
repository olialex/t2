// Qué páginas de la tienda puede guardar el borde de Cloudflare unos segundos.
// Solo las que se ven igual para todos: inicio, catálogo (con sus filtros en la URL) y ficha de producto.
export const PUBLIC_CACHE = 'public, max-age=20, s-maxage=30, stale-while-revalidate=120';

/** `rest` es lo que sigue a /t/<slug> (ver parseTenantPath). */
export function isCacheablePage(rest: string): boolean {
  return rest === '/' || rest === '/catalogo' || /^\/producto\/[^/]+$/.test(rest);
}
