import type { APIRoute } from 'astro';
import { requireRole } from '../../../lib/panel/guard.ts';
import { orderCounts } from '../../../lib/panel/orders-data.ts';

export const prerender = false;

export const GET: APIRoute = async (context) => {
  const slug = context.url.searchParams.get('tenant') ?? '';
  const g = await requireRole(context, slug, ['superadmin', 'admin', 'staff']);
  if (g.response) return g.response;
  const counts = await orderCounts(g.db, g.tenant.id);
  return new Response(JSON.stringify({ counts }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
};
