import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { parseProductForm, isUuid } from '../../../lib/panel/products.ts';
import { createProduct, deleteProduct, setActive, updateProduct } from '../../../lib/panel/products-data.ts';
import { setProductCollections } from '../../../lib/panel/collections-data.ts';

export const prerender = false;

// Crear, editar, mostrar/ocultar y borrar productos. Solo admin y superadmin. Funciona sin JavaScript.
export const POST: APIRoute = async (context) => {
  const { request, redirect } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  const form = await request.formData();
  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;

  const base = `/panel/${g.tenant.slug}/productos`;
  const action = String(form.get('action') ?? '');
  const id = String(form.get('id') ?? '');

  if (action === 'create' || action === 'update') {
    const parsed = parseProductForm(form);
    if ('error' in parsed) return redirect(`${action === 'create' ? `${base}/nuevo` : `${base}/${id}`}?error=${parsed.error}`, 303);
    if (action === 'create') {
      const r = await createProduct(g.db, g.tenant.id, parsed.values);
      if (r.ok && form.get('collections_form') === '1') await setProductCollections(g.db, g.tenant.id, r.id, form.getAll('collection_ids'));
      return redirect(r.ok ? `${base}/${r.id}?ok=creado` : `${base}/nuevo?error=${r.error}`, 303);
    }
    const r = await updateProduct(g.db, g.tenant.id, id, parsed.values);
    // Solo se tocan las colecciones si el formulario las incluía (así un envío sin ellas no las borra)
    if (r.ok && form.get('collections_form') === '1') await setProductCollections(g.db, g.tenant.id, id, form.getAll('collection_ids'));
    return redirect(r.ok ? `${base}/${id}?ok=guardado` : `${base}/${isUuid(id) ? id : ''}?error=${r.error}`, 303);
  }

  if (action === 'visibility') {
    const ok = await setActive(g.db, g.tenant.id, id, form.get('to') === '1');
    // Solo se vuelve a páginas del propio listado de productos
    const next = String(form.get('next') ?? '');
    const back = next.startsWith(base) && !next.includes('//') ? next : base;
    const sep = back.includes('?') ? '&' : '?';
    return redirect(ok ? back : `${back}${sep}error=guardar`, 303);
  }

  if (action === 'delete') {
    const r = await deleteProduct(g.db, g.tenant.id, id);
    if (r.ok) return redirect(`${base}?ok=borrado`, 303);
    return redirect(`${base}/${isUuid(id) ? id : ''}?error=${r.error}`, 303);
  }

  return redirect(`${base}?error=invalido`, 303);
};
