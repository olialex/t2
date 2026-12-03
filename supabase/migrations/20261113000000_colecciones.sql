-- =========================================================
-- Colecciones manuales (Parte 20)
-- Grupos de productos que arma el cliente a mano (ej.: «Juvenil», «Urbano»), aparte de las categorías.
-- Un producto puede estar en varias colecciones y una colección tiene muchos productos.
--   1. Tablas collections y product_collections (con RLS)
--   2. catalog_facets: ahora devuelve también las colecciones (solo las que tienen productos visibles)
--   3. catalog_search: nuevo parámetro p_collection_ids (filtro por colecciones)
-- No borra ni cambia datos existentes.
-- =========================================================

-- Para que las políticas públicas sepan si la tienda está activa (la tabla tenants puede no ser legible por visitantes)
create or replace function public.collections_tenant_active(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tenants t where t.id = p_tenant_id and t.status = 'active');
$$;

revoke all on function public.collections_tenant_active(uuid) from public;
grant execute on function public.collections_tenant_active(uuid) to anon, authenticated, service_role;

-- 1. Colecciones
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  slug text not null check (slug ~ '^[a-z0-9-]{1,60}$'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index collections_slug_uq on public.collections (tenant_id, slug);
create unique index collections_name_uq on public.collections (tenant_id, lower(name));

create table public.product_collections (
  product_id uuid not null references public.products (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (product_id, collection_id)
);

create index product_collections_collection on public.product_collections (collection_id);
create index product_collections_tenant on public.product_collections (tenant_id);

-- El producto y la colección deben ser de la misma tienda que la fila
create or replace function public.product_collections_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.products p where p.id = new.product_id and p.tenant_id = new.tenant_id)
     or not exists (select 1 from public.collections c where c.id = new.collection_id and c.tenant_id = new.tenant_id) then
    raise exception 'COLECCION_INVALIDA';
  end if;
  return new;
end;
$$;

create trigger product_collections_check
  before insert or update on public.product_collections
  for each row execute function public.product_collections_check();

alter table public.collections enable row level security;
alter table public.product_collections enable row level security;

-- Cualquiera puede ver las colecciones activas de tiendas activas (para los filtros y botones de la tienda)
create policy "collections_public_read"
  on public.collections for select
  to anon, authenticated
  using (is_active and public.collections_tenant_active(tenant_id));

-- El administrador de la tienda gestiona todo
create policy "collections_manage"
  on public.collections for all
  to authenticated
  using (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin())
  with check (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin());

-- Qué productos están en cada colección: solo el panel lo lee (la tienda lo resuelve con catalog_search)
create policy "product_collections_manage"
  on public.product_collections for all
  to authenticated
  using (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin())
  with check (public.tenant_role(tenant_id) = 'admin' or public.is_platform_admin());

-- 2. Opciones para filtrar (agrega las colecciones)
create or replace function public.catalog_facets(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_price jsonb;
  v_categories jsonb;
  v_collections jsonb;
  v_options jsonb;
begin
  if not exists (select 1 from public.tenants t where t.id = p_tenant_id and t.status = 'active') then
    return jsonb_build_object('price', null, 'categories', '[]'::jsonb, 'collections', '[]'::jsonb, 'options', '[]'::jsonb);
  end if;

  select jsonb_build_object('min', min(p.price_usd), 'max', max(p.price_usd))
    into v_price
  from public.products p
  where p.tenant_id = p_tenant_id and p.is_active;

  select coalesce(jsonb_agg(jsonb_build_object('id', x.category_id, 'count', x.n)), '[]'::jsonb)
    into v_categories
  from (
    select p.category_id, count(*) as n
    from public.products p
    join public.categories c on c.id = p.category_id and c.is_active
    where p.tenant_id = p_tenant_id and p.is_active
    group by p.category_id
  ) x;

  -- Colecciones manuales activas que tienen al menos un producto visible (las vacías no se ofrecen)
  select coalesce(jsonb_agg(jsonb_build_object('id', x.collection_id, 'count', x.n)), '[]'::jsonb)
    into v_collections
  from (
    select pc.collection_id, count(*) as n
    from public.product_collections pc
    join public.collections co on co.id = pc.collection_id and co.is_active and co.tenant_id = p_tenant_id
    join public.products p on p.id = pc.product_id and p.is_active and p.tenant_id = p_tenant_id
    group by pc.collection_id
  ) x;

  -- Solo características donde el cliente elige (lista o botones): talla, color, etc.
  with raw as (
    select
      lower(f.fj ->> 'name') as lname,
      f.fj ->> 'name' as fname,
      f.fo as fpos,
      o.v as val,
      o.vo as vpos,
      f.fj -> 'colors' ->> o.v as color,
      coalesce((f.fj ->> 'swatch') = 'true', false) as swatch,
      p.id as pid
    from public.products p
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(p.attributes -> 'fields') = 'array' then p.attributes -> 'fields' else '[]'::jsonb end
    ) with ordinality as f(fj, fo)
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(f.fj -> 'options') = 'array' then f.fj -> 'options' else '[]'::jsonb end
    ) with ordinality as o(v, vo)
    where p.tenant_id = p_tenant_id
      and p.is_active
      and f.fj ->> 'kind' in ('select', 'radio')
      and coalesce(f.fj ->> 'name', '') <> ''
  ),
  vals as (
    select
      lname,
      lower(val) as lval,
      min(fname) as fname,
      min(val) as val,
      min(color) as color,
      bool_or(swatch) as swatch,
      count(distinct pid) as n,
      min(fpos) as fpos,
      min(vpos) as vpos
    from raw
    group by lname, lower(val)
  ),
  grp as (
    select
      lname,
      min(fname) as fname,
      bool_or(swatch) as swatch,
      min(fpos) as fpos,
      jsonb_agg(jsonb_build_object('value', val, 'count', n, 'color', color) order by vpos, lval) as vals
    from vals
    group by lname
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('name', g.fname, 'swatch', g.swatch, 'values', g.vals) order by g.fpos, g.lname),
    '[]'::jsonb
  )
  into v_options
  from grp g;

  return jsonb_build_object('price', v_price, 'categories', v_categories, 'collections', v_collections, 'options', v_options);
