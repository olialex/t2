import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, Product, ProductImage } from '../catalog/types.ts';
import { attachImages } from '../catalog/queries.ts';
import { buildTree, expandSelection } from '../catalog/category-tree.ts';
import { LOW_STOCK, MAX_IMAGES, PRODUCT_PAGE_SIZE, isUuid, moveId, makePrimary, randomSuffix, slugify, type ProductFilters, type ProductValues } from './products.ts';

type Db = SupabaseClient;
export const IMAGE_BUCKET = 'product-images';

export interface PanelProduct extends Product { is_active: boolean }

const LIST_COLS = 'id, slug, name, description, price_usd, stock, is_featured, is_active, category_id, attributes, regular_price_usd, offer_percent, offer_ends_at';

/** TODAS las categorías (también las ocultas), con jerarquía si la columna existe. */
export async function getAllCategories(db: Db, tenantId: string): Promise<Category[]> {
  const run = (cols: string) => db.from('categories').select(cols).eq('tenant_id', tenantId).order('sort_order', { ascending: true }).order('name', { ascending: true });
  let res = await run('id, name, slug, is_active, parent_id');
  if (res.error?.code === '42703') res = await run('id, name, slug, is_active');
  return (res.data as unknown as Category[]) ?? [];
}

export async function listProducts(db: Db, tenantId: string, f: ProductFilters, categories: Category[]): Promise<{ rows: PanelProduct[]; total: number; failed: boolean }> {
  let q = db.from('products').select(LIST_COLS, { count: 'exact' }).eq('tenant_id', tenantId);
  if (f.q) q = q.ilike('name', `%${f.q}%`);
  if (f.cat) {
    const ids = expandSelection(buildTree(categories), [f.cat]);
    if (!ids.length) return { rows: [], total: 0, failed: false };
    q = q.in('category_id', ids);
  }
  if (f.estado === 'activos') q = q.eq('is_active', true);
  if (f.estado === 'ocultos') q = q.eq('is_active', false);
  if (f.estado === 'agotados') q = q.eq('stock', 0);
  if (f.estado === 'pocas') q = q.gt('stock', 0).lte('stock', LOW_STOCK);
  const from = (f.page - 1) * PRODUCT_PAGE_SIZE;
  const { data, count, error } = await q.order('name', { ascending: true }).range(from, from + PRODUCT_PAGE_SIZE - 1);
  if (error) return { rows: [], total: 0, failed: true };
  const rows = (await attachImages(db, (data ?? []) as unknown as Product[])) as PanelProduct[];
  return { rows, total: count ?? 0, failed: false };
}

export async function getProductForEdit(db: Db, tenantId: string, id: string): Promise<{ product: PanelProduct; images: Array<ProductImage & { id: string }> } | null> {
  if (!isUuid(id)) return null;
  const { data } = await db.from('products').select(LIST_COLS).eq('id', id).eq('tenant_id', tenantId).maybeSingle();
  if (!data) return null;
  return { product: data as unknown as PanelProduct, images: await listImages(db, tenantId, id) };
}

export async function listImages(db: Db, tenantId: string, productId: string): Promise<Array<ProductImage & { id: string }>> {
  const { data } = await db.from('product_images').select('id, product_id, path_full, path_thumb, alt, sort_order').eq('tenant_id', tenantId).eq('product_id', productId).order('sort_order', { ascending: true });
  return (data ?? []) as Array<ProductImage & { id: string }>;
}

async function categoryOk(db: Db, tenantId: string, categoryId: string | null): Promise<boolean> {
  if (!categoryId) return true;
  const { data } = await db.from('categories').select('id').eq('id', categoryId).eq('tenant_id', tenantId).maybeSingle();
  return !!data;
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

export async function createProduct(db: Db, tenantId: string, v: ProductValues): Promise<SaveResult> {
  if (!(await categoryOk(db, tenantId, v.category_id))) return { ok: false, error: 'categoria' };
  let slug = slugify(v.name);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await db.from('products').insert({ ...v, tenant_id: tenantId, slug }).select('id').single();
    if (!error && data) return { ok: true, id: (data as { id: string }).id };
    if (error?.code !== '23505') return { ok: false, error: 'guardar' };
    slug = `${slugify(v.name).slice(0, 50)}-${randomSuffix()}`; // el nombre ya existía: se añade un sufijo
  }
  return { ok: false, error: 'guardar' };
}

