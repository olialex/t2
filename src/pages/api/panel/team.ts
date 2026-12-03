import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { parseRemoveForm, parseStaffForm, teamErrorKey } from '../../../lib/panel/team.ts';

export const prerender = false;

// Equipo: agregar, cambiar o quitar personal. Las reglas de fondo las revisa la base de datos (funciones team_*).
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;
  const back = (q: string) => redirect(`/panel/${g.tenant.slug}/ajustes/equipo?${q}`, 303);

  if (form.get('action') === 'remove') {
    const id = parseRemoveForm(form);
    if (!id) return back('error=guardar');
    const { error } = await g.db.rpc('team_remove_staff', { p_tenant_id: g.tenant.id, p_user_id: id });
    return back(error ? `error=${teamErrorKey(error.message)}` : 'ok=quitado');
  }
  const p = parseStaffForm(form);
  if ('error' in p) return back(`error=${p.error}`);
  const { error } = await g.db.rpc('team_set_staff', { p_tenant_id: g.tenant.id, p_email: p.values.email, p_status: p.values.status, p_can_stock: p.values.canStock });
  return back(error ? `error=${teamErrorKey(error.message)}` : 'ok=1');
};
