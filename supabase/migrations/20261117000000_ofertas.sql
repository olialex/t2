-- Parte 29: ofertas (descuento en % sobre productos elegidos).
-- Diseño: price_usd SIEMPRE es el precio vigente (el que se cobra). Si hay oferta, el precio normal se guarda en
-- regular_price_usd. Así carrito, pedidos, WhatsApp, buscador y asistente siguen funcionando sin cambios.
alter table public.products
  add column if not exists regular_price_usd numeric,
  add column if not exists offer_percent smallint,
  add column if not exists offer_ends_at timestamptz;

alter table public.products drop constraint if exists products_offer_chk;
alter table public.products add constraint products_offer_chk check (
  (regular_price_usd is null and offer_percent is null and offer_ends_at is null)
  or (regular_price_usd is not null and regular_price_usd > 0 and offer_percent is not null and offer_percent between 1 and 90)
);

-- Si alguien edita el precio de un producto que está en oferta (formulario, importación, edición masiva),
-- ese valor pasa a ser el nuevo precio normal y la oferta se vuelve a aplicar encima.
create or replace function public.products_offer_guard()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('listo.offer_op', true), '') = '1' then return new; end if;
  if old.regular_price_usd is not null
     and new.regular_price_usd is not distinct from old.regular_price_usd
     and new.price_usd is distinct from old.price_usd then
    new.regular_price_usd := new.price_usd;
    new.price_usd := greatest(0.01, round(new.price_usd * (100 - new.offer_percent) / 100.0, 2));
  end if;
  return new;
end $$;

drop trigger if exists products_offer_guard on public.products;
create trigger products_offer_guard before update on public.products
  for each row execute function public.products_offer_guard();

-- Aplicar oferta (SECURITY INVOKER: las políticas RLS de products siguen decidiendo qué filas se pueden cambiar)
create or replace function public.apply_offer(p_tenant_id uuid, p_ids uuid[], p_percent integer, p_ends timestamptz)
returns integer language plpgsql as $$
declare n integer;
begin
  if p_percent is null or p_percent < 1 or p_percent > 90 then raise exception 'PORCENTAJE_INVALIDO'; end if;
  if p_ends is not null and p_ends <= now() then raise exception 'FECHA_INVALIDA'; end if;
  perform set_config('listo.offer_op', '1', true);
  update public.products set
    regular_price_usd = coalesce(regular_price_usd, price_usd),
    offer_percent = p_percent,
    offer_ends_at = p_ends,
    price_usd = greatest(0.01, round(coalesce(regular_price_usd, price_usd) * (100 - p_percent) / 100.0, 2))
  where tenant_id = p_tenant_id and id = any(p_ids);
  get diagnostics n = row_count;
  perform set_config('listo.offer_op', '', true);
  return n;
end $$;

-- Quitar oferta (p_ids null = todas las del negocio): el producto vuelve a su precio normal
create or replace function public.end_offer(p_tenant_id uuid, p_ids uuid[] default null)
returns integer language plpgsql as $$
declare n integer;
begin
  perform set_config('listo.offer_op', '1', true);
  update public.products set
    price_usd = regular_price_usd, regular_price_usd = null, offer_percent = null, offer_ends_at = null
  where tenant_id = p_tenant_id and regular_price_usd is not null and (p_ids is null or id = any(p_ids));
  get diagnostics n = row_count;
  perform set_config('listo.offer_op', '', true);
  return n;
end $$;

-- Termina las ofertas con fecha vencida (se llama al abrir el panel y la tienda; no necesita tareas programadas)
create or replace function public.expire_offers(p_tenant_id uuid)
returns integer language plpgsql as $$
declare n integer;
begin
  perform set_config('listo.offer_op', '1', true);
  update public.products set
    price_usd = regular_price_usd, regular_price_usd = null, offer_percent = null, offer_ends_at = null
  where tenant_id = p_tenant_id and regular_price_usd is not null and offer_ends_at is not null and offer_ends_at <= now();
  get diagnostics n = row_count;
  perform set_config('listo.offer_op', '', true);
  return n;
end $$;

grant execute on function public.apply_offer(uuid, uuid[], integer, timestamptz) to authenticated;
grant execute on function public.end_offer(uuid, uuid[]) to authenticated;
grant execute on function public.expire_offers(uuid) to authenticated, service_role;
