import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { createAdminClient } from '../../../lib/supabase-admin.ts';
import { handleChat } from '../../../lib/ai/handler.ts';
import { json, readBody } from '../../../lib/ai/http.ts';

export const prerender = false;

// Asistente para el DUEÑO (requiere sesión). Las consultas corren con SU sesión: la base le aplica sus permisos.
export const POST: APIRoute = async (context) => {
  if (!sameOrigin(context.request)) return json({ error: 'Origen no permitido.' }, 403);
  const body = await readBody(context.request);
  if (!body) return json({ error: 'Solicitud inválida.' }, 400);
  const g = await requireRole(context, String(body.tenant ?? ''), ['superadmin', 'admin']);
  if (g.response) return g.response;
  let admin;
  try {
    admin = await createAdminClient();
  } catch (e) {
    console.error(e);
    return json({ error: 'El asistente no está disponible ahora.' }, 503);
  }
  const r = await handleChat({ admin, db: g.db, tenant: g.tenant, audience: 'merchant', userId: g.user.id, sessionKey: `u-${g.user.id}`.slice(0, 80), body, dev: import.meta.env.DEV });
  return json(r.body, r.status);
};
