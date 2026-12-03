// Para los endpoints del panel: comprueba sesión, negocio y rol ANTES de hacer nada.
import type { APIContext } from 'astro';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSessionClient } from '../supabase-server.ts';
import { isSlugLike, resolveRole } from './session.ts';
import { isActiveTenant, SUSPENDED_TEXT, type Role } from './access.ts';
import type { Tenant } from '../catalog/types.ts';

export type Guard =
  | { response: Response }
  | { response?: undefined; db: SupabaseClient; tenant: Tenant; user: User; role: Role };

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });

/** Solo se aceptan envíos desde nuestro propio sitio. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

export async function requireRole(context: APIContext, slug: string, allowed: readonly Role[]): Promise<Guard> {
  const db = createSessionClient(context);
  const { data } = await db.auth.getUser();
  if (!data.user) return { response: text(401, 'Tu sesión terminó. Vuelve a iniciar sesión.') };
  if (!isSlugLike(slug)) return { response: text(404, 'Tienda no encontrada') };
  const { data: t } = await db.from('tenants').select('id, slug, name, status, rubro').eq('slug', slug).maybeSingle();
  const tenant = (t as Tenant | null) ?? null;
  if (!tenant) return { response: text(404, 'Tienda no encontrada') };
  const role = await resolveRole(db, tenant.id);
  if (!role || !allowed.includes(role)) return { response: text(403, 'No tienes permiso para esto') };
  if (!isActiveTenant(tenant) && role !== 'superadmin') return { response: text(403, SUSPENDED_TEXT) };
  return { db, tenant, user: data.user, role };
}
