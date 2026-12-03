import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { parseOfferForm } from '../../../lib/panel/offers.ts';
import { runOffer } from '../../../lib/panel/offers-data.ts';

export const prerender = false;

// Ofertas: aplicar un % a los productos elegidos o quitarlo. Solo admin y superadmin.
// El navegador solo manda el %: los precios los calcula la base de datos.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;

  const back = (q: string) => redirect(`/panel/${g.tenant.slug}/productos/ofertas?${q}`, 303);
  const input = parseOfferForm(form);
  if ('error' in input) return back(`error=${input.error}`);
  const r = await runOffer(g.db, g.tenant.id, input);
  return back(r.ok ? `ok=${input.kind === 'end' ? 'quitada' : 'aplicada'}&n=${r.n}` : `error=${r.error}`);
};
