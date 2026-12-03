import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, Collection, Facets, Filters, Product, SearchResult } from './types.ts';
import { buildTree, expandSelection } from './category-tree.ts';

export const PAGE_SIZE = 24;
export const PRODUCT_FIELDS =
  'id, slug, name, description, price_usd, stock, is_featured, category_id, attributes, regular_price_usd, offer_percent, offer_ends_at';

type Db = SupabaseClient;

export async function attachImages(db: Db, products: Product[]): Promise<Product[]> {
  if (!products.length) return products;
  const { data } = await db
    .from('product_images')
    .select('product_id, path_full, path_thumb, alt, sort_order')
    .in('product_id', products.map((p) => p.id))
    .order('sort_order', { ascending: true });
  const by = new Map<string, NonNullable<typeof data>>();
  for (const im of data ?? []) {
    const list = by.get(im.product_id) ?? [];
    list.push(im);
    by.set(im.product_id, list);
  }
  return products.map((p) => ({ ...p, images: (by.get(p.id) as Product['images']) ?? [] }));
}

/** Categorías activas. Si la columna parent_id aún no existe (migración pendiente), funciona sin jerarquía. */
export async function getCategories(db: Db, tenantId: string): Promise<Category[]> {
  const run = (cols: string) =>
    db.from('categories').select(cols).eq('tenant_id', tenantId).eq('is_active', true)
      .order('sort_order', { ascending: true }).order('name', { ascending: true });
  let res = await run('id, name, slug, is_active, parent_id');
  if (res.error?.code === '42703') res = await run('id, name, slug, is_active'); // columna inexistente
  return (res.data as unknown as Category[]) ?? [];
}

export async function getCollections(db: Db, tenantId: string): Promise<Collection[]> {
  const { data } = await db.from('collections').select('id, name, slug, is_active')
    .eq('tenant_id', tenantId).eq('is_active', true)
    .order('sort_order', { ascending: true }).order('name', { ascending: true });
  return (data as Collection[]) ?? [];
}

export async function getFacets(db: Db, tenantId: string): Promise<Facets> {
  const empty: Facets = { ok: false, price: null, categories: [], collections: [], options: [] };
  const { data, error } = await db.rpc('catalog_facets', { p_tenant_id: tenantId });
  if (error || !data || typeof data !== 'object') return empty;
  const d = data as Record<string, any>;
  return {
    ok: true,
    price: d.price && d.price.min != null ? { min: Number(d.price.min), max: Number(d.price.max) } : null,
    categories: Array.isArray(d.categories) ? d.categories : [],
    collections: Array.isArray(d.collections) ? d.collections : [],
    options: Array.isArray(d.options) ? d.options : [],
  };
}

async function simpleList(db: Db, tenantId: string, opts: { featured?: boolean; limit: number; newest?: boolean }): Promise<Product[]> {
  let q = db.from('products').select(PRODUCT_FIELDS).eq('tenant_id', tenantId).eq('is_active', true);
  if (opts.featured) q = q.eq('is_featured', true);
  q = opts.newest
    ? q.order('created_at', { ascending: false })
    : q.order('sort_order', { ascending: true }).order('created_at', { ascending: false });
  const { data } = await q.limit(opts.limit);
  return attachImages(db, (data as Product[]) ?? []);
}

export const getFeatured = (db: Db, tenantId: string, limit = 8) => simpleList(db, tenantId, { featured: true, limit });
export const getNewest = (db: Db, tenantId: string, limit = 8) => simpleList(db, tenantId, { newest: true, limit });

