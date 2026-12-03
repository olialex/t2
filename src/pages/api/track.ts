import type { APIRoute } from 'astro';
import { createPublicClient } from '../../lib/supabase.ts';
import { createAdminClient } from '../../lib/supabase-admin.ts';
import { isSlugLike } from '../../lib/panel/session.ts';
import { parseTrack } from '../../lib/analytics/track.ts';

export const prerender = false;

// Registra una visita, vista de producto, "agregar" o búsqueda. Sin cookies ni datos personales.
// Siempre responde 204: una estadística nunca debe molestar a quien compra.
const done = () => new Response(null, { status: 204 });

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const text = await request.text().catch(() => '');
  if (text.length > 2000) return done();
  let body: any;
  try { body = JSON.parse(text); } catch { return done(); }
  const slug = String(body?.tenant ?? '');
  const ev = parseTrack(body);
  if (!ev || !isSlugLike(slug)) return done();
  try {
    const admin = await createAdminClient();
    await admin.rpc('track_event', {
      p_tenant_slug: slug, p_kind: ev.kind, p_product_id: ev.productId, p_query: ev.query,
      p_device: ev.device, p_referrer: ev.referrer, p_session_id: ev.session,
    });
  } catch (e) {
    console.error('track:', e instanceof Error ? e.message : e);
  }
  return done();
};
