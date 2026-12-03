import type { SupabaseClient } from '@supabase/supabase-js';
import { MAX_COLLECTIONS, MAX_PER_PRODUCT, cleanCollectionName, diffMembership, isMissingTable, uniqueUuids } from './collections.ts';
import { isUuid, randomSuffix, slugify } from './products.ts';

type Db = SupabaseClient;
export interface PanelCollection { id: string; name: string; slug: string; is_active: boolean }
export type ColResult = { ok: true; id?: string } | { ok: false; error: string };

const fail = (e: { code?: string; message?: string } | null | undefined): ColResult => ({ ok: false, error: isMissingTable(e) ? 'migracion' : 'guardar' });

/** Todas las colecciones (también las ocultas). Si la migración no está aplicada devuelve {missing:true}. */
export async function listCollections(db: Db, tenantId: string): Promise<{ rows: PanelCollection[]; counts: Map<string, number>; missing: boolean }> {
  const { data, error } = await db.from('collections').select('id, name, slug, is_active').eq('tenant_id', tenantId).order('sort_order', { ascending: true }).order('name', { ascending: true }).limit(200);
  if (error) return { rows: [], counts: new Map(), missing: isMissingTable(error) };
  const links = await db.from('product_collections').select('collection_id').eq('tenant_id', tenantId).limit(20000);
  const counts = new Map<string, number>();
  for (const r of (links.data ?? []) as Array<{ collection_id: string }>) counts.set(r.collection_id, (counts.get(r.collection_id) ?? 0) + 1);
  return { rows: (data ?? []) as PanelCollection[], counts, missing: false };
}

export async function createCollection(db: Db, tenantId: string, rawName: unknown): Promise<ColResult> {
  const name = cleanCollectionName(rawName);
  if (!name) return { ok: false, error: 'nombre' };
  const { count } = await db.from('collections').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId);
  if ((count ?? 0) >= MAX_COLLECTIONS) return { ok: false, error: 'limite' };
  let slug = slugify(name);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await db.from('collections').insert({ tenant_id: tenantId, name, slug }).select('id').single();
    if (!error && data) return { ok: true, id: (data as { id: string }).id };
    if (error?.code === '23505' && /name/.test(error.message ?? '')) return { ok: false, error: 'repetida' };
    if (error?.code !== '23505') return fail(error);
    slug = `${slugify(name).slice(0, 50)}-${randomSuffix()}`;
  }
  return { ok: false, error: 'guardar' };
}

export async function renameCollection(db: Db, tenantId: string, id: string, rawName: unknown): Promise<ColResult> {
  const name = cleanCollectionName(rawName);
  if (!name) return { ok: false, error: 'nombre' };
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { data, error } = await db.from('collections').update({ name }).eq('id', id).eq('tenant_id', tenantId).select('id');
  if (error?.code === '23505') return { ok: false, error: 'repetida' };
  if (error) return fail(error);
  return data?.length ? { ok: true, id } : { ok: false, error: 'invalido' };
}

export async function setCollectionActive(db: Db, tenantId: string, id: string, active: boolean): Promise<ColResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { data, error } = await db.from('collections').update({ is_active: active }).eq('id', id).eq('tenant_id', tenantId).select('id');
  if (error) return fail(error);
  return data?.length ? { ok: true, id } : { ok: false, error: 'invalido' };
}

/** Los productos no se tocan: solo dejan de estar en la colección. */
export async function deleteCollection(db: Db, tenantId: string, id: string): Promise<ColResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { error } = await db.from('collections').delete().eq('id', id).eq('tenant_id', tenantId);
  return error ? fail(error) : { ok: true };
}

export async function collectionMembers(db: Db, tenantId: string, id: string): Promise<string[]> {
  const { data } = await db.from('product_collections').select('product_id').eq('tenant_id', tenantId).eq('collection_id', id).limit(20000);
  return ((data ?? []) as Array<{ product_id: string }>).map((r) => r.product_id);
}

const chunks = <T,>(list: T[], n = 200): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/** Cambia los productos de una colección, tocando SOLO los que se mostraron en pantalla. */
export async function setCollectionProducts(db: Db, tenantId: string, id: string, shownRaw: unknown[], checkedRaw: unknown[]): Promise<ColResult & { count?: number }> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { data: col } = await db.from('collections').select('id').eq('id', id).eq('tenant_id', tenantId).maybeSingle();
  if (!col) return { ok: false, error: 'invalido' };

  const shown = uniqueUuids(shownRaw);
  // Solo productos de ESTA tienda (nunca se confía en los ids que manda el navegador)
  const valid: string[] = [];
  for (const part of chunks(shown)) {
    const { data } = await db.from('products').select('id').eq('tenant_id', tenantId).in('id', part);
    valid.push(...((data ?? []) as Array<{ id: string }>).map((p) => p.id));
  }
  const have = await collectionMembers(db, tenantId, id);
  const { add, remove } = diffMembership(valid, uniqueUuids(checkedRaw), have);

  for (const part of chunks(remove)) {
    const { error } = await db.from('product_collections').delete().eq('tenant_id', tenantId).eq('collection_id', id).in('product_id', part);
    if (error) return fail(error);
  }
  for (const part of chunks(add)) {
    const { error } = await db.from('product_collections').insert(part.map((product_id) => ({ tenant_id: tenantId, product_id, collection_id: id })));
    if (error) return fail(error);
  }
  return { ok: true, count: have.length + add.length - remove.length };
}

/** Colecciones de UN producto (para el formulario de producto). */
export async function productCollectionIds(db: Db, tenantId: string, productId: string): Promise<string[]> {
  const { data } = await db.from('product_collections').select('collection_id').eq('tenant_id', tenantId).eq('product_id', productId);
  return ((data ?? []) as Array<{ collection_id: string }>).map((r) => r.collection_id);
}

/** Deja al producto en exactamente estas colecciones (máx. 12, solo de esta tienda). */
export async function setProductCollections(db: Db, tenantId: string, productId: string, raw: unknown[]): Promise<ColResult> {
  if (!isUuid(productId)) return { ok: false, error: 'invalido' };
  const wanted = uniqueUuids(raw, MAX_PER_PRODUCT);
  let valid: string[] = [];
  if (wanted.length) {
    const { data } = await db.from('collections').select('id').eq('tenant_id', tenantId).in('id', wanted);
    valid = ((data ?? []) as Array<{ id: string }>).map((c) => c.id);
  }
  const have = await productCollectionIds(db, tenantId, productId);
  const remove = have.filter((c) => !valid.includes(c));
  const add = valid.filter((c) => !have.includes(c));
  if (remove.length) {
    const { error } = await db.from('product_collections').delete().eq('tenant_id', tenantId).eq('product_id', productId).in('collection_id', remove);
    if (error) return fail(error);
  }
  if (add.length) {
    const { error } = await db.from('product_collections').insert(add.map((collection_id) => ({ tenant_id: tenantId, product_id: productId, collection_id })));
    if (error) return fail(error);
  }
  return { ok: true };
}
