import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { changeStatus } from '../../../lib/panel/orders-data.ts';
import { ORDER_CODE_RE } from '../../../lib/panel/orders.ts';

export const prerender = false;

// Cambia el estado de un pedido (admin, personal y superadmin). Funciona sin JavaScript: redirige con un aviso.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });

  const form = await request.formData();
  const slug = String(form.get('tenant') ?? '');
  const code = String(form.get('code') ?? '');
  const g = await requireRole(context, slug, ['superadmin', 'admin', 'staff']);
  if (g.response) return g.response;

  if (!ORDER_CODE_RE.test(code)) return new Response('Pedido no encontrado', { status: 404 });
  const result = await changeStatus(g.db, g.tenant.id, code, form.get('from'), form.get('to'));
  const flag = { ok: 'ok', invalid: 'invalido', conflict: 'conflicto', denied: 'permiso' }[result];
  return redirect(`/panel/${g.tenant.slug}/pedidos/${encodeURIComponent(code)}?aviso=${flag}`, 303);
};
