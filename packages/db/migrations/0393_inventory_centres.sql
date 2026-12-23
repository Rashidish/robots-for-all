-- Inventory IN-a3c1 (spec docs/specs/inventory.md IN-1, IN-4a): centres on items.
--   * A foundation's inventory item may name one of its centres (FO-2, migration 0161). An item of
--     a class is at that class's centre, worked out each time it is read, so it follows the class
--     if the class moves; a shared item (no class) keeps the centre the admin chose, or none.
--   * Only foundations have centres: saving a centre on another organisation's item, or a centre
--     of another foundation, is refused.
--   * The list carries the foundation's centres, so its admins see each centre's inventory and
--     totals on the page (worked out on the phone from the items they already see).
--   * Who sees and changes what is unchanged (IN-1): admins every item, teachers and facilitators
--     the shared items and their own classes' items. Alerts to a centre's own admin wait for the
--     planning chat (IN-a3c2): there is no centre admin role yet.
-- Nothing here names a learner.

alter table public.inventory_items
  add column centre_id uuid references public.foundation_centres (id) on delete set null;
create index inventory_items_centre on public.inventory_items (centre_id)
  where centre_id is not null;

/** A centre on an item belongs to the item's own foundation. */
create function public.inventory_guard_centre() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.centre_id is not null and not exists (
       select 1 from public.foundation_centres c
        where c.id = new.centre_id and c.organisation_id = new.organisation_id) then
    raise exception 'that centre is not in this foundation' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger inventory_items_centre_guard
  before insert or update of centre_id, organisation_id on public.inventory_items
  for each row execute function public.inventory_guard_centre();

/** The centre an item is at: its class's centre, else the one chosen for a shared item. */
create function public.inventory_item_centre(p_class uuid, p_centre uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select case when p_class is null then p_centre
              else (select c.centre_id from public.classes c where c.id = p_class) end
$$;

/** As in 0340, plus the centre the item is at. */
create or replace function public.inventory_item_json(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'class_id', i.class_id,
           'centre_id', public.inventory_item_centre(i.class_id, i.centre_id),
           'kind', i.kind, 'part', i.part,
           'name', i.name, 'quantity', i.quantity, 'place', i.place, 'condition', i.condition,
           'source', i.source, 'reorder_level', i.reorder_level, 'flagged', i.flagged,
           'care_bag', i.care_bag, 'care_case', i.care_case, 'care_battery', i.care_battery,
           'broken_reason', i.broken_reason, 'adult_only', i.adult_only,
           'updated_at', i.updated_at,
           'kit_parts', coalesce((select jsonb_agg(jsonb_build_object('part', k.part,
                                     'expected', k.expected, 'missing', k.missing) order by k.part)
                                    from public.inventory_kit_parts k where k.kit_id = i.id),
                                 '[]'::jsonb),
           'signouts', coalesce((select jsonb_agg(jsonb_build_object('id', s.id,
                                     'out_to', s.out_label, 'class', s.out_class is not null,
                                     'quantity', s.quantity, 'out_at', s.out_at,
                                     'due_on', s.due_on, 'overdue', current_date > s.due_on)
                                     order by s.due_on, s.out_at)
                                   from public.inventory_signouts s
                                  where s.item_id = i.id and s.back_at is null),
                                '[]'::jsonb))
    from public.inventory_items i where i.id = p_id
$$;

/**
 * As in 0340, plus the centre (p_item.centre_id): kept only on a shared item of a foundation;
 * an item of a class is at the class's centre, so its own centre is cleared. An item saved
 * without centre_id keeps the centre it had.
 */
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
  v_adult boolean := coalesce((p_item ->> 'adult_only')::boolean, false);
  v_centre uuid;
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
  if v_kind is null or v_kind not in ('kit', 'part', 'consumable', 'tool') then
    raise exception 'choose kit, part, consumable or tool' using errcode = '22023';
  end if;
  if v_kind = 'tool' or v_old.kind = 'tool' then
    perform public.inventory_tools_check(p_org);
  end if;
  if v_old.kind = 'tool' and v_kind <> 'tool' and exists (
       select 1 from public.inventory_signouts where item_id = p_id and back_at is null) then
    raise exception 'sign the tool back in first' using errcode = '22023';
  end if;
  if v_kind <> 'tool' then
    v_adult := false;
  end if;
  if jsonb_typeof(p_item -> 'kit_parts') = 'array' and v_kind <> 'kit'
     and jsonb_array_length(p_item -> 'kit_parts') > 0 then
    raise exception 'only a kit has parts' using errcode = '22023';
  end if;
  -- The centre (IN-4a): a shared item's own; a class's item is at the class's centre.
  v_centre := case when p_item ? 'centre_id' then nullif(p_item ->> 'centre_id', '')::uuid
                   else v_old.centre_id end;
  if v_class is not null then
    v_centre := null;
  elsif v_centre is not null and not public.is_foundation_org(p_org) then
    raise exception 'centres belong to foundations' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.inventory_items (organisation_id, class_id, centre_id, kind, part, name,
      quantity, place, condition, source, reorder_level, care_bag, care_case, care_battery,
      broken_reason, adult_only, updated_by)
    values (p_org, v_class, v_centre, v_kind, nullif(p_item ->> 'part', ''),
      nullif(btrim(p_item ->> 'name'), ''), coalesce((p_item ->> 'quantity')::integer, 0),
      nullif(btrim(p_item ->> 'place'), ''), coalesce(p_item ->> 'condition', 'good'),
      nullif(p_item ->> 'source', ''), (p_item ->> 'reorder_level')::integer,
      nullif(p_item ->> 'care_bag', ''), nullif(p_item ->> 'care_case', ''),
      nullif(p_item ->> 'care_battery', ''),
      public.inventory_broken_reason(p_item ->> 'condition', p_item ->> 'broken_reason'),
      v_adult, v_me)
    returning id into v_id;
  else
    update public.inventory_items set
      class_id = v_class, centre_id = v_centre, kind = v_kind,
      part = nullif(p_item ->> 'part', ''),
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
      adult_only = v_adult,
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

/** As in 0340, plus 'centres': the foundation's centres (id and name), empty for others. */
create or replace function public.inventory_list(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_admin boolean;
  v_tools boolean;
begin
  perform public.inventory_guard(p_org);
  v_admin := public.is_org_staff(p_org, true);
  v_tools := public.module_sub_on('inventory.tools', p_org);
  return jsonb_build_object(
    'admin', v_admin,
    'tools', v_tools,
    'centres', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
        from public.foundation_centres c
       where c.organisation_id = p_org), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(public.inventory_item_json(i.id)
               || jsonb_build_object('may_change', public.inventory_may_change(p_org, i.class_id))
               order by i.kind, coalesce(i.name, i.part))
        from public.inventory_items i
       where i.organisation_id = p_org and (v_tools or i.kind <> 'tool')
         and (v_admin or i.class_id is null or public.is_class_staff(i.class_id))), '[]'::jsonb),
    'overdue', case when v_tools then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'item_id', s.item_id,
               'out_to', s.out_label, 'quantity', s.quantity, 'due_on', s.due_on)
               order by s.due_on)
        from public.inventory_signouts s
        join public.inventory_items i on i.id = s.item_id
       where s.organisation_id = p_org and s.back_at is null and current_date > s.due_on
         and (v_admin or i.class_id is null or public.is_class_staff(i.class_id))), '[]'::jsonb)
      else '[]'::jsonb end,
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

revoke all on function public.inventory_guard_centre() from public, anon, authenticated;
revoke all on function public.inventory_item_centre(uuid, uuid) from public, anon, authenticated;
