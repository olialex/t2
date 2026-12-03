import { route, type TenantCtx } from '../routes.ts';

const TARGET_RE = /^(catalog|cat:[a-z0-9-]{1,60}|col:[a-z0-9-]{1,60}|p:[a-z0-9-]{1,120}|show:featured|show:(trending|best|new):(7|30|90))$/;

export function cleanTarget(value: unknown, fallback = 'catalog'): string {
  let t = typeof value === 'string' ? value.trim() : '';
  if (t === 'featured') t = 'show:featured';
  return TARGET_RE.test(t) ? t : fallback;
}

/** Formato guardado ("cat:ropa", "show:best:30", "p:camisa") → URL de la tienda. */
export function targetHref(ctx: TenantCtx, target: unknown): string {
  const t = cleanTarget(target);
  if (t === 'catalog') return route(ctx, 'catalog');
  const [kind, a, b] = t.split(':') as [string, string, string | undefined];
  if (kind === 'cat') return route(ctx, 'catalog', undefined, { cat: a });
  if (kind === 'col') return route(ctx, 'catalog', undefined, { col: a });
  if (kind === 'p') return route(ctx, 'product', { slug: a });
  if (kind === 'show') return route(ctx, 'catalog', undefined, { show: a, period: b });
  return route(ctx, 'catalog');
}