end;
$$;

-- 3. Búsqueda con filtros: ahora también por colecciones (dentro del grupo: "o").
--    Se reemplaza la versión de 13 parámetros por una con p_collection_ids al final.
drop function if exists public.catalog_search(uuid, text, uuid[], numeric, numeric, boolean, jsonb, text, integer, integer, text[], integer, integer);

create or replace function public.catalog_search(
  p_tenant_id uuid,
  p_q text default null,
  p_category_ids uuid[] default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_in_stock boolean default false,
  p_options jsonb default '{}'::jsonb,
  p_sort text default 'default',
  p_page integer default 1,
  p_page_size integer default 12,
  p_show text[] default null,
  p_period integer default null,
  p_top integer default 24,
  p_collection_ids uuid[] default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sort text := case
    when p_sort in ('default', 'newest', 'price_asc', 'price_desc', 'name_asc', 'name_desc', 'trending', 'best') then p_sort
    else 'default'
  end;
  v_size integer := greatest(1, least(coalesce(p_page_size, 12), 48));
  v_off integer := (greatest(1, least(coalesce(p_page, 1), 500)) - 1) * greatest(1, least(coalesce(p_page_size, 12), 48));
  v_opts jsonb := case when jsonb_typeof(p_options) = 'object' then p_options else '{}'::jsonb end;
  v_days integer := case when p_period in (7, 30, 90) then p_period else 30 end;
  v_top integer := greatest(1, least(coalesce(p_top, 24), 100));
  v_show text[] := coalesce(
    array(select distinct s from unnest(coalesce(p_show, '{}'::text[])) as s where s in ('featured', 'trending', 'best', 'new')),
    '{}'::text[]
  );
  v_terms text[];
  v_ids jsonb;
  v_total bigint;
begin
  if not exists (select 1 from public.tenants t where t.id = p_tenant_id and t.status = 'active') then
    return jsonb_build_object('ids', '[]'::jsonb, 'total', 0);
  end if;

  -- Palabras de la búsqueda (máximo 6), con los comodines escapados
  select coalesce(array_agg(replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_')), '{}'::text[])
    into v_terms
  from (
    select w
    from regexp_split_to_table(lower(coalesce(left(p_q, 60), '')), '\s+') as w
    where length(w) > 0
    limit 6
  ) s;

  with trend as (
    -- puntaje de interés: vistas + 3 por cada "agregar al carrito" dentro del período
    select x.product_id, x.score, row_number() over (order by x.score desc, x.product_id) as pos
    from (
      select e.product_id,
        (count(*) filter (where e.kind = 'view') + 3 * count(*) filter (where e.kind = 'add')) as score
      from public.analytics_events e
      where (v_sort = 'trending' or 'trending' = any (v_show))
        and e.tenant_id = p_tenant_id
        and e.product_id is not null
        and e.kind in ('view', 'add')
        and e.created_at >= now() - make_interval(days => v_days)
      group by e.product_id
    ) x
  ),
  sold as (
    -- unidades vendidas dentro del período (sin pedidos cancelados)
    select y.product_id, y.units, row_number() over (order by y.units desc, y.product_id) as pos
    from (
      select oi.product_id, sum(oi.quantity) as units
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where (v_sort = 'best' or 'best' = any (v_show))
        and oi.tenant_id = p_tenant_id
        and o.status <> 'cancelled'
        and o.created_at >= now() - make_interval(days => v_days)
      group by oi.product_id
    ) y
  ),
  ranked as (
    select
      p.id,
      row_number() over (
        order by
          case when v_sort = 'price_asc' then p.price_usd end asc,
          case when v_sort = 'price_desc' then p.price_usd end desc,
          case when v_sort = 'name_asc' then lower(p.name) end asc,
          case when v_sort = 'name_desc' then lower(p.name) end desc,
          case when v_sort = 'newest' then p.created_at end desc,
          case when v_sort = 'trending' then coalesce(t.score, 0) end desc,
          case when v_sort = 'best' then coalesce(s.units, 0) end desc,
          -- con el orden "recomendados", si se pidió una colección por estadística, manda su ranking
          case when v_sort = 'default' and 'trending' = any (v_show) then coalesce(t.score, 0) end desc,
          case when v_sort = 'default' and 'best' = any (v_show) then coalesce(s.units, 0) end desc,
          case when v_sort = 'default' and 'new' = any (v_show) then p.created_at end desc,
          case when v_sort = 'default' and cardinality(v_terms) > 0
               then (case when lower(p.name) like v_terms[1] || '%' then 0 else 1 end) end asc,
          p.sort_order asc,
          p.created_at desc,
          p.id
      ) as rn
    from public.products p
    left join public.categories c on c.id = p.category_id
    left join trend t on t.product_id = p.id
    left join sold s on s.product_id = p.id
    where p.tenant_id = p_tenant_id
      and p.is_active
      and (p_category_ids is null or cardinality(p_category_ids) = 0 or p.category_id = any (p_category_ids))
      and (
        p_collection_ids is null or cardinality(p_collection_ids) = 0
        or exists (
          select 1
          from public.product_collections pc
          join public.collections co on co.id = pc.collection_id and co.is_active and co.tenant_id = p_tenant_id
          where pc.product_id = p.id and pc.collection_id = any (p_collection_ids)
        )
      )
      and (p_min_price is null or p.price_usd >= p_min_price)
      and (p_max_price is null or p.price_usd <= p_max_price)
      and (not coalesce(p_in_stock, false) or p.stock is null or p.stock > 0)
      -- colecciones por estadística
      and (not ('featured' = any (v_show)) or p.is_featured)
      and (not ('new' = any (v_show)) or p.created_at >= now() - make_interval(days => v_days))
      and (not ('trending' = any (v_show)) or t.pos <= v_top)
      and (not ('best' = any (v_show)) or s.pos <= v_top)
      -- cada palabra debe aparecer en el nombre, la descripción o la categoría
      and not exists (
        select 1 from unnest(v_terms) as w(term)
        where not (
          lower(p.name) like '%' || w.term || '%'
          or lower(coalesce(p.description, '')) like '%' || w.term || '%'
          or lower(coalesce(c.name, '')) like '%' || w.term || '%'
        )
      )
      -- cada grupo de opciones pedido (Talla, Color…) debe cumplirse con alguno de sus valores
      and not exists (
        select 1 from jsonb_each(v_opts) as o(k, vals)
        where jsonb_typeof(o.vals) = 'array'
          and (case when jsonb_typeof(o.vals) = 'array' then jsonb_array_length(o.vals) else 0 end) > 0
          and not exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(p.attributes -> 'fields') = 'array' then p.attributes -> 'fields' else '[]'::jsonb end
            ) as f(fj)
            where lower(f.fj ->> 'name') = lower(o.k)
              and f.fj ->> 'kind' in ('select', 'radio')
              and jsonb_typeof(f.fj -> 'options') = 'array'
              and exists (
                select 1
                from jsonb_array_elements_text(f.fj -> 'options') as opt(v)
                where lower(opt.v) in (select lower(x.v) from jsonb_array_elements_text(case when jsonb_typeof(o.vals) = 'array' then o.vals else '[]'::jsonb end) as x(v))
              )
          )
      )
  )
  select
    coalesce(jsonb_agg(r.id order by r.rn) filter (where r.rn > v_off and r.rn <= v_off + v_size), '[]'::jsonb),
    count(*)
  into v_ids, v_total
  from ranked r;

  return jsonb_build_object('ids', v_ids, 'total', v_total);
end;
$$;

revoke all on function public.catalog_search(uuid, text, uuid[], numeric, numeric, boolean, jsonb, text, integer, integer, text[], integer, integer, uuid[]) from public;
grant execute on function public.catalog_search(uuid, text, uuid[], numeric, numeric, boolean, jsonb, text, integer, integer, text[], integer, integer, uuid[]) to anon, authenticated, service_role;
