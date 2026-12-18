-- Board care BC-7 (step BC-b2; docs/specs/board-care.md): the inventory's care check. Each item
-- can carry the state of its anti-static bag, its case and its battery holder (ok, missing or
-- damaged; empty when it has none), and a broken item says why it broke: short, power, static,
-- dropped, water, cable or unknown (unknown when no reason is given). The stock take records them
-- with inventory_care, dated with the stock take in the log. Why boards break is counted monthly
-- as care_broken (kind: the reason), counts only, so the kit can be made better; never an item on
-- its own.

alter table public.inventory_items
  add column care_bag text check (care_bag in ('ok', 'missing', 'damaged')),
  add column care_case text check (care_case in ('ok', 'missing', 'damaged')),
  add column care_battery text check (care_battery in ('ok', 'missing', 'damaged')),
  add column broken_reason text check (broken_reason in ('short', 'power', 'static', 'dropped',
    'water', 'cable', 'unknown')),
  add constraint inventory_items_broken_reason check (broken_reason is null or condition = 'broken');

alter table public.inventory_log drop constraint inventory_log_action_check;
alter table public.inventory_log add constraint inventory_log_action_check check (action in (
  'add', 'change', 'count', 'remove', 'clear_flag', 'stocktake_start', 'stocktake_finish', 'care'));

/** A broken item's reason (unknown when none is given); none unless it is broken. */
create function public.inventory_broken_reason(p_condition text, p_reason text) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_condition = 'broken' then coalesce(nullif(p_reason, ''), 'unknown') end
$$;

create or replace function public.inventory_item_json(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'class_id', i.class_id, 'kind', i.kind, 'part', i.part,
           'name', i.name, 'quantity', i.quantity, 'place', i.place, 'condition', i.condition,
           'source', i.source, 'reorder_level', i.reorder_level, 'flagged', i.flagged,
           'care_bag', i.care_bag, 'care_case', i.care_case, 'care_battery', i.care_battery,
           'broken_reason', i.broken_reason,
           'updated_at', i.updated_at,
           'kit_parts', coalesce((select jsonb_agg(jsonb_build_object('part', k.part,
                                     'expected', k.expected, 'missing', k.missing) order by k.part)
                                    from public.inventory_kit_parts k where k.kit_id = i.id),
                                 '[]'::jsonb))
    from public.inventory_items i where i.id = p_id
$$;

create or replace function public.inventory_save(p_org uuid, p_id uuid, p_item jsonb) returns uuid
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
      place, condition, source, reorder_level, care_bag, care_case, care_battery, broken_reason,
      updated_by)
    values (p_org, v_class, v_kind, nullif(p_item ->> 'part', ''),
      nullif(btrim(p_item ->> 'name'), ''), coalesce((p_item ->> 'quantity')::integer, 0),
      nullif(btrim(p_item ->> 'place'), ''), coalesce(p_item ->> 'condition', 'good'),
      nullif(p_item ->> 'source', ''), (p_item ->> 'reorder_level')::integer,
      nullif(p_item ->> 'care_bag', ''), nullif(p_item ->> 'care_case', ''),
      nullif(p_item ->> 'care_battery', ''),
      public.inventory_broken_reason(p_item ->> 'condition', p_item ->> 'broken_reason'), v_me)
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
      care_bag = nullif(p_item ->> 'care_bag', ''),
      care_case = nullif(p_item ->> 'care_case', ''),
      care_battery = nullif(p_item ->> 'care_battery', ''),
      broken_reason = public.inventory_broken_reason(p_item ->> 'condition',
                                                     p_item ->> 'broken_reason'),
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
 * The stock take's care check (BC-7): the item's condition, why it broke, and its bag, case and
 * battery holder ({condition, broken_reason, care_bag, care_case, care_battery}). Anyone who may
 * count the item may check it. Logged as a care check in the stock take, if one is given.
 */
create function public.inventory_care(p_item uuid, p_care jsonb, p_stocktake uuid default null)
  returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.inventory_items;
  v_me uuid;
  v_condition text := coalesce(p_care ->> 'condition', 'good');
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
  if v_condition not in ('good', 'worn', 'broken') then
    raise exception 'choose good, worn or broken' using errcode = '22023';
  end if;
  if p_stocktake is not null and not exists (
       select 1 from public.inventory_stocktakes s
        where s.id = p_stocktake and s.organisation_id = v.organisation_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.inventory_items set
    condition = v_condition,
    broken_reason = public.inventory_broken_reason(v_condition, p_care ->> 'broken_reason'),
    care_bag = nullif(p_care ->> 'care_bag', ''),
    care_case = nullif(p_care ->> 'care_case', ''),
    care_battery = nullif(p_care ->> 'care_battery', ''),
    updated_by = v_me, updated_at = now()
   where id = p_item;
  insert into public.inventory_log (organisation_id, item_id, stocktake_id, action, who, before,
    after)
  values (v.organisation_id, p_item, p_stocktake, 'care', v_me,
          jsonb_build_object('condition', v.condition, 'broken_reason', v.broken_reason,
            'care_bag', v.care_bag, 'care_case', v.care_case, 'care_battery', v.care_battery),
          jsonb_build_object('condition', v_condition,
            'broken_reason', public.inventory_broken_reason(v_condition, p_care ->> 'broken_reason'),
            'care_bag', nullif(p_care ->> 'care_bag', ''),
            'care_case', nullif(p_care ->> 'care_case', ''),
            'care_battery', nullif(p_care ->> 'care_battery', '')));
end
$$;

create or replace function public.build_inventory_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_n int;
  v_more int;
begin
  delete from public.stats_daily
   where day = v_month and measure in ('inventory_kits', 'inventory_organisations', 'care_broken');
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, user_type, organisation_id, value)
  select v_month, 'inventory_kits', i.source, o.province, o.quintile, o.area::text,
         replace(o.kind::text, '_', ''),
         case when o.kind::text in ('school', 'club', 'foundation') then o.id end,
         sum(i.quantity)
    from public.inventory_items i
    join public.organisations o on o.id = i.organisation_id
   where i.kind = 'kit' and i.condition <> 'broken' and i.quantity > 0
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, organisation_id, value)
  select v_month, 'inventory_organisations', o.kind::text, o.province, o.quintile, o.area::text,
         case when o.kind::text in ('school', 'club', 'foundation') then o.id end,
         count(*)
    from public.organisations o
   where exists (select 1 from public.inventory_items i where i.organisation_id = o.id)
   group by 1, 2, 3, 4, 5, 6, 7
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_more = row_count;
  v_n := v_n + v_more;
  -- Board care BC-7: broken boards and kits by why they broke.
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, user_type, organisation_id, value)
  select v_month, 'care_broken', coalesce(i.broken_reason, 'unknown'), o.province, o.quintile,
         o.area::text, replace(o.kind::text, '_', ''),
         case when o.kind::text in ('school', 'club', 'foundation') then o.id end,
         sum(i.quantity)
    from public.inventory_items i
    join public.organisations o on o.id = i.organisation_id
   where i.condition = 'broken' and i.quantity > 0 and (i.kind = 'kit' or i.part is not null)
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_more = row_count;
  return v_n + v_more;
end
$$;

revoke all on function public.inventory_care(uuid, jsonb, uuid),
  public.inventory_broken_reason(text, text) from public, anon, authenticated;
grant execute on function public.inventory_care(uuid, jsonb, uuid) to authenticated;
