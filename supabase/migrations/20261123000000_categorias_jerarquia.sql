-- Categorías con jerarquía de 2 niveles (padre → hija), impuesta por la base de datos.
-- La interfaz tampoco ofrece un tercer nivel, pero la regla vive aquí para que
-- nada (panel, importaciones, IA) pueda romperla.

alter table public.categories
  add column if not exists parent_id uuid references public.categories(id) on delete restrict;

create index if not exists categories_parent_idx on public.categories (parent_id);

create or replace function public.categories_enforce_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_tenant uuid;
  v_parent_parent uuid;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Una categoría no puede ser su propia padre' using errcode = '23514';
  end if;

  -- Bloquea la fila padre para que dos cambios simultáneos no creen un tercer nivel.
  select tenant_id, parent_id
    into v_parent_tenant, v_parent_parent
    from public.categories
   where id = new.parent_id
   for update;

  if not found then
    raise exception 'La categoría padre no existe' using errcode = '23503';
  end if;

  if v_parent_tenant is distinct from new.tenant_id then
    raise exception 'La categoría padre pertenece a otro negocio' using errcode = '23514';
  end if;

  if v_parent_parent is not null then
    raise exception 'Solo se permiten 2 niveles de categorías (padre → subcategoría)' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and exists (select 1 from public.categories where parent_id = new.id) then
    raise exception 'Esta categoría ya tiene subcategorías; no puede pasar a ser subcategoría' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists categories_hierarchy on public.categories;
create trigger categories_hierarchy
  before insert or update of parent_id, tenant_id on public.categories
  for each row execute function public.categories_enforce_hierarchy();

comment on column public.categories.parent_id is
  'Categoría padre (máx. 2 niveles). NULL = categoría de primer nivel.';
