import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { cleanAlt, isUuid, isWebp } from '../../../lib/panel/products.ts';
import { addImage, changeImage, type ImageResult } from '../../../lib/panel/products-data.ts';
import { storageUrl } from '../../../lib/catalog/product.ts';

export const prerender = false;

const MAX_FULL = 1024 * 1024; // el bucket también limita a 1 MB
const MAX_THUMB = 200 * 1024;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });

function reply(r: ImageResult) {
  if (!r.ok) return json({ error: r.error }, r.status);
  const base = import.meta.env.PUBLIC_SUPABASE_URL;
  return json({
    images: r.images.map((i) => ({ id: i.id, thumb: storageUrl(base, i.path_thumb), full: storageUrl(base, i.path_full), alt: i.alt ?? '' })),
  });
}

// Fotos de un producto: subir, borrar, principal, mover y descripción. Solo admin y superadmin.
export const POST: APIRoute = async (context) => {
  const { request } = context;
  if (!sameOrigin(request)) return json({ error: 'Origen no permitido.' }, 403);
  let form: FormData;
  try { form = await request.formData(); } catch { return json({ error: 'Solicitud inválida.' }, 400); }

  const g = await requireRole(context, String(form.get('tenant') ?? ''), ['superadmin', 'admin']);
  if (g.response) return json({ error: 'No tienes permiso.' }, g.response.status);

  const action = String(form.get('action') ?? '');

  if (action === 'upload') {
    const productId = String(form.get('product_id') ?? '');
    const full = form.get('full');
    const thumb = form.get('thumb');
    if (!isUuid(productId) || !(full instanceof File) || !(thumb instanceof File)) return json({ error: 'Solicitud inválida.' }, 400);
    if (full.size > MAX_FULL) return json({ error: 'La foto pesa más de 1 MB.' }, 413);
    if (thumb.size > MAX_THUMB) return json({ error: 'La miniatura es demasiado pesada.' }, 413);
    const fullBytes = new Uint8Array(await full.arrayBuffer());
    const thumbBytes = new Uint8Array(await thumb.arrayBuffer());
    if (!isWebp(fullBytes) || !isWebp(thumbBytes)) return json({ error: 'El archivo no es una imagen WebP válida.' }, 400);
    return reply(await addImage(g.db, g.tenant.id, productId, fullBytes, thumbBytes));
  }

  const imageId = String(form.get('image_id') ?? '');
  if (action === 'delete') return reply(await changeImage(g.db, g.tenant.id, imageId, { type: 'delete' }));
  if (action === 'primary') return reply(await changeImage(g.db, g.tenant.id, imageId, { type: 'primary' }));
  if (action === 'up' || action === 'down') return reply(await changeImage(g.db, g.tenant.id, imageId, { type: action }));
  if (action === 'alt') return reply(await changeImage(g.db, g.tenant.id, imageId, { type: 'alt', alt: cleanAlt(form.get('alt')) }));
  return json({ error: 'Acción inválida.' }, 400);
};
