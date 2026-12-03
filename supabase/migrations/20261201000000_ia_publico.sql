-- Parte 6 (listo-web): la tienda necesita saber, sin exponer el plan, si el asistente está activo.
-- Devuelve solo true/false de una tienda ACTIVA. El plan y los topes siguen siendo privados (solo servidor).
create or replace function public.ai_enabled(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select t.ai_plan <> 'off' from public.tenants t where t.id = p_tenant_id and t.status = 'active'),
    false
  );
$$;
revoke all on function public.ai_enabled(uuid) from public;
grant execute on function public.ai_enabled(uuid) to anon, authenticated;
