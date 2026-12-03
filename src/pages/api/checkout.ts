import type { APIRoute } from 'astro';
import { createPublicClient } from '../../lib/supabase.ts';
import { createAdminClient } from '../../lib/supabase-admin.ts';
import { processCheckout, type CheckoutDeps } from '../../lib/checkout/handler.ts';

const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const POST: APIRoute = async ({ request }) => {
  const pub = createPublicClient();
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  try {
    admin = await createAdminClient();
  } catch (e) {
    console.error(e);
    return json({ error: 'No se pudo crear el pedido. Intenta de nuevo.' }, 500);
  }
  const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

  const deps: CheckoutDeps = {
    origin: new URL(request.url).origin,
    headerOrigin: request.headers.get('origin'),
    async findTenant(slug) {
      const { data } = await pub.from('tenants').select('id, status').eq('slug', slug).maybeSingle();
      return (data as { id: string; status: string } | null) ?? null;
    },
    async getSettings(tenantId) {
      const { data } = await pub.from('tenant_settings').select('whatsapp_number, content').eq('tenant_id', tenantId).maybeSingle();
      return (data as { whatsapp_number: string | null; content: unknown } | null) ?? null;
    },
    async countRecent(tenantId, minutes, phone) {
      let q = admin.from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).gte('created_at', since(minutes));
      if (phone) q = q.eq('customer_phone', phone);
      const { count } = await q;
      return count ?? 0;
    },
    async createOrder(args) {
      const { data, error } = await admin.rpc('create_order', args);
      return { data: data as never, error };
    },
  };

  const raw = await request.text();
  const result = await processCheckout(raw, deps);
  return json(result.body, result.status);
};
