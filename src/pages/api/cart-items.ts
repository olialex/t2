import type { APIRoute } from 'astro';
import { createPublicClient } from '../../lib/supabase.ts';
import { attachImages } from '../../lib/catalog/queries.ts';
import { storageUrl } from '../../lib/catalog/product.ts';
import type { Product, Tenant } from '../../lib/catalog/types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,60}$/;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Nombre, precio y stock ACTUALES de los productos del carrito (el navegador puede tener datos viejos). */
export const GET: APIRoute = async ({ url }) => {
  const slug = url.searchParams.get('tenant') ?? '';
  const ids = (url.searchParams.get('ids') ?? '').split(',').filter((id) => UUID.test(id)).slice(0, 50);
  if (!SLUG.test(slug)) return json({ error: 'Tienda inválida.' }, 400);
  if (!ids.length) return json({ items: [] });

  const db = createPublicClient();
  const { data: tenant } = await db.from('tenants').select('id, status').eq('slug', slug).maybeSingle<Pick<Tenant, 'id' | 'status'>>();
  if (!tenant || tenant.status !== 'active') return json({ error: 'Tienda no encontrada.' }, 404);

  const { data } = await db.from('products').select('id, slug, name, price_usd, stock')
    .eq('tenant_id', tenant.id).eq('is_active', true).in('id', ids);
  const products = await attachImages(db, ((data as unknown as Product[]) ?? []));
  return json({
    items: products.map((p) => ({
      id: p.id, slug: p.slug, name: p.name, priceUsd: Number(p.price_usd), stock: p.stock,
      image: storageUrl(import.meta.env.PUBLIC_SUPABASE_URL, p.images?.[0]?.path_thumb),
    })),
  });
};
