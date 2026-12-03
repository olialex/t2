import type { APIRoute } from 'astro';
import { route } from '../../../lib/routes.ts';
import { sitemapXml } from '../../../lib/seo.ts';

export const prerender = false;

// Mapa del sitio de UNA tienda: inicio, catálogo y productos visibles.
export const GET: APIRoute = async ({ locals, url }) => {
  const tenant = locals.tenant!;
  const ctx = { slug: tenant.slug };
  const abs = (path: string) => new URL(path, url.origin).href;
  const { data } = await locals.supabase
    .from('products').select('slug, created_at').eq('tenant_id', tenant.id).eq('is_active', true)
    .order('created_at', { ascending: false }).limit(5000);
  const rows = (data ?? []) as Array<{ slug: string; created_at: string | null }>;
  const urls = [
    { loc: abs(route(ctx, 'home')) },
    { loc: abs(route(ctx, 'catalog')) },
    ...rows.map((p) => ({ loc: abs(route(ctx, 'product', { slug: p.slug })), lastmod: p.created_at })),
  ];
  return new Response(sitemapXml(urls), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=300' },
  });
};
