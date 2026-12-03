// Resumen de estadísticas para el panel (función SQL analytics_summary). Se lee de forma defensiva: nada rompe si falta un dato.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Summary {
  days: number;
  totals: { visitors: number; visits: number; views: number; adds: number; searches: number; emptySearches: number };
  prev: { visitors: number; views: number; adds: number };
  orders: { count: number; revenue: number; prevCount: number; prevRevenue: number };
  daily: Array<{ day: string; visits: number; views: number; adds: number; orders: number }>;
  products: Array<{ id: string; name: string; views: number; adds: number; sold: number; revenue: number }>;
  searches: Array<{ q: string; n: number; empty: number }>;
  devices: Record<string, number>;
  referrers: Array<{ ref: string; n: number }>;
}

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);
const txt = (v: unknown, max: number): string => String(v ?? '').slice(0, max);

export function parseSummary(raw: unknown): Summary {
  const r = rec(raw), t = rec(r.totals), p = rec(r.prev), o = rec(r.orders);
  const devices: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(r.devices))) if (['mobile', 'tablet', 'desktop'].includes(k)) devices[k] = num(v);
  return {
    days: Math.max(1, Math.min(365, num(r.days) || 30)),
    totals: { visitors: num(t.visitors), visits: num(t.visits), views: num(t.views), adds: num(t.adds), searches: num(t.searches), emptySearches: num(t.empty_searches) },
    prev: { visitors: num(p.visitors), views: num(p.views), adds: num(p.adds) },
    orders: { count: num(o.count), revenue: num(o.revenue), prevCount: num(o.prev_count), prevRevenue: num(o.prev_revenue) },
    daily: arr(r.daily).map((d) => ({ day: txt(d.day, 10), visits: num(d.visits), views: num(d.views), adds: num(d.adds), orders: num(d.orders) })),
    products: arr(r.products).slice(0, 60).map((x) => ({ id: txt(x.id, 40), name: txt(x.name, 120), views: num(x.views), adds: num(x.adds), sold: num(x.sold), revenue: num(x.revenue) })),
    searches: arr(r.searches).slice(0, 30).map((x) => ({ q: txt(x.q, 60), n: num(x.n), empty: num(x.empty) })),
    devices,
    referrers: arr(r.referrers).slice(0, 8).map((x) => ({ ref: txt(x.ref, 80), n: num(x.n) })),
  };
}

/** Variación contra el período anterior: texto corto y claro (nunca "NaN" ni "Infinity"). */
export function change(now: number, before: number): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (before === 0) return now === 0 ? { text: 'sin cambio', tone: 'flat' } : { text: 'nuevo', tone: 'up' };
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? { text: 'sin cambio', tone: 'flat' } : { text: `${pct > 0 ? '+' : ''}${pct}%`, tone: pct > 0 ? 'up' : 'down' };
}

export const rate = (part: number, whole: number): string => (whole > 0 ? `${Math.round((part / whole) * 1000) / 10}%`.replace('.', ',') : '—');

export const PERIODS = [7, 30, 90] as const;
export const cleanPeriod = (v: unknown): number => (PERIODS as readonly number[]).includes(Number(v)) ? Number(v) : 30;

export async function loadSummary(db: SupabaseClient, tenantId: string, days: number): Promise<{ summary: Summary | null; failed: boolean }> {
  const { data, error } = await db.rpc('analytics_summary', { p_tenant_id: tenantId, p_days: days });
  if (error || !data) return { summary: null, failed: true };
  return { summary: parseSummary(data), failed: false };
}
