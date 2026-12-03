-- =========================================================
-- Estadísticas propias (sin cookies) + rankings para las secciones de la tienda
-- =========================================================

-- 1. Eventos. Nadie escribe ni lee esta tabla directamente:
--    se escribe con track_event (solo el servidor) y se lee con analytics_summary (solo admins).
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind text not null check (kind in ('visit', 'view', 'add', 'search', 'search_empty')),
  product_id uuid references public.products (id) on delete set null,
  query text check (query is null or char_length(query) <= 60),
  device text check (device in ('mobile', 'tablet', 'desktop')),
  referrer text check (referrer is null or char_length(referrer) <= 80),
  session_id text not null check (session_id ~ '^[a-z0-9]{8,32}$'),
  created_at timestamptz not null default now()
);

create index if not exists analytics_events_tenant_time on public.analytics_events (tenant_id, created_at desc);
create index if not exists analytics_events_product on public.analytics_events (tenant_id, product_id, kind, created_at desc)
  where product_id is not null;

alter table public.analytics_events enable row level security;
-- (sin políticas a propósito: solo las funciones de abajo, que son "security definer", pueden usarla)

-- 2. Registrar un evento (lo llama /api/track con la llave de servidor)
create or replace function public.track_event(
  p_tenant_slug text,
  p_kind text,
  p_product_id uuid,
  p_query text,
  p_device text,
  p_referrer text,
  p_session_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug and status = 'active';
  if v_tenant is null then
    return;
  end if;

  -- Freno anti-abuso: máximo 200 eventos por visitante cada 10 minutos
  if (
    select count(*) from public.analytics_events
    where tenant_id = v_tenant and session_id = p_session_id and created_at > now() - interval '10 minutes'
  ) >= 200 then
    return;
  end if;

  insert into public.analytics_events (tenant_id, kind, product_id, query, device, referrer, session_id)
  values (
    v_tenant,
    p_kind,
    case when p_kind in ('view', 'add') then p_product_id end,
    case when p_kind in ('search', 'search_empty') then nullif(left(lower(btrim(p_query)), 60), '') end,
    p_device,
    nullif(left(p_referrer, 80), ''),
    p_session_id
  );
exception when others then
  -- una estadística nunca debe romper la tienda
  return;
end;
$$;

revoke all on function public.track_event(text, text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.track_event(text, text, uuid, text, text, text, text) to service_role;

-- 3. Resumen para el panel (solo admin de la tienda o superadmin)
create or replace function public.analytics_summary(p_tenant_id uuid, p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_from timestamptz := now() - make_interval(days => v_days);
  v_prev timestamptz := now() - make_interval(days => v_days * 2);
  v_tz constant text := 'America/Caracas';
  v_result jsonb;
begin
  if not (public.tenant_role(p_tenant_id) = 'admin' or public.is_platform_admin()) then
    raise exception 'NO_AUTORIZADO';
  end if;

  select jsonb_build_object(
    'days', v_days,
    'totals', (
      select jsonb_build_object(
        'visitors', count(distinct session_id) filter (where kind = 'visit'),
        'visits', count(*) filter (where kind = 'visit'),
        'views', count(*) filter (where kind = 'view'),
        'adds', count(*) filter (where kind = 'add'),
        'searches', count(*) filter (where kind in ('search', 'search_empty')),
        'empty_searches', count(*) filter (where kind = 'search_empty')
      )
      from public.analytics_events where tenant_id = p_tenant_id and created_at >= v_from
    ),
    'prev', (
      select jsonb_build_object(
        'visitors', count(distinct session_id) filter (where kind = 'visit'),
        'views', count(*) filter (where kind = 'view'),
        'adds', count(*) filter (where kind = 'add')
      )
      from public.analytics_events where tenant_id = p_tenant_id and created_at >= v_prev and created_at < v_from
    ),
    'orders', (
      select jsonb_build_object(
        'count', count(*),
        'revenue', coalesce(sum(total_usd), 0),
        'prev_count', (
          select count(*) from public.orders o2
          where o2.tenant_id = p_tenant_id and o2.status <> 'cancelled' and o2.created_at >= v_prev and o2.created_at < v_from
        ),
        'prev_revenue', (
          select coalesce(sum(o2.total_usd), 0) from public.orders o2
          where o2.tenant_id = p_tenant_id and o2.status <> 'cancelled' and o2.created_at >= v_prev and o2.created_at < v_from
        )
      )
      from public.orders where tenant_id = p_tenant_id and status <> 'cancelled' and created_at >= v_from
    ),
    'daily', (
      select coalesce(jsonb_agg(row_to_json(d) order by d.day), '[]'::jsonb) from (
        select g.day::date as day,
          coalesce(e.visits, 0) as visits, coalesce(e.views, 0) as views, coalesce(e.adds, 0) as adds,
          coalesce(o.orders, 0) as orders
        from generate_series((now() at time zone v_tz)::date - (v_days - 1), (now() at time zone v_tz)::date, interval '1 day') as g(day)
        left join (
          select (created_at at time zone v_tz)::date as day,
            count(*) filter (where kind = 'visit') as visits,
            count(*) filter (where kind = 'view') as views,
            count(*) filter (where kind = 'add') as adds
          from public.analytics_events where tenant_id = p_tenant_id and created_at >= v_from group by 1
        ) e on e.day = g.day::date
        left join (
          select (created_at at time zone v_tz)::date as day, count(*) as orders
          from public.orders where tenant_id = p_tenant_id and status <> 'cancelled' and created_at >= v_from group by 1
        ) o on o.day = g.day::date
      ) d
    ),
    'products', (
      select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
        select p.id, p.name,
          coalesce(e.views, 0) as views, coalesce(e.adds, 0) as adds,
          coalesce(s.sold, 0) as sold, coalesce(s.revenue, 0) as revenue
        from public.products p
        left join (
          select product_id,
            count(*) filter (where kind = 'view') as views,
            count(*) filter (where kind = 'add') as adds
          from public.analytics_events
          where tenant_id = p_tenant_id and product_id is not null and created_at >= v_from group by 1
        ) e on e.product_id = p.id
        left join (
          select oi.product_id, sum(oi.quantity) as sold, sum(oi.line_total_usd) as revenue
          from public.order_items oi join public.orders o on o.id = oi.order_id
          where oi.tenant_id = p_tenant_id and o.status <> 'cancelled' and o.created_at >= v_from group by 1
        ) s on s.product_id = p.id
        where p.tenant_id = p_tenant_id and (e.product_id is not null or s.product_id is not null)
        order by (coalesce(e.views, 0) + 3 * coalesce(e.adds, 0) + 5 * coalesce(s.sold, 0)) desc
        limit 60
      ) t
    ),
    'searches', (
      select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
        select query as q, count(*) as n, count(*) filter (where kind = 'search_empty') as empty
        from public.analytics_events
        where tenant_id = p_tenant_id and kind in ('search', 'search_empty') and query is not null and created_at >= v_from
        group by query order by count(*) desc limit 30
      ) t
    ),
    'devices', (
      select coalesce(jsonb_object_agg(device, n), '{}'::jsonb) from (
        select coalesce(device, 'desktop') as device, count(*) as n
        from public.analytics_events
        where tenant_id = p_tenant_id and kind = 'visit' and created_at >= v_from group by 1
      ) t
    ),
    'referrers', (
      select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
        select coalesce(referrer, 'Directo / WhatsApp') as ref, count(*) as n
        from public.analytics_events
        where tenant_id = p_tenant_id and kind = 'visit' and created_at >= v_from
        group by 1 order by count(*) desc limit 8
      ) t
    ),
    'hours', (
      select coalesce(jsonb_agg(coalesce(h.n, 0) order by g.hr), '[]'::jsonb)
      from generate_series(0, 23) as g(hr)
      left join (
        select extract(hour from created_at at time zone v_tz)::int as hr, count(*) as n
        from public.analytics_events
        where tenant_id = p_tenant_id and kind = 'visit' and created_at >= v_from group by 1
      ) h on h.hr = g.hr
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.analytics_summary(uuid, integer) from public, anon;
grant execute on function public.analytics_summary(uuid, integer) to authenticated;

-- 4. Rankings públicos (solo devuelven ids de productos ACTIVOS; sirven a las secciones de la tienda)
create or replace function public.top_selling_products(p_tenant_id uuid, p_days integer default 90, p_limit integer default 8)
returns table (product_id uuid, units bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select oi.product_id, sum(oi.quantity)::bigint as units
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.products p on p.id = oi.product_id
  where oi.tenant_id = p_tenant_id
    and o.status <> 'cancelled'
    and o.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 365)))
    and p.is_active
  group by oi.product_id
  order by units desc, oi.product_id
  limit greatest(1, least(coalesce(p_limit, 8), 24));
$$;

create or replace function public.trending_products(p_tenant_id uuid, p_days integer default 30, p_limit integer default 8)
returns table (product_id uuid, score bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select e.product_id,
    (count(*) filter (where e.kind = 'view') + 3 * count(*) filter (where e.kind = 'add'))::bigint as score
  from public.analytics_events e
  join public.products p on p.id = e.product_id
  where e.tenant_id = p_tenant_id
    and e.product_id is not null
    and e.kind in ('view', 'add')
    and e.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
    and p.is_active
  group by e.product_id
  order by score desc, e.product_id
  limit greatest(1, least(coalesce(p_limit, 8), 24));
$$;

revoke all on function public.top_selling_products(uuid, integer, integer) from public;
revoke all on function public.trending_products(uuid, integer, integer) from public;
grant execute on function public.top_selling_products(uuid, integer, integer) to anon, authenticated, service_role;
grant execute on function public.trending_products(uuid, integer, integer) to anon, authenticated, service_role;
