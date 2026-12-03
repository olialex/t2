import type { SupabaseClient } from '@supabase/supabase-js';
import { PAGE_SIZE, STATUS_ORDER, canMove, isStatus, type OrderFilters, type OrderStatus } from './orders.ts';

type Db = SupabaseClient;

export interface OrderRow {
  order_number: number | null;
  public_code: string;
  customer_name: string;
  customer_phone: string | null;
  status: OrderStatus;
  total_usd: number | string;
  created_at: string;
}

export interface OrderDetail extends OrderRow {
  id: string;
  notes: string | null;
  total_bs_snapshot: number | string | null;
  rate_bs_snapshot: number | string | null;
  rate_source_snapshot: string | null;
}

export interface OrderItem {
  name_snapshot: string;
  quantity: number;
  unit_price_usd_snapshot: number | string;
  line_total_usd: number | string;
  attributes_snapshot: unknown;
}

export interface OrderEvent { from_status: string | null; to_status: string; created_at: string }

const LIST_COLS = 'order_number, public_code, customer_name, customer_phone, status, total_usd, created_at';

export async function listOrders(db: Db, tenantId: string, f: OrderFilters): Promise<{ rows: OrderRow[]; total: number; failed: boolean }> {
  let q = db.from('orders').select(LIST_COLS, { count: 'exact' }).eq('tenant_id', tenantId).eq('status', f.status);
  if (f.q) {
    const parts = [`customer_name.ilike.%${f.q}%`, `public_code.ilike.%${f.q}%`];
    const digits = f.q.replace(/\D+/g, '');
    if (digits.length >= 4) parts.push(`customer_phone.ilike.%${digits}%`);
    if (/^\d{1,9}$/.test(f.q)) parts.push(`order_number.eq.${f.q}`);
    q = q.or(parts.join(','));
  }
  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await q.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) return { rows: [], total: 0, failed: true };
  return { rows: (data ?? []) as OrderRow[], total: count ?? 0, failed: false };
}

/** Cantidad de pedidos por estado (para los contadores de las pestañas). */
export async function orderCounts(db: Db, tenantId: string): Promise<Record<OrderStatus, number>> {
  const out = { pending: 0, confirmed: 0, paid: 0, completed: 0, cancelled: 0 } as Record<OrderStatus, number>;
  await Promise.all(
    STATUS_ORDER.map(async (s) => {
      const { count } = await db.from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', s);
      out[s] = count ?? 0;
    }),
  );
  return out;
}

export async function getOrder(db: Db, tenantId: string, code: string): Promise<{ order: OrderDetail; items: OrderItem[]; events: OrderEvent[] } | null> {
  const { data: order } = await db
    .from('orders')
    .select(`id, notes, total_bs_snapshot, rate_bs_snapshot, rate_source_snapshot, ${LIST_COLS}`)
    .eq('tenant_id', tenantId)
    .in('public_code', [code, code.toUpperCase()])
    .maybeSingle();
  if (!order) return null;
  const o = order as unknown as OrderDetail;
  const [items, events] = await Promise.all([
    db.from('order_items').select('name_snapshot, quantity, unit_price_usd_snapshot, line_total_usd, attributes_snapshot').eq('order_id', o.id).order('name_snapshot'),
    db.from('order_events').select('from_status, to_status, created_at').eq('order_id', o.id).order('created_at', { ascending: true }),
  ]);
  return { order: o, items: (items.data ?? []) as OrderItem[], events: (events.data ?? []) as OrderEvent[] };
}

export type ChangeResult = 'ok' | 'invalid' | 'conflict' | 'denied';

/**
 * Cambia el estado. `eq(status, from)` evita pisar un cambio hecho por otra persona al mismo tiempo;
 * la base de datos vuelve a validar la transición y ajusta el inventario.
 */
export async function changeStatus(db: Db, tenantId: string, code: string, from: unknown, to: unknown): Promise<ChangeResult> {
  if (!isStatus(from) || !isStatus(to) || !canMove(from, to)) return 'invalid';
  const { data, error } = await db
    .from('orders')
    .update({ status: to })
    .eq('tenant_id', tenantId)
    .in('public_code', [code, code.toUpperCase()])
    .eq('status', from)
    .select('id');
  if (error) return 'denied';
  return data?.length ? 'ok' : 'conflict';
}

/** Tareas de Inicio: lo que hay que atender ahora. */
export async function homeTasks(db: Db, tenantId: string): Promise<{ pending: number; soldOut: number; lowStock: number }> {
  const [p, s, l] = await Promise.all([
    db.from('orders').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'pending'),
    db.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_active', true).eq('stock', 0),
    db.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_active', true).gt('stock', 0).lte('stock', 5),
  ]);
  return { pending: p.count ?? 0, soldOut: s.count ?? 0, lowStock: l.count ?? 0 };
}
