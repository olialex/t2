import type { SupabaseClient } from '@supabase/supabase-js';
import { isRole, type Role } from './access.ts';

export const isSlugLike = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(v);

/** Rol de la persona en un negocio: superadmin, admin, staff o null (sin acceso). */
export async function resolveRole(db: SupabaseClient, tenantId: string): Promise<Role | null> {
  const [platform, member] = await Promise.all([db.rpc('is_platform_admin'), db.rpc('tenant_role', { p_tenant_id: tenantId })]);
  if (platform.data === true) return 'superadmin';
  return isRole(member.data) ? member.data : null;
}

/** A dónde mandar a alguien que acaba de entrar: su primer negocio (o el primero que pueda ver si es superadmin). */
export async function firstPanelSlug(db: SupabaseClient): Promise<string | null> {
  const mine = await db.from('tenant_members').select('tenants(slug)').eq('status', 'active').limit(1);
  const row = (mine.data?.[0] ?? null) as { tenants?: { slug?: string } | Array<{ slug?: string }> | null } | null;
  const t = Array.isArray(row?.tenants) ? row?.tenants[0] : row?.tenants;
  if (t?.slug) return t.slug;
  // Sin tienda propia: solo el superadmin puede entrar a "cualquiera"; los demás verán el aviso de acceso.
  const platform = await db.rpc('is_platform_admin');
  if (platform.data !== true) return null;
  const any = await db.from('tenants').select('slug').order('slug', { ascending: true }).limit(1);
  const slug = (any.data?.[0] as { slug?: string } | undefined)?.slug;
  return slug ?? null;
}
