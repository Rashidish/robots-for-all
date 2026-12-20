-- Inventory IN-b2 (docs/specs/inventory.md IN-5, IN-13, IN-14): tools.
--   * A new kind of item, 'tool' (craft knives, glue guns, screwdrivers, cutting mats), with an
--     adult-only flag set where the lesson safety notes say so.
--   * Sign out and sign back in: a tool goes to an adult (a staff member of the organisation, by
--     the name they chose to show) or to a class of the organisation, never to a learner. There is
--     no free text, so a learner's name cannot be typed in. An adult-only tool goes to an adult
--     only. Each sign-out has a due date (today by default); after it, the tool is overdue.
--   * Behind the sub-switch inventory.tools (on): while it is off, tools can't be added, signed
--     out or signed in, and the page hides them; stored tools and sign-outs stay untouched.
--   * Every sign-out and sign-in is in the organisation's inventory log (IN-14).

insert into public.module_subs (id, module, feature) values
  ('inventory.tools', 'inventory', 'inventory_tools');

alter table public.inventory_items drop constraint inventory_items_kind_check;
alter table public.inventory_items
  add constraint inventory_items_kind_check check (kind in ('kit', 'part', 'consumable', 'tool')),
  add column adult_only boolean not null default false,
  add constraint inventory_items_adult_only check (not adult_only or kind = 'tool');

alter table public.inventory_log drop constraint inventory_log_action_check;
alter table public.inventory_log add constraint inventory_log_action_check check (action in (
  'add', 'change', 'count', 'remove', 'clear_flag', 'stocktake_start', 'stocktake_finish', 'care',
  'board_status', 'tool_out', 'tool_in'));

