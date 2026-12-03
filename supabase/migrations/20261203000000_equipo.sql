-- Equipo: el administrador de una tienda gestiona a SU personal (staff) desde Ajustes → Equipo.
-- Reglas (se revisan DENTRO de cada función, no en la página):
--   · Solo el administrador de esa tienda o el superadmin pueden usarlas.
--   · Un administrador de tienda solo agrega, cambia o quita personal (staff). Crear o tocar administradores es del superadmin.
--   · La persona debe tener ya una cuenta creada en Supabase Auth (se busca por correo).
-- Se puede ejecutar varias veces sin problema. No usa la llave service_role.

create or replace function public._team_guard(p_tenant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not (public.tenant_role(p_tenant_id) = 'admin' or public.is_platform_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.team_list(p_tenant_id uuid)
returns table (user_id uuid, email text, role text, status text, can_stock boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._team_guard(p_tenant_id);
  return query
  select m.user_id, u.email::text, m.role, m.status, coalesce(sp.can_stock, false)
  from public.tenant_members m
  join auth.users u on u.id = m.user_id
  left join public.staff_permissions sp on sp.tenant_id = m.tenant_id and sp.user_id = m.user_id
  where m.tenant_id = p_tenant_id
  order by m.role, u.email;
end;
$$;

create or replace function public.team_set_staff(p_tenant_id uuid, p_email text, p_status text, p_can_stock boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_role text;
begin
  perform public._team_guard(p_tenant_id);
  if p_status not in ('active', 'inactive') then raise exception 'invalid_status'; end if;

  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if v_user is null then raise exception 'user_not_found'; end if;

  select m.role into v_role from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = v_user;
  -- Si ya es administrador de esta tienda, aquí no se toca (eso lo hace el superadmin)
  if v_role = 'admin' then raise exception 'is_admin'; end if;

  if v_role is null then
    insert into public.tenant_members (tenant_id, user_id, role, status) values (p_tenant_id, v_user, 'staff', p_status);
  else
    update public.tenant_members set status = p_status where tenant_id = p_tenant_id and user_id = v_user;
  end if;

  insert into public.staff_permissions (tenant_id, user_id, can_stock) values (p_tenant_id, v_user, coalesce(p_can_stock, false))
  on conflict (tenant_id, user_id) do update set can_stock = excluded.can_stock;
end;
$$;

create or replace function public.team_remove_staff(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_role text;
begin
  perform public._team_guard(p_tenant_id);
  select m.role into v_role from public.tenant_members m where m.tenant_id = p_tenant_id and m.user_id = p_user_id;
  if v_role is null then return; end if;
  if v_role <> 'staff' then raise exception 'is_admin'; end if;
  delete from public.staff_permissions where tenant_id = p_tenant_id and user_id = p_user_id;
  delete from public.tenant_members where tenant_id = p_tenant_id and user_id = p_user_id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    '_team_guard(uuid)',
    'team_list(uuid)',
    'team_set_staff(uuid,text,text,boolean)',
    'team_remove_staff(uuid,uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
