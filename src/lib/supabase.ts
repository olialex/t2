import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnv {
  PUBLIC_SUPABASE_URL?: string;
  PUBLIC_SUPABASE_ANON_KEY?: string;
}

/**
 * Cliente de solo lectura pública (clave anónima; la seguridad real la pone RLS).
 * El cliente con sesión de usuario (panel) se añade en la Parte del panel.
 */
export function createPublicClient(env: SupabaseEnv = import.meta.env): SupabaseClient {
  const url = env.PUBLIC_SUPABASE_URL;
  const key = env.PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Faltan PUBLIC_SUPABASE_URL o PUBLIC_SUPABASE_ANON_KEY en .env');
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
