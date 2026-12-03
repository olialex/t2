import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { parseCategoryForm } from '../../../lib/panel/categories.ts';
import { createCategory, deleteCategory, moveCategory, setCategoryActive, updateCategory } from '../../../lib/panel/categories-data.ts';

export const prerender = false;

// Crear, editar, mostrar/ocultar, ordenar y borrar categorías. Solo admin y superadmin. Funciona sin JavaScript.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;

  const back = (q: string) => redirect(`/panel/${g.tenant.slug}/productos/categorias?${q}`, 303);
  const action = String(form.get('action') ?? '');
  const id = String(form.get('id') ?? '');

  if (action === 'create' || action === 'update') {
    const parsed = parseCategoryForm(form);
    if ('error' in parsed) return back(`error=${parsed.error}`);
    const r = action === 'create'
      ? await createCategory(g.db, g.tenant.id, parsed.values)
      : await updateCategory(g.db, g.tenant.id, id, { ...parsed.values, is_active: form.get('is_active') === 'on' });
    return back(r.ok ? `ok=${action === 'create' ? 'creada' : 'guardada'}` : `error=${r.error}`);
  }
  if (action === 'visibility') {
    const r = await setCategoryActive(g.db, g.tenant.id, id, form.get('to') === '1');
    return back(r.ok ? 'ok=guardada' : `error=${r.error}`);
  }
  if (action === 'up' || action === 'down') {
    const r = await moveCategory(g.db, g.tenant.id, id, action);
    return back(r.ok ? 'ok=orden' : `error=${r.error}`);
  }
  if (action === 'delete') {
    const r = await deleteCategory(g.db, g.tenant.id, id);
    return back(r.ok ? 'ok=borrada' : `error=${r.error}`);
  }
  return back('error=invalido');
};