export async function updateProduct(db: Db, tenantId: string, id: string, v: ProductValues): Promise<SaveResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  if (!(await categoryOk(db, tenantId, v.category_id))) return { ok: false, error: 'categoria' };
  const { data, error } = await db.from('products').update(v).eq('id', id).eq('tenant_id', tenantId).select('id');
  if (error || !data?.length) return { ok: false, error: 'guardar' };
  return { ok: true, id };
}

export async function setActive(db: Db, tenantId: string, id: string, active: boolean): Promise<boolean> {
  if (!isUuid(id)) return false;
  const { data, error } = await db.from('products').update({ is_active: active }).eq('id', id).eq('tenant_id', tenantId).select('id');
  return !error && !!data?.length;
}

/** ¿Alguna otra pieza (otro producto o la biblioteca de la tienda) usa este archivo? Entonces NO se borra de Storage. */
async function fileStillUsed(db: Db, tenantId: string, pathFull: string, exceptImageId?: string): Promise<boolean> {
  const [lib, used] = await Promise.all([
    db.from('media_files').select('id').eq('tenant_id', tenantId).eq('path_full', pathFull).limit(1),
    db.from('product_images').select('id').eq('tenant_id', tenantId).eq('path_full', pathFull).limit(5),
  ]);
  const others = (used.data ?? []).filter((r: { id: string }) => r.id !== exceptImageId);
  return (lib.data?.length ?? 0) > 0 || others.length > 0;
}

const ownPaths = (...p: Array<string | null | undefined>): string[] => p.filter((x): x is string => !!x && !x.startsWith('https://'));

export async function deleteProduct(db: Db, tenantId: string, id: string): Promise<{ ok: true } | { ok: false; error: 'pedidos' | 'guardar' | 'invalido' }> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { data: imgs } = await db.from('product_images').select('id, path_full, path_thumb').eq('product_id', id).eq('tenant_id', tenantId);
  const { error } = await db.from('products').delete().eq('id', id).eq('tenant_id', tenantId);
  if (error) return { ok: false, error: error.code === '23503' ? 'pedidos' : 'guardar' }; // 23503 = ya está en pedidos
  const own = (imgs ?? []) as Array<{ id: string; path_full: string | null; path_thumb: string | null }>;
  const toRemove: string[] = [];
  for (const im of own) {
    if (im.path_full && !(await fileStillUsed(db, tenantId, im.path_full, im.id))) toRemove.push(...ownPaths(im.path_full, im.path_thumb));
  }
  if (toRemove.length) await db.storage.from(IMAGE_BUCKET).remove(toRemove);
  return { ok: true };
}

// ───── Fotos ─────
export type ImageResult = { ok: true; images: Array<ProductImage & { id: string }> } | { ok: false; error: string; status: number };

export async function addImage(db: Db, tenantId: string, productId: string, full: Uint8Array, thumb: Uint8Array): Promise<ImageResult> {
  const { data: product } = await db.from('products').select('id, name').eq('id', productId).eq('tenant_id', tenantId).maybeSingle();
  if (!product) return { ok: false, error: 'Producto no encontrado.', status: 404 };
  const existing = await listImages(db, tenantId, productId);
  if (existing.length >= MAX_IMAGES) return { ok: false, error: `Máximo ${MAX_IMAGES} fotos por producto.`, status: 400 };
  const next = existing.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;

  const name = crypto.randomUUID();
  const pathFull = `${tenantId}/${productId}/${name}.webp`;
  const pathThumb = `${tenantId}/${productId}/${name}_t.webp`;
  const opts = { contentType: 'image/webp', cacheControl: '31536000' };
  const up1 = await db.storage.from(IMAGE_BUCKET).upload(pathFull, full, opts);
  const up2 = up1.error ? up1 : await db.storage.from(IMAGE_BUCKET).upload(pathThumb, thumb, opts);
  if (up1.error || up2.error) {
    await db.storage.from(IMAGE_BUCKET).remove([pathFull, pathThumb]);
    return { ok: false, error: 'No se pudo subir la foto.', status: 500 };
  }
  const { error } = await db.from('product_images').insert({ tenant_id: tenantId, product_id: productId, path_full: pathFull, path_thumb: pathThumb, sort_order: next });
  if (error) {
    await db.storage.from(IMAGE_BUCKET).remove([pathFull, pathThumb]);
    return { ok: false, error: 'No se pudo guardar la foto.', status: 500 };
  }
  return { ok: true, images: await listImages(db, tenantId, productId) };
}

async function ownImage(db: Db, tenantId: string, imageId: string) {
  if (!isUuid(imageId)) return null;
  const { data } = await db.from('product_images').select('id, product_id, path_full, path_thumb').eq('id', imageId).eq('tenant_id', tenantId).maybeSingle();
  return (data as { id: string; product_id: string; path_full: string | null; path_thumb: string | null } | null) ?? null;
}

