import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { STOCK_MESSAGES, adjustStock } from '../../../lib/panel/products-data.ts';

export const prerender = false;

// Cambia las existencias de UN producto (personal con permiso, admin y superadmin).
// No toca la tabla: usa la función adjust_stock, que revisa el rol y anota el cambio.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin', 'staff']);
  if (g.response) return g.response;

  const reason = String(form.get('reason') ?? '').trim().slice(0, 80) || null;
  const r = await adjustStock(g.db, g.tenant.id, String(form.get('product_id') ?? ''), form.get('stock'), reason);

  // La página lo pide con fetch (sin recargar) y recibe JSON; sin JavaScript cae en una redirección
  if ((request.headers.get('accept') ?? '').includes('application/json')) {
    const status = r.ok ? 200 : r.error === 'permiso' ? 403 : 400;
    return new Response(JSON.stringify(r.ok ? { ok: true, stock: r.stock } : { error: STOCK_MESSAGES[r.error] }), {
      status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
    });
  }
  const back = String(form.get('back') ?? '');
  const base = `/panel/${g.tenant.slug}/${back === 'productos' ? 'productos' : 'inventario'}`;
  return redirect(r.ok ? `${base}?ok=stock` : `${base}?error=${r.error}`, 303);
};
