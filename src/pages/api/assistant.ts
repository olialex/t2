import type { APIRoute } from 'astro';
import { createPublicClient } from '../../lib/supabase.ts';
import { createAdminClient } from '../../lib/supabase-admin.ts';
import { isActiveTenant } from '../../lib/panel/access.ts';
import { isSlugLike } from '../../lib/panel/session.ts';
import { handleChat } from '../../lib/ai/handler.ts';
import { cleanSession, json, readBody } from '../../lib/ai/http.ts';
import { hashIp } from '../../lib/ai/quota.ts';

export const prerender = false;

// Asistente para CLIENTES de la tienda. Público: sin sesión. Lee con la clave pública (RLS) y escribe con el servidor.
export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Origen no permitido.' }, 403);
  const body = await readBody(request);
  const session = cleanSession(body?.session);
  const slug = String(body?.tenant ?? '');
  if (!body || !session || !isSlugLike(slug)) return json({ error: 'Solicitud inválida.' }, 400);

  const pub = createPublicClient();
  const { data } = await pub.from('tenants').select('id, slug, name, status').eq('slug', slug).maybeSingle();
  const tenant = data as { id: string; slug: string; name: string; status: string } | null;
  if (!tenant || !isActiveTenant(tenant)) return json({ error: 'Tienda no encontrada.' }, 404);

  let admin;
  try {
    admin = await createAdminClient();
  } catch (e) {
    console.error(e);
    return json({ error: 'El asistente no está disponible ahora.' }, 503);
  }
  const r = await handleChat({
    admin, db: pub, tenant, audience: 'customer', sessionKey: `c-${session}`, ipHash: await hashIp(request, tenant.id),
    body, storageBase: import.meta.env.PUBLIC_SUPABASE_URL, dev: import.meta.env.DEV,
  });
  return json(r.body, r.status);
};
