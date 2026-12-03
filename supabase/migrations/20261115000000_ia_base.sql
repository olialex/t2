-- Parte 25: bases del asistente de IA (plan de pago adicional).
-- Todo está apagado por defecto: tenants.ai_plan = 'off'. Solo el servidor (service_role) escribe aquí.

alter table public.tenants
  add column if not exists ai_plan text not null default 'off'
  check (ai_plan in ('off', 'basic', 'pro'));

-- Conversaciones (una por chat abierto). audience = quién conversa: un cliente de la tienda o el comerciante.
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  audience text not null check (audience in ('customer', 'merchant')),
  user_id uuid references auth.users(id) on delete set null,
  session_key text not null check (char_length(session_key) between 8 and 80),
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_tenant_idx on public.ai_conversations (tenant_id, created_at desc);
create index if not exists ai_conversations_session_idx on public.ai_conversations (tenant_id, session_key);
create index if not exists ai_conversations_ip_idx on public.ai_conversations (tenant_id, ip_hash, created_at desc);

-- Mensajes. Solo se guardan los textos de la conversación y las tarjetas (data); las llamadas internas a herramientas no.
create table if not exists public.ai_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 4000),
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_conv_idx on public.ai_messages (conversation_id, id);
create index if not exists ai_messages_tenant_idx on public.ai_messages (tenant_id, created_at desc);

-- Consumo por mes (para los topes del plan y, más adelante, mostrarlo en el panel)
create table if not exists public.ai_usage (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  month date not null,
  audience text not null check (audience in ('customer', 'merchant')),
  messages integer not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  primary key (tenant_id, month, audience)
);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage enable row level security;

-- El administrador de la tienda puede LEER lo de su tienda (para auditar). Nadie escribe desde el navegador.
drop policy if exists "ai_conversations_read" on public.ai_conversations;
create policy "ai_conversations_read" on public.ai_conversations for select to authenticated
  using (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin());
drop policy if exists "ai_messages_read" on public.ai_messages;
create policy "ai_messages_read" on public.ai_messages for select to authenticated
  using (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin());
drop policy if exists "ai_usage_read" on public.ai_usage;
create policy "ai_usage_read" on public.ai_usage for select to authenticated
  using (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin());

-- Suma consumo del mes (hora de Caracas). Solo la puede llamar el servidor.
create or replace function public.ai_bump_usage(p_tenant uuid, p_audience text, p_in integer, p_out integer)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ai_usage (tenant_id, month, audience, messages, tokens_in, tokens_out)
  values (p_tenant, date_trunc('month', now() at time zone 'America/Caracas')::date, p_audience, 1, greatest(p_in, 0), greatest(p_out, 0))
  on conflict (tenant_id, month, audience)
  do update set messages = ai_usage.messages + 1,
                tokens_in = ai_usage.tokens_in + greatest(p_in, 0),
                tokens_out = ai_usage.tokens_out + greatest(p_out, 0);
$$;
revoke all on function public.ai_bump_usage(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_bump_usage(uuid, text, integer, integer) to service_role;
