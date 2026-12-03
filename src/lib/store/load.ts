import type { SupabaseClient } from '@supabase/supabase-js';
import type { Tenant } from '../catalog/types.ts';
import { parseStoreContent, type StoreContent } from './content.ts';
import { parseStoreTheme, type StoreTheme } from './theme.ts';

export interface StoreData {
  tenant: Tenant;
  whatsapp: string | null;
  rate: number | null; // Bs por USD
  showBs: boolean;
  content: StoreContent;
  theme: StoreTheme;
  /** El asistente de IA está activo para esta tienda (plan de pago). */
  aiOn: boolean;
}

/** Todo lo que necesita cualquier página de la tienda, en una sola ronda de consultas. */
export async function loadStore(db: SupabaseClient, tenant: Tenant): Promise<StoreData> {
  const [settingsRes, rateRes, aiRes] = await Promise.all([
    db.from('tenant_settings').select('whatsapp_number, show_bs, content, theme').eq('tenant_id', tenant.id).maybeSingle(),
    db.rpc('get_effective_rate', { p_tenant_id: tenant.id }),
    db.rpc('ai_enabled', { p_tenant_id: tenant.id }), // si la función aún no existe, el asistente queda apagado
  ]);
  const s = settingsRes.data as { whatsapp_number?: string; show_bs?: boolean; content?: unknown; theme?: unknown } | null;
  const row = Array.isArray(rateRes.data) ? rateRes.data[0] : null;
  const rate = row && Number.isFinite(Number(row.rate)) ? Number(row.rate) : null;
  return {
    tenant,
    whatsapp: s?.whatsapp_number ?? null,
    rate,
    showBs: s?.show_bs !== false && rate !== null,
    content: parseStoreContent(s?.content, tenant.name),
    theme: parseStoreTheme(s?.theme),
    aiOn: !aiRes.error && aiRes.data === true,
  };
}