/** Who has a tool (IN-5): an adult of the organisation or a class, never a learner. */
create table public.inventory_signouts (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  out_user uuid references auth.users (id) on delete set null,
  out_class uuid references public.classes (id) on delete set null,
  -- The name shown when it went out (the adult's chosen name or the class name), kept so the
  -- record still reads after the person leaves or the class is deleted.
  out_label text not null check (char_length(btrim(out_label)) between 1 and 60),
  quantity integer not null default 1 check (quantity between 1 and 1000),
  out_by uuid references auth.users (id) on delete set null,
  out_at timestamptz not null default now(),
  due_on date not null default current_date,
  back_at timestamptz,
  back_by uuid references auth.users (id) on delete set null
);
create index inventory_signouts_open on public.inventory_signouts (organisation_id)
  where back_at is null;
alter table public.inventory_signouts enable row level security;
revoke all on public.inventory_signouts from public, anon, authenticated;

/** The tools sub-switch is on for this organisation (IN-13). */
create function public.inventory_tools_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('inventory.tools', p_org) then
    raise exception 'tools sign-out is switched off' using errcode = '42501';
  end if;
end
$$;

/** The item as the log and the page see it; tools carry their open sign-outs. */
create or replace function public.inventory_item_json(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', i.id, 'class_id', i.class_id, 'kind', i.kind, 'part', i.part,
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

/** As in 0273, plus tools (behind their sub-switch) and the adult-only flag. */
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

  if p_id is null then
    insert into public.inventory_items (organisation_id, class_id, kind, part, name, quantity,
      place, condition, source, reorder_level, care_bag, care_case, care_battery, broken_reason,
      adult_only, updated_by)
    values (p_org, v_class, v_kind, nullif(p_item ->> 'part', ''),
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

/**
 * As in 0243, plus 'tools' (the sub-switch is on) and 'overdue' (open sign-outs past their due
 * date, IN-5). While tools are off the list leaves them out.
 */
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

/**
 * Sign a tool out (IN-5) to an adult of the organisation (p_user) or to one of its classes
 * (p_class), exactly one. Any staff member who sees the tool may sign it out; an adult-only tool
 * goes to an adult only. p_due defaults to today. Returns the sign-out's id.
 */
create function public.inventory_sign_out(p_item uuid, p_user uuid, p_class uuid,
  p_quantity integer default 1, p_due date default null) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item public.inventory_items;
  v_me uuid;
  v_label text;
  v_out integer;
  v_id uuid;
begin
  select * into v_item from public.inventory_items where id = p_item;
  if v_item.id is null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_me := public.inventory_guard(v_item.organisation_id);
  if not (public.is_org_staff(v_item.organisation_id, true) or v_item.class_id is null
          or public.is_class_staff(v_item.class_id)) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  perform public.inventory_tools_check(v_item.organisation_id);
  if v_item.kind <> 'tool' then
    raise exception 'only tools are signed out' using errcode = '22023';
  end if;
  if (p_user is null) = (p_class is null) then
    raise exception 'sign it out to an adult or a class' using errcode = '22023';
  end if;
  if p_class is not null and v_item.adult_only then
    raise exception 'an adult-only tool goes to an adult' using errcode = '22023';
  end if;
  if p_user is not null then
    select coalesce(a.display_name, '—') into v_label
      from public.organisation_staff s
      left join public.adults a on a.user_id = s.user_id
     where s.organisation_id = v_item.organisation_id and s.user_id = p_user;
    if v_label is null then
      raise exception 'that adult is not staff of this organisation' using errcode = '22023';
    end if;
  else
    select c.name into v_label from public.classes c
     where c.id = p_class and c.organisation_id = v_item.organisation_id;
    if v_label is null then
      raise exception 'that class is not in this organisation' using errcode = '22023';
    end if;
  end if;
  if p_due is not null and p_due < current_date then
    raise exception 'the due date has passed' using errcode = '22023';
  end if;
  select coalesce(sum(quantity), 0) into v_out
    from public.inventory_signouts where item_id = p_item and back_at is null;
  if coalesce(p_quantity, 1) < 1 or v_out + coalesce(p_quantity, 1) > v_item.quantity then
    raise exception 'not that many left in the cupboard' using errcode = '22023';
  end if;

  insert into public.inventory_signouts (item_id, organisation_id, out_user, out_class, out_label,
    quantity, out_by, due_on)
  values (p_item, v_item.organisation_id, p_user, p_class, left(v_label, 60),
    coalesce(p_quantity, 1), v_me, coalesce(p_due, current_date))
  returning id into v_id;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (v_item.organisation_id, p_item, 'tool_out', v_me, null,
          jsonb_build_object('signout', v_id, 'out_to', left(v_label, 60),
                             'quantity', coalesce(p_quantity, 1),
                             'due_on', coalesce(p_due, current_date)));
  return v_id;
end
$$;

/** Sign a tool back in (IN-5): any staff member who sees the tool. */
create function public.inventory_sign_in(p_signout uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_s public.inventory_signouts;
  v_item public.inventory_items;
  v_me uuid;
begin
  select * into v_s from public.inventory_signouts where id = p_signout;
  if v_s.id is null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  select * into v_item from public.inventory_items where id = v_s.item_id;
  v_me := public.inventory_guard(v_item.organisation_id);
  if not (public.is_org_staff(v_item.organisation_id, true) or v_item.class_id is null
          or public.is_class_staff(v_item.class_id)) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  perform public.inventory_tools_check(v_item.organisation_id);
  if v_s.back_at is not null then
    return;
  end if;
  update public.inventory_signouts set back_at = now(), back_by = v_me where id = p_signout;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (v_item.organisation_id, v_item.id, 'tool_in', v_me,
          jsonb_build_object('signout', v_s.id, 'out_to', v_s.out_label,
                             'quantity', v_s.quantity, 'due_on', v_s.due_on),
          null);
end
$$;

revoke all on function public.inventory_tools_check(uuid) from public;
revoke all on function public.inventory_sign_out(uuid, uuid, uuid, integer, date) from public;
revoke all on function public.inventory_sign_in(uuid) from public;
grant execute on function public.inventory_sign_out(uuid, uuid, uuid, integer, date)
  to authenticated;
grant execute on function public.inventory_sign_in(uuid) to authenticated;
