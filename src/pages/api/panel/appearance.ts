import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { applyHero, applyStyle, applyTexts, parseHeroForm, parseStyleForm, parseTextsForm } from '../../../lib/panel/appearance.ts';
import { applyHome, parseHomeForm } from '../../../lib/panel/store-config.ts';
import { updateContent, updateTheme } from '../../../lib/panel/settings-data.ts';

export const prerender = false;

// Apariencia: solo el superadmin. Cada pestaña se guarda por separado (lo demás no se toca).
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin']);
  if (g.response) return g.response;

  const tab = String(form.get('tab') ?? '');
  const page = ['estilo', 'textos', 'secciones'].includes(tab) ? tab : 'portada';
  const back = (q: string) => redirect(`/panel/${g.tenant.slug}/apariencia/${page}?${q}`, 303);

  if (page === 'estilo') {
    const p = parseStyleForm(form);
    if ('error' in p) return back(`error=${p.error}`);
    const r = await updateTheme(g.db, g.tenant.id, (t) => applyStyle(t, p.values));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  if (page === 'secciones') {
    const h = parseHomeForm(form);
    const r = await updateContent(g.db, g.tenant.id, (c) => applyHome(c, h));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  if (page === 'textos') {
    const t = parseTextsForm(form);
    const r = await updateContent(g.db, g.tenant.id, (c) => applyTexts(c, t));
    return back(r.ok ? 'ok=1' : `error=${r.error}`);
  }
  const h = parseHeroForm(form);
  if ('error' in h) return back(`error=${h.error}`);
  const r = await updateContent(g.db, g.tenant.id, (c) => applyHero(c, h.values));
  return back(r.ok ? 'ok=1' : `error=${r.error}`);
};
