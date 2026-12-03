// Flujo común de una pregunta al asistente (clientes y comerciante comparten esto). Devuelve {status, body}; los
// endpoints solo lo convierten en Response. Todo lo que toca la base entra por `deps`, así se prueba sin red.
import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_PLANS, LIMITS, type Audience } from './config.ts';
import { runChat } from './engine.ts';
import { redact } from './privacy.ts';
import { getAiPlan, monthlyLeft, recordUsage, tooFast, tooManyConversations } from './quota.ts';
import { customerPrompt, customerTools } from './tools-customer.ts';
import { merchantPrompt, merchantTools } from './tools-merchant.ts';
import { getCategories, getCollections } from '../catalog/queries.ts';
import type { CallModel, Msg } from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface Reply { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string, code?: string): Reply => ({ status, body: { error, ...(code ? { code } : {}) } });

export interface ChatInput {
  admin: SupabaseClient; // service_role: conversaciones, mensajes y consumo
  db: SupabaseClient; // cliente de LECTURA: público (clientes) o la sesión del comerciante
  tenant: { id: string; slug: string; name: string };
  audience: Audience;
  userId?: string | null;
  sessionKey: string;
  ipHash?: string | null;
  body: { message?: unknown; conversationId?: unknown; path?: unknown };
  model?: CallModel;
  storageBase?: string;
  dev?: boolean;
}

export async function handleChat(i: ChatInput): Promise<Reply> {
  const { admin, db, tenant, audience } = i;
  const typed = String(i.body.message ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (!typed) return fail(400, 'Escribe tu mensaje.');
  if (typed.length > LIMITS.maxInputChars) return fail(400, `El mensaje es muy largo (máximo ${LIMITS.maxInputChars} caracteres).`);
  const { text, count: hidden } = redact(typed); // ANTES de enviar o guardar nada

  const plan = await getAiPlan(admin, tenant.id);
  if (plan === 'off') return fail(403, 'El asistente no está activo en esta tienda.', 'off');
  const quota = await monthlyLeft(admin, tenant.id, plan, audience);
  if (quota.left <= 0) {
    return fail(429, audience === 'customer' ? 'El asistente no está disponible por ahora. Escríbenos por WhatsApp al hacer tu pedido.' : `Llegaste al límite de ${AI_PLANS[plan][audience]} mensajes de este mes.`, 'quota');
  }

  // Conversación: solo se reutiliza si es de esta persona y de esta tienda
  let convId: string | null = null;
  let history: Msg[] = [];
  const cid = i.body.conversationId;
  if (typeof cid === 'string' && UUID.test(cid)) {
    let q = admin.from('ai_conversations').select('id').eq('id', cid).eq('tenant_id', tenant.id).eq('audience', audience);
    q = audience === 'merchant' ? q.eq('user_id', i.userId ?? '') : q.eq('session_key', i.sessionKey);
    const { data: c } = await q.maybeSingle();
    if (c) {
      convId = (c as { id: string }).id;
      const { data: rows } = await admin.from('ai_messages').select('role, content').eq('conversation_id', convId).order('id', { ascending: false }).limit(LIMITS.maxHistory);
      history = ((rows ?? []) as Array<{ role: 'user' | 'assistant'; content: string }>).reverse().map((r) => ({ role: r.role, text: r.content }) as Msg);
    }
  }

  let ids = convId ? [convId] : [];
  if (audience === 'customer') {
    const { data: mine } = await admin.from('ai_conversations').select('id').eq('tenant_id', tenant.id).eq('session_key', i.sessionKey).order('created_at', { ascending: false }).limit(10);
    ids = ((mine ?? []) as Array<{ id: string }>).map((c) => c.id);
  }
  if (await tooFast(admin, { tenantId: tenant.id, conversationIds: ids })) return fail(429, 'Vas muy rápido. Espera un momento e inténtalo de nuevo.', 'rate');
  if (!convId) {
    if (audience === 'customer' && (await tooManyConversations(admin, tenant.id, i.ipHash ?? null))) return fail(429, 'Demasiadas conversaciones desde esta conexión. Inténtalo más tarde.', 'rate');
    const { data: created, error } = await admin.from('ai_conversations').insert({ tenant_id: tenant.id, audience, user_id: i.userId ?? null, session_key: i.sessionKey, ip_hash: i.ipHash ?? null }).select('id').single();
    if (error || !created) return fail(500, 'No se pudo iniciar el chat.');
    convId = (created as { id: string }).id;
  }

  let system: string;
  let tools;
  if (audience === 'customer') {
    const [categories, collections, settings] = await Promise.all([
      getCategories(db, tenant.id), getCollections(db, tenant.id),
      db.from('tenant_settings').select('ai_info').eq('tenant_id', tenant.id).maybeSingle(),
    ]);
    const info = ((settings.data as { ai_info?: string | null } | null)?.ai_info ?? null) || null;
    system = customerPrompt({ tenant, categories, collections, info });
    const viewing = typeof i.body.path === 'string' ? i.body.path.match(/\/producto\/([a-z0-9-]{1,100})$/) : null;
    if (viewing) system += `\nCONTEXTO: la persona está viendo ahora mismo el producto con slug «${viewing[1]}» (puedes usar ver_producto con ese slug).`;
    tools = customerTools({ db, tenant, categories, collections, info, storageBase: i.storageBase });
  } else {
    // El comerciante decide si las cifras de ventas y pedidos pueden viajar al proveedor de IA
    const { data: priv, error } = await db.from('tenant_settings').select('ai_share_sales').eq('tenant_id', tenant.id).maybeSingle();
    const salesOn = !(!error && priv && (priv as { ai_share_sales?: boolean }).ai_share_sales === false);
    system = merchantPrompt(tenant.name, salesOn);
    tools = merchantTools({ db, tenant, salesOn });
  }

  const r = await runChat({ system, tools, history, userText: text, model: i.model });
  if ('disabled' in r) return fail(503, 'El asistente todavía no está configurado.', 'disabled');
  if ('error' in r) {
    const busy = r.status === 429 || r.status === 503;
    return { status: busy ? 503 : 502, body: { error: busy ? 'El asistente está muy ocupado en este momento. Inténtalo de nuevo en unos segundos.' : 'El asistente no pudo responder ahora. Inténtalo en un momento.', ...(i.dev ? { detail: `Gemini ${r.status ?? '?'}: ${r.detail ?? ''}` } : {}) } };
  }

  await admin.from('ai_messages').insert([
    { conversation_id: convId, tenant_id: tenant.id, role: 'user', content: text },
    { conversation_id: convId, tenant_id: tenant.id, role: 'assistant', content: r.reply.slice(0, 4000), data: r.ui.length ? { ui: r.ui } : null },
  ]);
  await admin.from('ai_conversations').update({ updated_at: new Date().toISOString() }).eq('id', convId);
  await recordUsage(admin, tenant.id, audience, r.tokens.in, r.tokens.out);
  return { status: 200, body: { reply: r.reply, ui: r.ui, conversationId: convId, left: quota.left - 1, ...(hidden ? { privacy: hidden } : {}) } };
}
