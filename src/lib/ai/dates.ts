// Fechas (hora de Caracas, UTC-4) y filtros de pedidos para las herramientas del comerciante.
import { STATUS, isStatus, type OrderStatus } from '../panel/orders.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const todayCaracas = (now = Date.now()): string => new Date(now - 4 * 3600_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Un día de Caracas empieza a las 04:00 UTC. */
export const dayStartIso = (day: string): string => `${day}T04:00:00.000Z`;
export const dayEndIso = (day: string): string => `${addDays(day, 1)}T04:00:00.000Z`;
export const dayOf = (iso: string): string => new Date(Date.parse(iso) - 4 * 3600_000).toISOString().slice(0, 10);

export interface OrderFilters { status?: OrderStatus; from?: string; to?: string; q?: string }

/** Lo que mande el modelo se limpia aquí: estados y fechas válidos, texto sin símbolos raros. */
export function cleanFilters(raw: Record<string, unknown> = {}): OrderFilters {
  const f: OrderFilters = {};
  const status = String(raw.estado ?? '');
  if (isStatus(status) && status in STATUS) f.status = status;
  for (const [key, out] of [['desde', 'from'], ['hasta', 'to']] as const) {
    const v = String(raw[key] ?? '');
    if (DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))) f[out] = v;
  }
  const q = String(raw.texto ?? '').replace(/[^\p{L}\p{N} #-]/gu, '').replace(/^#/, '').trim().slice(0, 40);
  if (q) f.q = q;
  return f;
}

/** Aplica los filtros a una consulta de pedidos; SIEMPRE filtra por tienda. */
export function applyOrderFilters<Q extends { eq(c: string, v: unknown): Q; gte(c: string, v: unknown): Q; lt(c: string, v: unknown): Q; or(f: string): Q }>(query: Q, tenantId: string, f: OrderFilters): Q {
  let q = query.eq('tenant_id', tenantId);
  if (f.status) q = q.eq('status', f.status);
  if (f.from) q = q.gte('created_at', dayStartIso(f.from));
  if (f.to) q = q.lt('created_at', dayEndIso(f.to));
  if (f.q) {
    let filter = `customer_name.ilike.%${f.q}%,public_code.ilike.%${f.q}%`;
    if (/^\d{1,9}$/.test(f.q)) filter += `,order_number.eq.${f.q}`;
    q = q.or(filter);
  }
  return q;
}
