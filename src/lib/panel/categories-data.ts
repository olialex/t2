import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category } from '../catalog/types.ts';
import { MAX_CATEGORIES, categoryDbError, categorySlug, moveWithin, type CategoryValues } from './categories.ts';
import { getAllCategories } from './products-data.ts';
import { isUuid, randomSuffix } from './products.ts';

type Db = SupabaseClient;
export type CatResult = { ok: true; id?: string } | { ok: false; error: string };
export type PanelCategory = Category & { sort_order?: number };

/** Cuántos productos tiene cada categoría (para mostrarlo en la lista). */
export async function productCounts(db: Db, tenantId: string): Promise<Map<string, number>> {
  const { data } = await db.from('products').select('category_id').eq('tenant_id', tenantId).not('category_id', 'is', null).limit(20000);
  const map = new Map<string, number>();
  for (const r of (data ?? []) as Array<{ category_id: string }>) map.set(r.category_id, (map.get(r.category_id) ?? 0) + 1);
  return map;
}

async function siblings(db: Db, tenantId: string, parentId: string | null): Promise<Array<{ id: string; sort_order: number }>> {
  let q = db.from('categories').select('id, sort_order').eq('tenant_id', tenantId);
  q = parentId ? q.eq('parent_id', parentId) : q.is('parent_id', null);
  const { data, error } = await q.order('sort_order', { ascending: true }).order('name', { ascending: true });
  if (error) return [];
  return (data ?? []) as Array<{ id: string; sort_order: number }>;
}

export async function createCategory(db: Db, tenantId: string, v: CategoryValues): Promise<CatResult> {
  const { count } = await db.from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId);
  if ((count ?? 0) >= MAX_CATEGORIES) return { ok: false, error: 'limite' };
  const last = (await siblings(db, tenantId, v.parent_id)).reduce((m, s) => Math.max(m, s.sort_order ?? 0), 0);

  let slug = categorySlug(v.name);
  for (let attempt = 0; attempt < 4; attempt++) {
    const row: Record<string, unknown> = { tenant_id: tenantId, name: v.name, slug, sort_order: last + 1 };
    if (v.parent_id) row.parent_id = v.parent_id; // solo se envía si hay padre: así funciona aunque la columna aún no exista en una base vieja
    const { data, error } = await db.from('categories').insert(row).select('id').single();
    if (!error && data) return { ok: true, id: (data as { id: string }).id };
    if (error?.code !== '23505') return { ok: false, error: categoryDbError(error) };
    slug = `${categorySlug(v.name).slice(0, 50)}-${randomSuffix()}`;
  }
  return { ok: false, error: 'guardar' };
}

/** Cambia nombre, padre y visibilidad. La base de datos vuelve a validar los 2 niveles. */
export async function updateCategory(db: Db, tenantId: string, id: string, v: CategoryValues): Promise<CatResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  if (v.parent_id === id) return { ok: false, error: 'padre' };
  const patch: Record<string, unknown> = { name: v.name, parent_id: v.parent_id };
  if (v.is_active !== undefined) patch.is_active = v.is_active;
  const { data, error } = await db.from('categories').update(patch).eq('id', id).eq('tenant_id', tenantId).select('id');
  if (error) return { ok: false, error: categoryDbError(error) };
  return data?.length ? { ok: true, id } : { ok: false, error: 'invalido' };
}

export async function setCategoryActive(db: Db, tenantId: string, id: string, active: boolean): Promise<CatResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const { data, error } = await db.from('categories').update({ is_active: active }).eq('id', id).eq('tenant_id', tenantId).select('id');
  return error || !data?.length ? { ok: false, error: 'guardar' } : { ok: true, id };
}

export async function moveCategory(db: Db, tenantId: string, id: string, dir: 'up' | 'down'): Promise<CatResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const all = await getAllCategories(db, tenantId);
  const me = all.find((c) => c.id === id);
  if (!me) return { ok: false, error: 'invalido' };
  const group = await siblings(db, tenantId, me.parent_id ?? null);
  const ordered = moveWithin(group.map((g) => g.id), id, dir);
  for (let i = 0; i < ordered.length; i++) {
    const { error } = await db.from('categories').update({ sort_order: i }).eq('id', ordered[i]!).eq('tenant_id', tenantId);
    if (error) return { ok: false, error: 'guardar' };
  }
  return { ok: true, id };
}

export async function deleteCategory(db: Db, tenantId: string, id: string): Promise<CatResult> {
  if (!isUuid(id)) return { ok: false, error: 'invalido' };
  const kids = await db.from('categories').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('parent_id', id);
  if ((kids.count ?? 0) > 0) return { ok: false, error: 'hijas' };
  // Sus productos quedan "sin categoría" (no se borran)
  const un = await db.from('products').update({ category_id: null }).eq('category_id', id).eq('tenant_id', tenantId);
  if (un.error) return { ok: false, error: 'guardar' };
  const { error } = await db.from('categories').delete().eq('id', id).eq('tenant_id', tenantId);
  return error ? { ok: false, error: categoryDbError(error) } : { ok: true };
}
