import type { APIRoute } from 'astro';
import { formatUsd } from '../../../lib/money.ts';
import { route } from '../../../lib/routes.ts';
import { cleanQuery, likePattern, MIN_Q } from '../../../lib/store/suggest.ts';

export const prerender = false;

// Sugerencias mientras se escribe en el buscador: hasta 6 productos activos cuyo nombre contiene el texto.
export const GET: APIRoute = async ({ locals, url }) => {
  const tenant = locals.tenant!;
  const q = cleanQuery(url.searchParams.get('q'));
  const headers = { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' };
  if (q.length < MIN_Q) return new Response('[]', { headers });
  const { data } = await locals.supabase
    .from('products').select('name, slug, price_usd')
    .eq('tenant_id', tenant.id).eq('is_active', true).ilike('name', likePattern(q))
    .order('name').limit(6);
  const rows = (data ?? []) as Array<{ name: string; slug: string; price_usd: number | string }>;
  return new Response(JSON.stringify(rows.map((p) => ({ name: p.name, price: formatUsd(p.price_usd), href: route({ slug: tenant.slug }, 'product', { slug: p.slug }) }))), { headers });
};
