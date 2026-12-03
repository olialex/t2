import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readEnv } from './env.ts';

/** Cliente con service_role: SOLO servidor y solo en endpoints que de verdad lo necesitan (crear pedidos). */
export async function createAdminClient(): Promise<SupabaseClient> {
  const url = import.meta.env.PUBLIC_SUPABASE_URL;
  const key = await readEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY (en .dev.vars o en los secretos de Cloudflare)');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
