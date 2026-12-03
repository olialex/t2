interface ImportMetaEnv {
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_ANON_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace App {
  interface Locals {
    supabase: import('@supabase/supabase-js').SupabaseClient;
    tenant: import('./lib/catalog/types.ts').Tenant | null;
    user: import('@supabase/supabase-js').User | null;
    role: import('./lib/panel/access.ts').Role | null;
  }
}
