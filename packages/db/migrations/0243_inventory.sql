-- Inventory IN-a1 (spec docs/specs/inventory.md IN-1, IN-3, IN-4, IN-10, IN-11, IN-13, IN-14):
-- an organisation's kits, parts and consumables, for adults only.
--   * The inventory module (packages/modules/src/modules.ts) with its platform switch, and its
--     running-low alerts sub-switch (packages/modules/src/limits.ts), mirrored here.
--   * Who sees what (IN-1): the organisation's admins see and change every item; its teachers and
--     coaches see the shared items and change the items of their own classes. A family group's
--     parents are its admins. Learners are refused by every call (require_adult), and the module
--     check refuses every call while it is switched off; the data stays untouched (IN-13).
--   * Offline counts (IN-11): a count made on a phone carries the time the phone last saw the item;
--     when the item changed since, the lower quantity is kept and the item is flagged.
--   * Running low (IN-4): a consumable at or below its reorder level gets one alert until it is
--     filled again; the alert lists live here for the page (delivery to the admin's inbox comes
--     with IN-a3).
--   * Every change is in the organisation's inventory log (IN-14): who, when, before and after.
-- Nothing here names a learner, and no item is ever linked to one.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('inventory', 'parts', 'addon', null, array['accounts'], 'inventory', null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'inventory', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('inventory');
insert into public.module_subs (id, module, feature) values
  ('inventory.consumable_alerts', 'inventory', 'inventory_alerts');

-- --- Tables ------------------------------------------------------------------------------------

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  -- The class it belongs to (its teachers may change it); null: shared, the admins' own.
  class_id uuid references public.classes (id) on delete set null,
  kind text not null check (kind in ('kit', 'part', 'consumable')),
  -- A parts catalogue id (content/parts/catalogue.json), so prices and pictures come from there.
  part text check (part ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  name text check (char_length(btrim(name)) between 1 and 60),
  quantity integer not null default 0 check (quantity between 0 and 100000),
  place text check (char_length(btrim(place)) between 1 and 40),
  condition text not null default 'good' check (condition in ('good', 'worn', 'broken')),
  source text check (source in ('bought', 'sponsored', 'donated', 'made')),
  reorder_level integer check (reorder_level between 0 and 100000),
  -- A count from a phone met a newer change: the lower quantity was kept (IN-11).
  flagged boolean not null default false,
  low_alerted boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (part is not null or name is not null),
  check (reorder_level is null or kind = 'consumable')
);
create index inventory_items_org on public.inventory_items (organisation_id);

/** A kit's parts (IN-3): how many of each a full kit has, and how many are missing. */
create table public.inventory_kit_parts (
  kit_id uuid not null references public.inventory_items (id) on delete cascade,
  part text not null check (part ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  expected integer not null check (expected between 1 and 1000),
  missing integer not null default 0 check (missing between 0 and 100000),
  primary key (kit_id, part)
);

/** A dated stock take (IN-10). */
create table public.inventory_stocktakes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  class_id uuid references public.classes (id) on delete set null,
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  counted integer not null default 0
);

/** Running-low alerts (IN-4): one per time a consumable falls to its reorder level. */
create table public.inventory_alerts (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  quantity integer not null,
  reorder_level integer not null,
  at timestamptz not null default now(),
  seen_at timestamptz
);

/** The organisation's inventory log (IN-14). */
create table public.inventory_log (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  item_id uuid,
  stocktake_id uuid references public.inventory_stocktakes (id) on delete set null,
  action text not null check (action in ('add', 'change', 'count', 'remove', 'clear_flag',
    'stocktake_start', 'stocktake_finish')),
  who uuid references auth.users (id) on delete set null,
  at timestamptz not null default now(),
  before jsonb,
  after jsonb
);
create index inventory_log_org on public.inventory_log (organisation_id, at desc);

alter table public.inventory_items enable row level security;
alter table public.inventory_kit_parts enable row level security;
alter table public.inventory_stocktakes enable row level security;
alter table public.inventory_alerts enable row level security;
alter table public.inventory_log enable row level security;
-- Everything goes through the functions below, which check who is asking.
revoke all on public.inventory_items, public.inventory_kit_parts, public.inventory_stocktakes,
  public.inventory_alerts, public.inventory_log from public, anon, authenticated;

-- --- Checks ------------------------------------------------------------------------------------

/**
 * The adult asking may use this organisation's inventory: an adult (learners are refused), the
 * module on, and staff of the organisation; anything else reads as not found (IN-1, IN-13).
 */
create function public.inventory_guard(p_org uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  if p_org is null or not public.is_org_staff(p_org) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if not public.module_on('inventory', p_org) then
    raise exception 'inventory is switched off' using errcode = '42501';
  end if;
  return v_me;
end
$$;

/** May the adult change an item of this class (null: a shared item)? Admins any; staff theirs. */
create function public.inventory_may_change(p_org uuid, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_org_staff(p_org, true)
      or (p_class is not null and public.is_class_staff(p_class)
          and exists (select 1 from public.classes c
                       where c.id = p_class and c.organisation_id = p_org))
$$;

/** The item as the log and the page see it. */
create function public.inventory_item_json(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'class_id', i.class_id, 'kind', i.kind, 'part', i.part,
           'name', i.name, 'quantity', i.quantity, 'place', i.place, 'condition', i.condition,
           'source', i.source, 'reorder_level', i.reorder_level, 'flagged', i.flagged,
           'updated_at', i.updated_at,
           'kit_parts', coalesce((select jsonb_agg(jsonb_build_object('part', k.part,
                                     'expected', k.expected, 'missing', k.missing) order by k.part)
                                    from public.inventory_kit_parts k where k.kit_id = i.id),
                                 '[]'::jsonb))
    from public.inventory_items i where i.id = p_id
$$;

/** Raise one running-low alert when a consumable reaches its reorder level; reset once filled. */
create function public.inventory_check_low(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_items;
begin
  select * into v from public.inventory_items where id = p_id;
  if v.kind <> 'consumable' or v.reorder_level is null then
    if v.low_alerted then
      update public.inventory_items set low_alerted = false where id = p_id;
    end if;
    return;
  end if;
  if v.quantity > v.reorder_level then
    if v.low_alerted then
      update public.inventory_items set low_alerted = false where id = p_id;
      -- Filled again: the open alert is done with.
      update public.inventory_alerts set seen_at = now() where item_id = p_id and seen_at is null;
    end if;
  elsif not v.low_alerted
        and public.module_sub_on('inventory.consumable_alerts', v.organisation_id) then
    insert into public.inventory_alerts (organisation_id, item_id, quantity, reorder_level)
    values (v.organisation_id, v.id, v.quantity, v.reorder_level);
    update public.inventory_items set low_alerted = true where id = p_id;
  end if;
end
$$;

-- --- Calls ------------------------------------------------------------------------------------

/**
 * The organisation's inventory as the adult may see it: every item for admins, the shared items
 * and their own classes' items for teachers and coaches, each with whether they may change it;
 * the open running-low alerts; the latest stock take.
 */
create function public.inventory_list(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_admin boolean;
begin
  perform public.inventory_guard(p_org);
  v_admin := public.is_org_staff(p_org, true);
  return jsonb_build_object(
    'admin', v_admin,
    'items', coalesce((
      select jsonb_agg(public.inventory_item_json(i.id)
               || jsonb_build_object('may_change', public.inventory_may_change(p_org, i.class_id))
               order by i.kind, coalesce(i.name, i.part))
        from public.inventory_items i
       where i.organisation_id = p_org
         and (v_admin or i.class_id is null or public.is_class_staff(i.class_id))), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'item_id', a.item_id,
               'quantity', a.quantity, 'reorder_level', a.reorder_level, 'at', a.at) order by a.at)
        from public.inventory_alerts a
        join public.inventory_items i on i.id = a.item_id
       where a.organisation_id = p_org and a.seen_at is null and i.low_alerted
         and (v_admin or i.class_id is null or public.is_class_staff(i.class_id))), '[]'::jsonb),
    'stocktake', (
      select jsonb_build_object('id', s.id, 'started_at', s.started_at,
               'finished_at', s.finished_at, 'counted', s.counted)
        from public.inventory_stocktakes s
       where s.organisation_id = p_org
       order by s.started_at desc limit 1));
end
$$;

/**
 * Add an item (p_id null) or change one: kind, part or name, quantity, place, condition, source,
 * reorder level and, for a kit, its parts ([{part, expected, missing}]). Returns its id.
 */
create function public.inventory_save(p_org uuid, p_id uuid, p_item jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.inventory_guard(p_org);
  v_old public.inventory_items;
  v_before jsonb;
  v_class uuid := nullif(p_item ->> 'class_id', '')::uuid;
  v_kind text := p_item ->> 'kind';
  v_id uuid := p_id;
  v_part jsonb;
begin
  if v_class is not null and not exists (select 1 from public.classes c
                                          where c.id = v_class and c.organisation_id = p_org) then
    raise exception 'that class is not in this organisation' using errcode = '22023';
  end if;
  if p_id is not null then
    select * into v_old from public.inventory_items where id = p_id and organisation_id = p_org;
    if v_old.id is null then
      raise exception 'not found' using errcode = 'P0002';
    end if;
    if not public.inventory_may_change(p_org, v_old.class_id) then
      raise exception 'only the organisation''s admins change this item' using errcode = '42501';
    end if;
    v_before := public.inventory_item_json(p_id);
  end if;
  if not public.inventory_may_change(p_org, v_class) then
    raise exception 'only the organisation''s admins change shared items' using errcode = '42501';
  end if;
  if v_kind is null or v_kind not in ('kit', 'part', 'consumable') then
    raise exception 'choose kit, part or consumable' using errcode = '22023';
  end if;
  if jsonb_typeof(p_item -> 'kit_parts') = 'array' and v_kind <> 'kit'
     and jsonb_array_length(p_item -> 'kit_parts') > 0 then
    raise exception 'only a kit has parts' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.inventory_items (organisation_id, class_id, kind, part, name, quantity,
      place, condition, source, reorder_level, updated_by)
    values (p_org, v_class, v_kind, nullif(p_item ->> 'part', ''),
      nullif(btrim(p_item ->> 'name'), ''), coalesce((p_item ->> 'quantity')::integer, 0),
      nullif(btrim(p_item ->> 'place'), ''), coalesce(p_item ->> 'condition', 'good'),
      nullif(p_item ->> 'source', ''), (p_item ->> 'reorder_level')::integer, v_me)
    returning id into v_id;
  else
    update public.inventory_items set
      class_id = v_class, kind = v_kind, part = nullif(p_item ->> 'part', ''),
      name = nullif(btrim(p_item ->> 'name'), ''),
      quantity = coalesce((p_item ->> 'quantity')::integer, quantity),
      place = nullif(btrim(p_item ->> 'place'), ''),
      condition = coalesce(p_item ->> 'condition', 'good'),
      source = nullif(p_item ->> 'source', ''),
      reorder_level = (p_item ->> 'reorder_level')::integer,
      updated_by = v_me, updated_at = now()
     where id = p_id;
  end if;

  if v_kind = 'kit' and jsonb_typeof(p_item -> 'kit_parts') = 'array' then
    if jsonb_array_length(p_item -> 'kit_parts') > 60 then
      raise exception 'a kit lists at most 60 parts' using errcode = '22023';
    end if;
    delete from public.inventory_kit_parts where kit_id = v_id;
    for v_part in select * from jsonb_array_elements(p_item -> 'kit_parts') loop
      insert into public.inventory_kit_parts (kit_id, part, expected, missing)
      values (v_id, v_part ->> 'part', (v_part ->> 'expected')::integer,
              coalesce((v_part ->> 'missing')::integer, 0));
    end loop;
  elsif v_kind <> 'kit' then
    delete from public.inventory_kit_parts where kit_id = v_id;
  end if;

  perform public.inventory_check_low(v_id);
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (p_org, v_id, case when p_id is null then 'add' else 'change' end, v_me, v_before,
          public.inventory_item_json(v_id));
  return v_id;
end
$$;

/**
 * A count (IN-10, IN-11): p_seen is when the phone last saw the item (null when online and up to
 * date). When the item changed after that, the lower quantity is kept and the item is flagged.
 * Returns {quantity, flagged}.
 */
create function public.inventory_count(p_item uuid, p_quantity integer, p_seen timestamptz,
  p_stocktake uuid default null) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_items;
  v_me uuid;
  v_qty integer := p_quantity;
  v_flag boolean;
begin
  select * into v from public.inventory_items where id = p_item;
  if v.id is null then
    perform public.require_adult();
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_me := public.inventory_guard(v.organisation_id);
  if not (v.class_id is null or public.is_org_staff(v.organisation_id, true)
          or public.is_class_staff(v.class_id)) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_quantity is null or p_quantity not between 0 and 100000 then
    raise exception 'count 0 to 100000' using errcode = '22023';
  end if;
  if p_stocktake is not null and not exists (
       select 1 from public.inventory_stocktakes s
        where s.id = p_stocktake and s.organisation_id = v.organisation_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_flag := v.flagged;
  if p_seen is not null and v.updated_at > p_seen then
    v_qty := least(v.quantity, p_quantity);
    v_flag := true;
  end if;
  update public.inventory_items
     set quantity = v_qty, flagged = v_flag, updated_by = v_me, updated_at = now()
   where id = p_item;
  perform public.inventory_check_low(p_item);
  insert into public.inventory_log (organisation_id, item_id, stocktake_id, action, who, before,
    after)
  values (v.organisation_id, p_item, p_stocktake, 'count', v_me,
          jsonb_build_object('quantity', v.quantity),
          jsonb_build_object('quantity', v_qty, 'counted', p_quantity, 'flagged', v_flag));
  return jsonb_build_object('quantity', v_qty, 'flagged', v_flag);
end
$$;

/** The adult has looked at a flagged count and agrees with the quantity now held. */
create function public.inventory_clear_flag(p_item uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_items;
  v_me uuid;
begin
  select * into v from public.inventory_items where id = p_item;
  if v.id is null then
    perform public.require_adult();
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_me := public.inventory_guard(v.organisation_id);
  if not public.inventory_may_change(v.organisation_id, v.class_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.inventory_items set flagged = false where id = p_item;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (v.organisation_id, p_item, 'clear_flag', v_me, null,
          jsonb_build_object('quantity', v.quantity));
end
$$;

/** Remove an item: the organisation's admins only. */
create function public.inventory_remove(p_item uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_items;
  v_me uuid;
  v_before jsonb;
begin
  select * into v from public.inventory_items where id = p_item;
  if v.id is null then
    perform public.require_adult();
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_me := public.inventory_guard(v.organisation_id);
  if not public.is_org_staff(v.organisation_id, true) then
    raise exception 'only the organisation''s admins remove items' using errcode = '42501';
  end if;
  v_before := public.inventory_item_json(p_item);
  delete from public.inventory_items where id = p_item;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (v.organisation_id, p_item, 'remove', v_me, v_before, null);
end
$$;

/** Start a dated stock take, for the whole organisation (admins) or one class. */
create function public.inventory_stocktake_start(p_org uuid, p_class uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.inventory_guard(p_org);
  v_id uuid;
begin
  if not public.inventory_may_change(p_org, p_class) then
    raise exception 'only the organisation''s admins count the shared items' using errcode = '42501';
  end if;
  insert into public.inventory_stocktakes (organisation_id, class_id, started_by)
  values (p_org, p_class, v_me) returning id into v_id;
  insert into public.inventory_log (organisation_id, stocktake_id, action, who, after)
  values (p_org, v_id, 'stocktake_start', v_me, jsonb_build_object('class_id', p_class));
  return v_id;
end
$$;

/** Finish a stock take: dated, with how many items were counted in it. */
create function public.inventory_stocktake_finish(p_id uuid) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_stocktakes;
  v_me uuid;
  v_n integer;
begin
  select * into v from public.inventory_stocktakes where id = p_id;
  if v.id is null then
    perform public.require_adult();
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_me := public.inventory_guard(v.organisation_id);
  if not public.inventory_may_change(v.organisation_id, v.class_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if v.finished_at is not null then
    return v.counted;
  end if;
  select count(distinct item_id) into v_n from public.inventory_log
   where stocktake_id = p_id and action = 'count';
  update public.inventory_stocktakes set finished_at = now(), counted = v_n where id = p_id;
  insert into public.inventory_log (organisation_id, stocktake_id, action, who, after)
  values (v.organisation_id, p_id, 'stocktake_finish', v_me, jsonb_build_object('counted', v_n));
  return v_n;
end
$$;

/** The admin has seen a running-low alert. */
create function public.inventory_alert_seen(p_alert bigint) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organisation_id into v_org from public.inventory_alerts where id = p_alert;
  perform public.inventory_guard(v_org);
  if not public.is_org_staff(v_org, true) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.inventory_alerts set seen_at = now() where id = p_alert and seen_at is null;
end
$$;

/** The organisation's inventory log, newest first (admins only; IN-14). */
create function public.inventory_log_list(p_org uuid, p_limit integer default 100)
returns table (at timestamptz, action text, item_id uuid, who text, before jsonb, after jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.inventory_guard(p_org);
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admins see the inventory log' using errcode = '42501';
  end if;
  return query
    select l.at, l.action, l.item_id,
           coalesce((select a.display_name from public.adults a where a.user_id = l.who), ''),
           l.before, l.after
      from public.inventory_log l
     where l.organisation_id = p_org
     order by l.at desc, l.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;

revoke all on function public.inventory_guard(uuid), public.inventory_may_change(uuid, uuid),
  public.inventory_item_json(uuid), public.inventory_check_low(uuid),
  public.inventory_list(uuid), public.inventory_save(uuid, uuid, jsonb),
  public.inventory_count(uuid, integer, timestamptz, uuid), public.inventory_clear_flag(uuid),
  public.inventory_remove(uuid), public.inventory_stocktake_start(uuid, uuid),
  public.inventory_stocktake_finish(uuid), public.inventory_alert_seen(bigint),
  public.inventory_log_list(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.inventory_list(uuid), public.inventory_save(uuid, uuid, jsonb),
  public.inventory_count(uuid, integer, timestamptz, uuid), public.inventory_clear_flag(uuid),
  public.inventory_remove(uuid), public.inventory_stocktake_start(uuid, uuid),
  public.inventory_stocktake_finish(uuid), public.inventory_alert_seen(bigint),
  public.inventory_log_list(uuid, integer)
  to authenticated;
