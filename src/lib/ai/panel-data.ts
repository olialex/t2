import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_PLANS, planOf, type AiPlan } from './config.ts';
import { monthStart } from './quota.ts';

export interface AssistantOverview {
  plan: AiPlan | null; // null = no se pudo leer
  used: { customer: number; merchant: number };
  questions: string[]; // últimas preguntas de clientes (ya sin datos personales)
}

/** Resumen para la pantalla Asistente del panel. Lee con la SESIÓN del admin: la base decide qué puede ver (RLS). */
export async function loadOverview(db: SupabaseClient, tenantId: string): Promise<AssistantOverview> {
  const [t, u, q] = await Promise.all([
    db.from('tenants').select('ai_plan').eq('id', tenantId).maybeSingle(),
    db.from('ai_usage').select('audience, messages').eq('tenant_id', tenantId).eq('month', monthStart()),
    db.from('ai_messages').select('content, ai_conversations!inner(audience)').eq('tenant_id', tenantId).eq('role', 'user').eq('ai_conversations.audience', 'customer').order('id', { ascending: false }).limit(15),
  ]);
  const used = { customer: 0, merchant: 0 };
  for (const r of ((u.data ?? []) as Array<{ audience: 'customer' | 'merchant'; messages: number }>)) if (r.audience in used) used[r.audience] = r.messages;
  return {
    plan: t.error || !t.data ? null : planOf((t.data as { ai_plan?: string }).ai_plan),
    used,
    questions: ((q.data ?? []) as Array<{ content: string }>).map((m) => m.content.slice(0, 200)),
  };
}

export const planCaps = (plan: AiPlan): { customer: number; merchant: number } => ({ customer: AI_PLANS[plan].customer, merchant: AI_PLANS[plan].merchant });