async function saveOrder(db: Db, tenantId: string, ids: string[]): Promise<boolean> {
  for (let i = 0; i < ids.length; i++) {
    const { error } = await db.from('product_images').update({ sort_order: i }).eq('id', ids[i]!).eq('tenant_id', tenantId);
    if (error) return false;
  }
  return true;
}

export async function changeImage(
  db: Db, tenantId: string, imageId: string,
  action: { type: 'delete' } | { type: 'primary' } | { type: 'up' | 'down' } | { type: 'alt'; alt: string },
): Promise<ImageResult> {
  const img = await ownImage(db, tenantId, imageId);
  if (!img) return { ok: false, error: 'Foto no encontrada.', status: 404 };
  const fail = (error: string): ImageResult => ({ ok: false, error, status: 500 });

  if (action.type === 'delete') {
    const { error } = await db.from('product_images').delete().eq('id', img.id).eq('tenant_id', tenantId);
    if (error) return fail('No se pudo borrar la foto.');
    if (img.path_full && !(await fileStillUsed(db, tenantId, img.path_full))) await db.storage.from(IMAGE_BUCKET).remove(ownPaths(img.path_full, img.path_thumb));
    // Las que quedan se renumeran para que no haya huecos
    const left = await listImages(db, tenantId, img.product_id);
    await saveOrder(db, tenantId, left.map((i) => i.id));
  } else if (action.type === 'alt') {
    const { error } = await db.from('product_images').update({ alt: action.alt || null }).eq('id', img.id).eq('tenant_id', tenantId);
    if (error) return fail('No se pudo guardar la descripción.');
  } else {
    const ids = (await listImages(db, tenantId, img.product_id)).map((i) => i.id);
    const ordered = action.type === 'primary' ? makePrimary(ids, img.id) : moveId(ids, img.id, action.type);
    if (!(await saveOrder(db, tenantId, ordered))) return fail('No se pudo cambiar el orden.');
  }
  return { ok: true, images: await listImages(db, tenantId, img.product_id) };
}

// ───── Inventario ─────
export async function canAdjustStock(db: Db, tenantId: string): Promise<boolean> {
  const { data } = await db.rpc('can_adjust_stock', { p_tenant_id: tenantId });
  return data === true;
}

export type StockResult = { ok: true; stock: number } | { ok: false; error: 'invalido' | 'permiso' | 'noexiste' | 'fallo' };

/** Pasa por la función SQL adjust_stock: revisa el rol y deja el cambio anotado (quién, cuándo, de cuánto a cuánto). */
export async function adjustStock(db: Db, tenantId: string, productId: string, raw: unknown, reason?: string | null): Promise<StockResult> {
  const text = String(raw ?? '').trim();
  if (!isUuid(productId) || !/^\d{1,7}$/.test(text)) return { ok: false, error: 'invalido' };
  const { error } = await db.rpc('adjust_stock', { p_tenant_id: tenantId, p_product_id: productId, p_new_stock: Number(text), p_reason: reason ?? null });
  if (error) {
    const m = error.message ?? '';
    return { ok: false, error: m.includes('not_found') ? 'noexiste' : m.includes('forbidden') ? 'permiso' : 'fallo' };
  }
  return { ok: true, stock: Number(text) };
}

export const STOCK_MESSAGES: Record<string, string> = {
  invalido: 'Escribe un número entero (0 o más).',
  permiso: 'No tienes permiso para cambiar existencias.',
  noexiste: 'Ese producto ya no existe.',
  fallo: 'No se pudo guardar el cambio.',
};

export async function listInventory(db: Db, tenantId: string, q: string): Promise<Array<{ id: string; name: string; price_usd: number | string; stock: number | null; is_active: boolean }>> {
  let query = db.from('products').select('id, name, price_usd, stock, is_active').eq('tenant_id', tenantId);
  if (q) query = query.ilike('name', `%${q}%`);
  const { data } = await query.order('name', { ascending: true }).limit(200);
  return (data ?? []) as never;
}

export async function recentStockMoves(db: Db, tenantId: string, limit = 10) {
  const { data } = await db.from('stock_movements').select('created_at, old_stock, new_stock, user_email, products(name)').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(limit);
  return (data ?? []) as unknown as Array<{ created_at: string; old_stock: number | null; new_stock: number; user_email: string | null; products: { name: string } | { name: string }[] | null }>;
}
