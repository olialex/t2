import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { createCollection, deleteCollection, renameCollection, setCollectionActive, setCollectionProducts } from '../../../lib/panel/collections-data.ts';

export const prerender = false;

// Colecciones: crear, renombrar, mostrar/ocultar, borrar y elegir sus productos. Solo admin y superadmin.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;

  const base = `/panel/${g.tenant.slug}/productos/colecciones`;
  const action = String(form.get('action') ?? '');
  const id = String(form.get('id') ?? '');
  const to = (r: { ok: boolean; error?: string }, okKey: string, page = base) =>
    redirect(`${page}?${r.ok ? `ok=${okKey}` : `error=${r.error}`}`, 303);

  if (action === 'create') {
    const r = await createCollection(g.db, g.tenant.id, form.get('name'));
    // Al crearla se abre directamente para elegir sus productos
    return r.ok && r.id ? redirect(`${base}/${r.id}?ok=creada`, 303) : to(r, 'creada');
  }
  if (action === 'rename') return to(await renameCollection(g.db, g.tenant.id, id, form.get('name')), 'guardada');
  if (action === 'visibility') return to(await setCollectionActive(g.db, g.tenant.id, id, form.get('to') === '1'), 'guardada');
  if (action === 'delete') return to(await deleteCollection(g.db, g.tenant.id, id), 'borrada');
  if (action === 'set_products') {
    const r = await setCollectionProducts(g.db, g.tenant.id, id, form.getAll('shown'), form.getAll('product_ids'));
    return to(r, 'productos', `${base}/${id}`);
  }
  return to({ ok: false, error: 'invalido' }, '');
};
