// Cliente de Supabase CON la sesión de la persona (cookies). Solo en el servidor.
// La seguridad real sigue siendo RLS: el panel nunca usa la clave service_role para leer.
import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';

export function createSessionClient(ctx: { request: Request; cookies: AstroCookies }): SupabaseClient {
  const url = import.meta.env.PUBLIC_SUPABASE_URL;
  const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Faltan PUBLIC_SUPABASE_URL o PUBLIC_SUPABASE_ANON_KEY en .env');
  return createServerClient(url, key, {
    cookies: {
      getAll: () => parseCookieHeader(ctx.request.headers.get('Cookie') ?? '').map((c) => ({ name: c.name, value: c.value ?? '' })),
      setAll: (list) => {
        for (const { name, value, options } of list) ctx.cookies.set(name, value, options);
      },
    },
  });
}
