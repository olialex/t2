import type { SupabaseClient } from '@supabase/supabase-js';
import { offerErrorKey, type OfferInput } from './offers.ts';

type Db = SupabaseClient;
export interface OfferProduct {
  id: string; name: string; price_usd: number | string; regular_price_usd: number | string | null;
  offer_percent: number | null; offer_ends_at: string | null; is_active: boolean;
}
export const OFFER_LIST_LIMIT = 500;

/** Termina las ofertas con fecha vencida y devuelve los productos (la base de datos calcula los precios). */
export async function listOfferProducts(db: Db, tenantId: string): Promise<{ rows: OfferProduct[]; failed: boolean; truncated: boolean }> {
  await db.rpc('expire_offers', { p_tenant_id: tenantId });
  const { data, error, count } = await db
    .from('products')
    .select('id, name, price_usd, regular_price_usd, offer_percent, offer_ends_at, is_active', { count: 'exact' })
    .eq('tenant_id', tenantId).order('name', { ascending: true }).limit(OFFER_LIST_LIMIT);
  if (error) return { rows: [], failed: true, truncated: false };
  return { rows: (data ?? []) as OfferProduct[], failed: false, truncated: (count ?? 0) > OFFER_LIST_LIMIT };
}

export async function runOffer(db: Db, tenantId: string, input: Exclude<OfferInput, { error: string }>): Promise<{ ok: true; n: number } | { ok: false; error: string }> {
  const { data, error } = input.kind === 'end'
    ? await db.rpc('end_offer', { p_tenant_id: tenantId, p_ids: input.ids })
    : await db.rpc('apply_offer', { p_tenant_id: tenantId, p_ids: input.ids, p_percent: input.percent, p_ends: input.ends });
  if (error) return { ok: false, error: offerErrorKey(error) };
  return { ok: true, n: Number(data ?? 0) };
}