/** Foto de portada por categoría = foto del primer producto. Un padre usa la de sus hijas si no tiene propia. */
export async function getCategoryCovers(db: Db, tenantId: string, categories: Category[]): Promise<Map<string, string>> {
  const { data: prods } = await db.from('products').select('id, category_id')
    .eq('tenant_id', tenantId).eq('is_active', true).not('category_id', 'is', null)
    .order('sort_order', { ascending: true }).order('created_at', { ascending: false }).limit(300);
  const firstProduct = new Map<string, string>();
  for (const p of prods ?? []) if (!firstProduct.has(p.category_id)) firstProduct.set(p.category_id, p.id);
  const ids = [...firstProduct.values()];
  if (!ids.length) return new Map();
  const { data: imgs } = await db.from('product_images').select('product_id, path_thumb, sort_order')
    .in('product_id', ids).order('sort_order', { ascending: true });
  const imgOf = new Map<string, string>();
  for (const im of imgs ?? []) if (im.path_thumb && !imgOf.has(im.product_id)) imgOf.set(im.product_id, im.path_thumb);
  const covers = new Map<string, string>();
  for (const [cat, prod] of firstProduct) if (imgOf.has(prod)) covers.set(cat, imgOf.get(prod)!);
  for (const root of buildTree(categories)) {
    if (!covers.has(root.id)) {
      const child = root.children.find((c) => covers.has(c.id));
      if (child) covers.set(root.id, covers.get(child.id)!);
    }
  }
  return covers;
}

/** Catálogo con filtros (RPC catalog_search). Elegir un padre incluye sus subcategorías. */
export async function searchCatalog(
  db: Db, tenantId: string, f: Filters, categories: Category[], collections: Collection[], pageSize = PAGE_SIZE,
): Promise<SearchResult> {
  const empty: SearchResult = { products: [], total: 0, page: f.page, pageSize };

  const categoryIds = expandSelection(buildTree(categories), f.cats);
  if (f.cats.length && !categoryIds.length) return empty;

  const colId = new Map(collections.map((c) => [c.slug, c.id]));
  const collectionIds = f.cols.map((s) => colId.get(s)).filter((x): x is string => Boolean(x));
  if (f.cols.length && !collectionIds.length) return empty;

  const { data, error } = await db.rpc('catalog_search', {
    p_tenant_id: tenantId,
    p_q: f.q || null,
    p_category_ids: categoryIds.length ? categoryIds : null,
    p_min_price: f.min,
    p_max_price: f.max,
    p_in_stock: f.stock,
    p_options: f.options,
    p_sort: f.sort,
    p_page: f.page,
    p_page_size: pageSize,
    p_show: f.show.length ? f.show : null,
    p_period: f.period,
    p_top: f.top ?? 24,
    ...(collectionIds.length ? { p_collection_ids: collectionIds } : {}),
  });
  if (error || !data || !Array.isArray((data as any).ids)) {
    if (error) console.error('catalog_search:', error.message);
    return empty;
  }
  const ids: string[] = (data as any).ids;
  if (!ids.length) return { ...empty, total: Number((data as any).total) || 0 };
  const { data: rows } = await db.from('products').select(PRODUCT_FIELDS)
    .eq('tenant_id', tenantId).eq('is_active', true).in('id', ids);
  const byId = new Map(((rows as Product[]) ?? []).map((p) => [p.id, p]));
  const ordered = ids.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  return { products: await attachImages(db, ordered), total: Number((data as any).total) || 0, page: f.page, pageSize };
}

export async function getProductBySlug(db: Db, tenantId: string, slug: string): Promise<Product | null> {
  const { data } = await db.from('products').select(PRODUCT_FIELDS)
    .eq('tenant_id', tenantId).eq('slug', slug).eq('is_active', true).maybeSingle();
  if (!data) return null;
  const [withImages] = await attachImages(db, [data as unknown as Product]);
  return withImages ?? null;
}

export async function getRelated(db: Db, tenantId: string, categoryId: string, excludeId: string, limit = 4): Promise<Product[]> {
  const { data } = await db.from('products').select(PRODUCT_FIELDS)
    .eq('tenant_id', tenantId).eq('is_active', true).eq('category_id', categoryId).neq('id', excludeId)
    .order('sort_order', { ascending: true }).limit(limit);
  return attachImages(db, ((data as unknown as Product[]) ?? []));
}
