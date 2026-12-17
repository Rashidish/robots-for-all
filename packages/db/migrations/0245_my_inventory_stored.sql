-- Inventory IN-c2 (docs/specs/inventory.md IN-8, IN-13): an individual adult's My inventory,
-- stored by Robots For All when they choose it.
--   * Opt-in: My inventory asks once where to keep it, on this phone (the default) or stored on
--     their account. The choice can be changed at any time; the page copies the list to the new
--     place, then deletes it from the old one.
--   * Behind its own sub-switch, inventory.individual_stored, which starts off. While it is off
--     nobody can store anything new, but a list already stored stays readable, can be exported
--     and moved to the phone, and can be deleted.
--   * Deleted with the account (cascade from auth.users). Never joined to the board register,
--     the lost-board flow or any report: a board is only the code the person typed.
--   * Adults only. Only the owner reads or changes their own list.

insert into public.module_subs (id, module, feature) values
  ('inventory.individual_stored', 'inventory', 'inventory_stored');
insert into public.module_sub_values (sub, level, is_on, reason)
values ('inventory.individual_stored', 'platform', false,
        'Starts off until the owner switches it on (inventory IN-13).');

create table public.my_inventory_choice (
  user_id uuid primary key references auth.users (id) on delete cascade,
  place text not null check (place in ('phone', 'stored')),
  chosen_at timestamptz not null default now()
);
create table public.my_inventory_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9-]{8,64}$'),
  item jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.my_inventory_choice enable row level security;
alter table public.my_inventory_items enable row level security;
revoke all on public.my_inventory_choice, public.my_inventory_items
  from public, anon, authenticated;

/** One My inventory item, as the page keeps it (apps/web/src/inventory/mine.ts isMyItem). */
create function public.my_inventory_valid(p jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and coalesce(p ->> 'id' ~ '^[A-Za-z0-9-]{8,64}$', false)
     and coalesce(p ->> 'kind' in ('kit', 'part', 'consumable', 'board'), false)
     and (p -> 'part' is null or jsonb_typeof(p -> 'part') = 'null'
          or coalesce(p ->> 'part' ~ '^[a-z0-9][a-z0-9-]{1,59}$', false))
     and (p -> 'name' is null or jsonb_typeof(p -> 'name') = 'null'
          or char_length(btrim(p ->> 'name')) between 1 and 60)
     and (p -> 'code' is null or jsonb_typeof(p -> 'code') = 'null'
          or coalesce(p ->> 'code' ~ '^[A-Za-z0-9-]{3,20}$', false))
     and (case when p ->> 'kind' = 'board' then coalesce(p ->> 'code' ~ '^[A-Za-z0-9-]{3,20}$', false)
               else p ->> 'part' is not null or p ->> 'name' is not null end)
     and jsonb_typeof(p -> 'quantity') = 'number'
     and (p ->> 'quantity')::numeric between 0 and 100000
     and (p ->> 'quantity')::numeric = floor((p ->> 'quantity')::numeric)
     and (p -> 'place' is null or jsonb_typeof(p -> 'place') = 'null'
          or char_length(btrim(p ->> 'place')) between 1 and 40)
     and (p -> 'reorder_level' is null or jsonb_typeof(p -> 'reorder_level') = 'null'
          or (jsonb_typeof(p -> 'reorder_level') = 'number'
              and (p ->> 'reorder_level')::numeric between 0 and 100000
              and p ->> 'kind' = 'consumable'))
     and jsonb_typeof(p -> 'at') = 'number'
$$;

create function public.my_inventory_can_store() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on('inventory.individual_stored', null)
$$;

/** The choice (null when not made yet), whether storing is open, and the stored list. */
create function public.my_inventory_get() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  return jsonb_build_object(
    'choice', (select place from public.my_inventory_choice where user_id = v_me),
    'can_store', public.my_inventory_can_store(),
    'items', coalesce((select jsonb_agg(item order by id) from public.my_inventory_items
                        where user_id = v_me), '[]'::jsonb));
end
$$;

/**
 * Keeps the list on the account in place of what is there (choosing "stored", importing, or
 * moving from the phone), and records the choice. Refused while storing is switched off.
 */
create function public.my_inventory_store(p_items jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
  v_n int;
begin
  if not public.my_inventory_can_store() then
    raise exception 'storing My inventory is switched off' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'at most 500 items' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where not public.my_inventory_valid(e)) then
    raise exception 'an item is not right' using errcode = '22023';
  end if;
  delete from public.my_inventory_items where user_id = v_me;
  insert into public.my_inventory_items (user_id, id, item)
  select distinct on (e ->> 'id') v_me, e ->> 'id', e
    from jsonb_array_elements(p_items) e
   order by e ->> 'id', (e ->> 'at')::numeric desc;
  get diagnostics v_n = row_count;
  insert into public.my_inventory_choice (user_id, place) values (v_me, 'stored')
  on conflict (user_id) do update set place = 'stored', chosen_at = now();
  return v_n;
end
$$;

/** Adds or changes one stored item. Refused while storing is off or the list is on the phone. */
create function public.my_inventory_put(p_item jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  if not public.my_inventory_can_store() then
    raise exception 'storing My inventory is switched off' using errcode = '42501';
  end if;
  if coalesce((select place from public.my_inventory_choice where user_id = v_me), 'phone')
     <> 'stored' then
    raise exception 'My inventory is kept on the phone' using errcode = '42501';
  end if;
  if not public.my_inventory_valid(p_item) then
    raise exception 'the item is not right' using errcode = '22023';
  end if;
  if not exists (select 1 from public.my_inventory_items
                  where user_id = v_me and id = p_item ->> 'id')
     and (select count(*) from public.my_inventory_items where user_id = v_me) >= 500 then
    raise exception 'at most 500 items' using errcode = '22023';
  end if;
  insert into public.my_inventory_items (user_id, id, item)
  values (v_me, p_item ->> 'id', p_item)
  on conflict (user_id, id) do update set item = excluded.item, updated_at = now();
end
$$;

/** Deletes one stored item: always allowed, also while storing is switched off. */
create function public.my_inventory_remove(p_id text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  delete from public.my_inventory_items where user_id = v_me and id = p_id;
end
$$;

/**
 * Keeps the list on the phone from now on: deletes everything stored (after the page has copied
 * it to the phone) and records the choice. Always allowed.
 */
create function public.my_inventory_keep_on_phone() returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  delete from public.my_inventory_items where user_id = v_me;
  insert into public.my_inventory_choice (user_id, place) values (v_me, 'phone')
  on conflict (user_id) do update set place = 'phone', chosen_at = now();
end
$$;

revoke all on function public.my_inventory_valid(jsonb), public.my_inventory_can_store(),
  public.my_inventory_get(), public.my_inventory_store(jsonb), public.my_inventory_put(jsonb),
  public.my_inventory_remove(text), public.my_inventory_keep_on_phone()
  from public, anon;
grant execute on function public.my_inventory_get(), public.my_inventory_store(jsonb),
  public.my_inventory_put(jsonb), public.my_inventory_remove(text),
  public.my_inventory_keep_on_phone() to authenticated;
