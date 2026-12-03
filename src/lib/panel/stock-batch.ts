// Guardar varias existencias de una vez (pantalla Inventario: "Guardar cambios").
// Cada producto pasa por adjust_stock (revisa el rol y anota el movimiento); aquí solo se ordena el lote.
import { isUuid } from './products.ts';

export const MAX_BATCH = 100;
const CONCURRENCY = 5;

export interface StockChange { id: string; stock: string }
export interface StockBatchResult { id: string; ok: boolean; stock?: number; error?: string }
export type AdjustFn = (productId: string, stock: unknown) => Promise<{ ok: true; stock: number } | { ok: false; error: string }>;

/** Valida el cuerpo JSON. Devuelve null si no tiene la forma esperada. Repetidos: gana el último. */
export function parseStockBatch(body: unknown): { tenant: string; changes: StockChange[] } | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { tenant?: unknown; changes?: unknown };
  if (typeof b.tenant !== 'string' || !Array.isArray(b.changes)) return null;
  if (b.changes.length === 0 || b.changes.length > MAX_BATCH) return null;
  const byId = new Map<string, StockChange>();
  for (const c of b.changes) {
    if (!c || typeof c !== 'object') return null;
    const { id, stock } = c as { id?: unknown; stock?: unknown };
    if (typeof id !== 'string' || !isUuid(id)) return null;
    if (typeof stock !== 'string' && typeof stock !== 'number') return null;
    byId.set(id, { id, stock: String(stock).trim() });
  }
  return { tenant: b.tenant, changes: [...byId.values()] };
}

/** Aplica el lote con pocas peticiones a la vez. Si una dice "sin permiso", el resto se corta (todas dirían lo mismo). */
export async function applyStockBatch(changes: StockChange[], adjust: AdjustFn): Promise<StockBatchResult[]> {
  const out = new Map<string, StockBatchResult>();
  let next = 0;
  let denied = false;
  async function worker() {
    while (next < changes.length) {
      const c = changes[next++]!;
      if (denied) { out.set(c.id, { id: c.id, ok: false, error: 'permiso' }); continue; }
      const r = await adjust(c.id, c.stock);
      if (r.ok) out.set(c.id, { id: c.id, ok: true, stock: r.stock });
      else {
        if (r.error === 'permiso') denied = true;
        out.set(c.id, { id: c.id, ok: false, error: r.error });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, changes.length) }, worker));
  return changes.map((c) => out.get(c.id)!);
}
