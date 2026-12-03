-- Personal (staff): cambiar las existencias de un producto SIN poder tocar nada más, y dejar el cambio anotado.
-- Se puede ejecutar varias veces sin problema.

create table if not exists public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  user_email  text,
  old_stock   integer,                 -- null = sin límite
  new_stock   integer not null check (new_stock >= 0),
  reason      text,
  created_at  timestamptz not null default now()
);
create index if not exists stock_movements_tenant_idx on public.stock_movements (tenant_id, created_at desc);
create index if not exists stock_movements_product_idx on public.stock_movements (product_id, created_at desc);

alter table public.stock_movements enable row level security;

-- Se puede LEER el historial de tu tienda (admin, personal o superadmin). Nadie escribe directo: solo la función de abajo.
drop policy if exists stock_movements_read on public.stock_movements;
create policy stock_movements_read on public.stock_movements
  for select to authenticated
  using (public.is_platform_admin() or public.tenant_role(tenant_id) in ('admin', 'staff'));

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
  if not (public.is_platform_admin() or public.tenant_role(p_tenant_id) in ('admin', 'staff')) then
    raise exception 'forbidden';
  end if;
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
