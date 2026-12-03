import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_PLANS, LIMITS, planOf, type AiPlan, type Audience } from './config.ts';

type Db = SupabaseClient;

/** Plan de IA de la tienda. Se lee con el cliente de servidor: el navegador no debe poder tocarlo. */
export async function getAiPlan(admin: Db, tenantId: string): Promise<AiPlan> {
  const { data } = await admin.from('tenants').select('ai_plan').eq('id', tenantId).maybeSingle();
  return planOf((data as { ai_plan?: string } | null)?.ai_plan);
}

export const monthStart = (now = Date.now()): string => {
  const d = new Date(now - 4 * 3600_000); // Caracas = UTC-4
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
};

export async function monthlyLeft(admin: Db, tenantId: string, plan: AiPlan, audience: Audience) {
  const cap: number = AI_PLANS[plan][audience];
  const { data } = await admin.from('ai_usage').select('messages').eq('tenant_id', tenantId).eq('audience', audience).eq('month', monthStart()).maybeSingle();
  const used = (data as { messages?: number } | null)?.messages ?? 0;
  return { cap, used, left: Math.max(0, cap - used) };
}

/** Frenos anti-abuso: por tienda y por visitante (sus conversaciones). */
export async function tooFast(admin: Db, a: { tenantId: string; conversationIds: string[] }): Promise<boolean> {
  const since = new Date(Date.now() - 60_000).toISOString();
  const shop = await admin.from('ai_messages').select('id', { count: 'exact', head: true }).eq('tenant_id', a.tenantId).eq('role', 'user').gte('created_at', since);
  if ((shop.count ?? 0) >= LIMITS.tenantPerMinute) return true;
  if (a.conversationIds.length) {
    const mine = await admin.from('ai_messages').select('id', { count: 'exact', head: true }).in('conversation_id', a.conversationIds).eq('role', 'user').gte('created_at', since);
    if ((mine.count ?? 0) >= LIMITS.customerPerMinute) return true;
  }
  return false;
}

export async function tooManyConversations(admin: Db, tenantId: string, ipHash: string | null): Promise<boolean> {
  if (!ipHash) return false;
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from('ai_conversations').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('ip_hash', ipHash).gte('created_at', since);
  return (count ?? 0) >= LIMITS.conversationsPerIpHour;
}

export async function recordUsage(admin: Db, tenantId: string, audience: Audience, tin: number, tout: number): Promise<void> {
  const { error } = await admin.rpc('ai_bump_usage', { p_tenant: tenantId, p_audience: audience, p_in: tin | 0, p_out: tout | 0 });
  if (error) console.error('ai_bump_usage:', error.message);
}

/** IP → huella (no se guarda la IP real). */
export async function hashIp(request: Request, tenantId: string): Promise<string | null> {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || '';
  if (!ip) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${tenantId}|${ip}`));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
