import type { APIRoute } from 'astro';
import { requireRole, sameOrigin } from '../../../lib/panel/guard.ts';
import { STOCK_MESSAGES, adjustStock } from '../../../lib/panel/products-data.ts';
import { applyStockBatch, parseStockBatch } from '../../../lib/panel/stock-batch.ts';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });

// "Guardar cambios" de Inventario: varias existencias en una sola petición. Responde producto por producto.
export const POST: APIRoute = async (context) => {
  const { request } = context;
  if (!sameOrigin(request)) return new Response('Origen no permitido', { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return json(400, { error: 'Petición no válida.' }); }
  const batch = parseStockBatch(body);
  if (!batch) return json(400, { error: 'Petición no válida.' });

  const g = await requireRole(context, batch.tenant, ['superadmin', 'admin', 'staff']);
  if (g.response) return g.response;

  const results = await applyStockBatch(batch.changes, (id, stock) => adjustStock(g.db, g.tenant.id, id, stock, null));
  return json(200, { results: results.map((r) => (r.ok ? r : { ...r, message: STOCK_MESSAGES[r.error ?? 'fallo'] })) });
};
