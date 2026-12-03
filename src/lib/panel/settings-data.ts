import type { SupabaseClient } from '@supabase/supabase-js';
import type { BusinessValues } from './settings.ts';

export interface SettingsRow {
  whatsapp_number: string | null; show_bs: boolean | null; rate_mode: string | null; manual_rate: number | null;
  ai_info: string | null; ai_share_sales: boolean | null; content: unknown; theme: unknown;
}
export type SaveResult = { ok: true } | { ok: false; error: string };

const COLS = 'whatsapp_number, show_bs, rate_mode, manual_rate, ai_info, ai_share_sales, content, theme';

export async function loadSettings(db: SupabaseClient, tenantId: string): Promise<{ row: SettingsRow | null; failed: boolean }> {
  const { data, error } = await db.from('tenant_settings').select(COLS).eq('tenant_id', tenantId).maybeSingle();
  if (error) { console.error('settings load:', error.message); return { row: null, failed: true }; }
  return { row: (data as SettingsRow | null) ?? null, failed: false };
}

/** UPDATE de columnas sueltas. Si ninguna fila cambió (sin permiso o sin fila), se avisa en vez de fingir que se guardó. */
export async function saveColumns(db: SupabaseClient, tenantId: string, changes: Record<string, unknown>): Promise<SaveResult> {
  const { data, error } = await db.from('tenant_settings').update(changes).eq('tenant_id', tenantId).select('tenant_id');
  if (error) { console.error('settings save:', error.message); return { ok: false, error: 'guardar' }; }
  if (!Array.isArray(data) || data.length === 0) return { ok: false, error: 'guardar' };
  return { ok: true };
}

export const saveBusiness = (db: SupabaseClient, tenantId: string, v: BusinessValues) => saveColumns(db, tenantId, { ...v });

/** Lee `content`, lo cambia con `mutate` y lo vuelve a escribir: lo que el formulario no toca se conserva. */
export async function updateContent(db: SupabaseClient, tenantId: string, mutate: (c: unknown) => unknown): Promise<SaveResult> {
  const { data, error } = await db.from('tenant_settings').select('content').eq('tenant_id', tenantId).maybeSingle();
  if (error || !data) return { ok: false, error: 'guardar' };
  return saveColumns(db, tenantId, { content: mutate((data as { content: unknown }).content) });
}
export async function updateTheme(db: SupabaseClient, tenantId: string, mutate: (t: unknown) => unknown): Promise<SaveResult> {
  const { data, error } = await db.from('tenant_settings').select('theme').eq('tenant_id', tenantId).maybeSingle();
  if (error || !data) return { ok: false, error: 'guardar' };
  return saveColumns(db, tenantId, { theme: mutate((data as { theme: unknown }).theme) });
}

export interface TargetOption { value: string; label: string }

/** Destinos que puede tener un botón de la portada: fijos + las categorías y colecciones activas de la tienda. */
export async function targetOptions(db: SupabaseClient, tenantId: string): Promise<TargetOption[]> {
  const base: TargetOption[] = [
    { value: 'catalog', label: 'Todo el catálogo' },
    { value: 'show:featured', label: 'Productos destacados' },
    { value: 'show:new:30', label: 'Novedades del mes' },
    { value: 'show:best:30', label: 'Lo más vendido del mes' },
  ];
  const [cats, cols] = await Promise.all([
    db.from('categories').select('name, slug').eq('tenant_id', tenantId).eq('is_active', true).order('name').limit(100),
    db.from('collections').select('name, slug').eq('tenant_id', tenantId).eq('is_active', true).order('name').limit(100),
  ]);
  const rows = (r: { data: unknown }): Array<{ name: string; slug: string }> => (Array.isArray(r.data) ? (r.data as Array<{ name: string; slug: string }>) : []);
  return [
    ...base,
    ...rows(cats).map((c) => ({ value: `cat:${c.slug}`, label: `Categoría: ${c.name}` })),
    ...rows(cols).map((c) => ({ value: `col:${c.slug}`, label: `Colección: ${c.name}` })),
  ];
}
