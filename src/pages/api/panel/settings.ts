import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { parseAssistantForm, parseBusinessForm, parsePaymentsForm } from '../../../lib/panel/settings.ts';
import { applyFilters, applyLocations, parseFiltersForm, parseLocationsForm } from '../../../lib/panel/store-config.ts';
import { saveBusiness, saveColumns, updateContent } from '../../../lib/panel/settings-data.ts';

export const prerender = false;

// Ajustes del negocio (una pestaña por envío). Solo admin y superadmin.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;

  const tab = String(form.get('tab') ?? '');
  const page = ['pagos', 'asistente', 'ubicaciones', 'filtros'].includes(tab) ? tab : 'negocio';
  const back = (q: string) => redirect(`/panel/${g.tenant.slug}/ajustes/${page}?${q}`, 303);

  if (page === 'negocio') {
    const p = parseBusinessForm(form);
    if ('error' in p) return back(`error=${p.error}`);
    const r = await saveBusiness(g.db, g.tenant.id, p.values);
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  if (page === 'pagos') {
    const pay = parsePaymentsForm(form);
    const r = await updateContent(g.db, g.tenant.id, (c) => ({ ...(c && typeof c === 'object' && !Array.isArray(c) ? c : {}), payments: pay }));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  if (page === 'ubicaciones') {
    const locs = parseLocationsForm(form);
    const r = await updateContent(g.db, g.tenant.id, (c) => applyLocations(c, locs));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  if (page === 'filtros') {
    const cfg = parseFiltersForm(form);
    const r = await updateContent(g.db, g.tenant.id, (c) => applyFilters(c, cfg));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  const a = parseAssistantForm(form);
  if ('error' in a) return back(`error=${a.error}`);
  const r = await saveColumns(g.db, g.tenant.id, a.values);
  return back(r.ok ? 'ok=1' : `error=${r.error}`);
};
