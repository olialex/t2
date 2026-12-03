-- Permisos del personal: el superadmin decide, persona por persona, quién puede cambiar las existencias.
-- Se puede ejecutar varias veces sin problema.

create table if not exists public.staff_permissions (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  can_stock boolean not null default false,
  primary key (tenant_id, user_id)
);

alter table public.staff_permissions enable row level security;

-- Cada persona puede VER su propio permiso (el superadmin, todos). Nadie escribe desde la app: se da desde el SQL Editor.
drop policy if exists staff_permissions_read on public.staff_permissions;
create policy staff_permissions_read on public.staff_permissions
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

-- ¿Puede esta sesión cambiar existencias en esta tienda?
--   superadmin y admin: siempre · personal (staff): solo si tiene el permiso can_stock · cualquier otro: no
create or replace function public.can_adjust_stock(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.is_platform_admin()
    or public.tenant_role(p_tenant_id) = 'admin'
    or (
      public.tenant_role(p_tenant_id) = 'staff'
      and exists (
        select 1 from public.staff_permissions p
        where p.tenant_id = p_tenant_id and p.user_id = auth.uid() and p.can_stock
      )
    )
  );
$$;
revoke all on function public.can_adjust_stock(uuid) from public, anon;
grant execute on function public.can_adjust_stock(uuid) to authenticated;

-- adjust_stock ahora usa la misma regla
create or replace function public.adjust_stock(
  p_tenant_id  uuid,
  p_product_id uuid,
  p_new_stock  integer,
  p_reason     text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old   integer;
  v_email text;
begin
  if auth.uid() is null then raise exception 'no_auth'; end if;
  if not public.can_adjust_stock(p_tenant_id) then raise exception 'forbidden'; end if;
  if p_new_stock is null or p_new_stock < 0 or p_new_stock > 9999999 then
    raise exception 'invalid_stock';
  end if;

  select stock into v_old from public.products
   where id = p_product_id and tenant_id = p_tenant_id
   for update;
  if not found then raise exception 'not_found'; end if;

  update public.products set stock = p_new_stock where id = p_product_id and tenant_id = p_tenant_id;

  select email into v_email from auth.users where id = auth.uid();
  insert into public.stock_movements (tenant_id, product_id, user_id, user_email, old_stock, new_stock, reason)
  values (p_tenant_id, p_product_id, auth.uid(), v_email, v_old, p_new_stock, nullif(left(p_reason, 80), ''));

  return p_new_stock;
end;
$$;
revoke all on function public.adjust_stock(uuid, uuid, integer, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, integer, text) to authenticated;
