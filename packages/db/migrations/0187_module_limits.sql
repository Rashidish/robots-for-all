-- Modules MOD-f2 (docs/specs/modules.md §5.7, MOD-21, MOD-23, MOD-24, MOD-30, MOD-31): sub-switches
-- and limits in the database.
--   * The register (packages/modules/src/limits.ts) is mirrored in module_subs and module_limits;
--     a test keeps them the same.
--   * Values are set per level: the platform, a kind of organisation, one organisation, and inside
--     it a centre, class or teacher. A level narrows the one above, never widens it; safety limits
--     only tighten; every value stays inside the bounds in code (MOD-23, MOD-24).
--   * module_sub_on and module_limit_value are the server's checks. A sub-switch is off whenever
--     its module is off (MOD-21).
--   * Today's caps move in unchanged (MOD-31): their platform value is still read from where it is
--     kept now (the helper's settings, the channels, the notify and report settings) and is set on
--     their own screens, so nothing behaves differently. The services read them through these
--     checks from MOD-f3.
--   * Owners set the platform, kind and organisation levels; an organisation's admin sets values
--     for its own centres, classes and teachers. A reason for every change, in the audit log
--     (MOD-30). Nothing here holds learners' data.

create table public.module_subs (
  id text primary key check (id ~ '^[a-z][a-z_]+\.[a-z][a-z_]+$'),
  module text not null references public.modules (id),
  feature text
);
create table public.module_limits (
  id text primary key check (id ~ '^[a-z][a-z_]+\.[a-z][a-z_]+$'),
  module text not null references public.modules (id),
  sub text references public.module_subs (id),
  kind text not null check (kind in ('rate', 'quota', 'size', 'at_once', 'quality')),
  unit text not null,
  per text not null check (per in ('person', 'child', 'class', 'organisation', 'platform')),
  win text check (win in ('minute', 'hour', 'day', 'week', 'month')),
  direction text not null check (direction in ('max', 'min')),
  dflt bigint not null,
  floor bigint not null,
  ceiling bigint not null,
  safety boolean not null default false,
  levels text[] not null,
  source text not null,
  check (floor <= dflt and dflt <= ceiling)
);
alter table public.module_subs enable row level security;
alter table public.module_limits enable row level security;
revoke all on public.module_subs, public.module_limits from public, anon, authenticated;
grant select on public.module_subs, public.module_limits to anon, authenticated;
create policy everyone on public.module_subs for select to anon, authenticated using (true);
create policy everyone on public.module_limits for select to anon, authenticated using (true);

insert into public.module_subs (id, module, feature) values
  ('lessons.print_course', 'lessons', 'print_course'),
  ('lessons.counting', 'lessons', 'counting'),
  ('editor.robot_world', 'editor', 'robot_world'),
  ('editor.send_to_microbit', 'editor', 'send_to_microbit'),
  ('price_list.project_kits', 'price_list', 'project_kits');
insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
  ceiling, safety, levels, source) values
  ('ai_helper.questions_per_person_day', 'ai_helper', null, 'quota', 'count', 'person', 'day', 'max', 20, 0, 200, false, array['platform', 'kind', 'organisation', 'unit'], 'helper_settings.adult_daily'),
  ('ai_helper.questions_per_learner_class_day', 'ai_helper', null, 'quota', 'count', 'class', 'day', 'max', 5, 0, 50, false, array['platform', 'kind', 'organisation', 'unit'], 'helper_settings.class_daily_per_learner'),
  ('ai_helper.questions_platform_month', 'ai_helper', null, 'quota', 'count', 'platform', 'month', 'max', 20000, 0, 2147483647, false, array['platform'], 'helper_settings.month_questions'),
  ('ai_helper.rand_platform_month', 'ai_helper', null, 'quota', 'cents', 'platform', 'month', 'max', 50000, 0, 2147483647, false, array['platform'], 'helper_settings.month_budget_cents'),
  ('ai_helper_children.questions_per_child_day', 'ai_helper_children', null, 'quota', 'count', 'child', 'day', 'max', 5, 0, 50, true, array['platform', 'kind', 'organisation', 'unit'], 'helper_settings.child_daily'),
  ('parent_whatsapp.messages_platform_month', 'parent_whatsapp', null, 'quota', 'count', 'platform', 'month', 'max', 0, 0, 10000000, false, array['platform'], 'channel_settings.month_messages (whatsapp)'),
  ('parent_whatsapp.rand_platform_month', 'parent_whatsapp', null, 'quota', 'cents', 'platform', 'month', 'max', 0, 0, 100000000, false, array['platform'], 'channel_settings.month_budget_cents (whatsapp)'),
  ('parent_sms.messages_platform_month', 'parent_sms', null, 'quota', 'count', 'platform', 'month', 'max', 0, 0, 10000000, false, array['platform'], 'channel_settings.month_messages (sms)'),
  ('parent_sms.rand_platform_month', 'parent_sms', null, 'quota', 'cents', 'platform', 'month', 'max', 0, 0, 100000000, false, array['platform'], 'channel_settings.month_budget_cents (sms)'),
  ('parent_email.messages_platform_month', 'parent_email', null, 'quota', 'count', 'platform', 'month', 'max', 0, 0, 10000000, false, array['platform'], 'channel_settings.month_messages (email)'),
  ('parent_email.rand_platform_month', 'parent_email', null, 'quota', 'cents', 'platform', 'month', 'max', 0, 0, 100000000, false, array['platform'], 'channel_settings.month_budget_cents (email)'),
  ('parent_engagement.messages_per_parent_week', 'parent_engagement', null, 'quota', 'count', 'person', 'week', 'max', 1, 1, 2, false, array['platform'], 'notify_settings.per_parent_week'),
  ('build_together.people_per_room', 'build_together', null, 'size', 'people', 'class', null, 'max', 5, 2, 5, false, array['platform', 'kind', 'organisation', 'unit'], 'apps/rooms MAX_PEOPLE'),
  ('build_together.learners_per_room', 'build_together', null, 'size', 'people', 'class', null, 'max', 4, 1, 4, false, array['platform', 'kind', 'organisation', 'unit'], 'apps/rooms MAX_LEARNERS'),
  ('build_together.room_minutes', 'build_together', null, 'size', 'minutes', 'class', null, 'max', 120, 120, 120, false, array['platform', 'kind', 'organisation', 'unit'], 'apps/rooms ROOM_MS'),
  ('submissions.file_bytes', 'submissions', null, 'size', 'bytes', 'person', null, 'max', 204800, 204800, 204800, false, array['platform', 'kind', 'organisation', 'unit'], 'apps/files MAX_BYTES'),
  ('electronics_lab.volts', 'electronics_lab', null, 'size', 'volts', 'platform', null, 'max', 6, 6, 6, true, array['platform'], 'packages/circuit MAX_VOLTS'),
  ('impact_reports.min_group', 'impact_reports', null, 'size', 'people', 'platform', null, 'min', 10, 10, 2147483647, true, array['platform'], 'report_settings.min_group');

-- --- Values per level -------------------------------------------------------------------------

create table public.module_sub_values (
  sub text not null references public.module_subs (id) on delete cascade,
  level text not null check (level in ('platform', 'kind', 'organisation', 'unit')),
  org_kind text check (org_kind in ('school', 'club', 'family', 'foundation', 'organiser', 'none')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  unit_kind text check (unit_kind in ('centre', 'class', 'teacher')),
  unit_id uuid,
  is_on boolean not null,
  reason text not null check (char_length(reason) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check ((level = 'platform') = (org_kind is null and organisation_id is null)),
  check ((level = 'kind') = (org_kind is not null)),
  check ((level in ('organisation', 'unit')) = (organisation_id is not null)),
  check ((level = 'unit') = (unit_kind is not null and unit_id is not null))
);
create unique index module_sub_values_one on public.module_sub_values (sub, level,
  coalesce(org_kind, ''), coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(unit_kind, ''), coalesce(unit_id, '00000000-0000-0000-0000-000000000000'));

create table public.module_limit_values (
  limit_id text not null references public.module_limits (id) on delete cascade,
  level text not null check (level in ('platform', 'kind', 'organisation', 'unit')),
  org_kind text check (org_kind in ('school', 'club', 'family', 'foundation', 'organiser', 'none')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  unit_kind text check (unit_kind in ('centre', 'class', 'teacher')),
  unit_id uuid,
  value bigint not null,
  reason text not null check (char_length(reason) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check ((level = 'platform') = (org_kind is null and organisation_id is null)),
  check ((level = 'kind') = (org_kind is not null)),
  check ((level in ('organisation', 'unit')) = (organisation_id is not null)),
  check ((level = 'unit') = (unit_kind is not null and unit_id is not null))
);
create unique index module_limit_values_one on public.module_limit_values (limit_id, level,
  coalesce(org_kind, ''), coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(unit_kind, ''), coalesce(unit_id, '00000000-0000-0000-0000-000000000000'));

alter table public.module_sub_values enable row level security;
alter table public.module_limit_values enable row level security;
revoke all on public.module_sub_values, public.module_limit_values from public, anon, authenticated;

-- --- The checks --------------------------------------------------------------------------------

/** Today's platform value of a moved-in cap, from where it is kept now (MOD-31); else null. */
create function public.module_limit_source(p_limit text) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select case p_limit
    when 'ai_helper.questions_per_person_day' then (select adult_daily from public.helper_settings)
    when 'ai_helper.questions_per_learner_class_day'
      then (select class_daily_per_learner from public.helper_settings)
    when 'ai_helper.questions_platform_month' then (select month_questions from public.helper_settings)
    when 'ai_helper.rand_platform_month' then (select month_budget_cents from public.helper_settings)
    when 'ai_helper_children.questions_per_child_day'
      then (select child_daily from public.helper_settings)
    when 'parent_whatsapp.messages_platform_month'
      then (select month_messages from public.channel_settings where channel = 'whatsapp')
    when 'parent_whatsapp.rand_platform_month'
      then (select month_budget_cents from public.channel_settings where channel = 'whatsapp')
    when 'parent_sms.messages_platform_month'
      then (select month_messages from public.channel_settings where channel = 'sms')
    when 'parent_sms.rand_platform_month'
      then (select month_budget_cents from public.channel_settings where channel = 'sms')
    when 'parent_email.messages_platform_month'
      then (select month_messages from public.channel_settings where channel = 'email')
    when 'parent_email.rand_platform_month'
      then (select month_budget_cents from public.channel_settings where channel = 'email')
    when 'parent_engagement.messages_per_parent_week'
      then (select per_parent_week from public.notify_settings)
    when 'impact_reports.min_group' then (select min_group from public.report_settings)
  end::bigint
$$;

/** The limit's platform value is kept on its own screen (MOD-31): the limits that have one. */
create function public.module_limit_has_source(p_limit text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_limit = any (array['ai_helper.questions_per_person_day',
    'ai_helper.questions_per_learner_class_day', 'ai_helper.questions_platform_month',
    'ai_helper.rand_platform_month', 'ai_helper_children.questions_per_child_day',
    'parent_whatsapp.messages_platform_month', 'parent_whatsapp.rand_platform_month',
    'parent_sms.messages_platform_month', 'parent_sms.rand_platform_month',
    'parent_email.messages_platform_month', 'parent_email.rand_platform_month',
    'parent_engagement.messages_per_parent_week', 'impact_reports.min_group'])
$$;

/** Is `a` as tight as `b` or tighter, for this direction? */
create function public.module_limit_tighter(p_direction text, a bigint, b bigint) returns boolean
language sql immutable
set search_path = ''
as $$ select case when p_direction = 'max' then a <= b else a >= b end $$;

/**
 * The value a limit has at one level and everything above it (MOD-24): the platform's value
 * (its own screen for a moved-in cap, else the platform row, else the default), no looser than a
 * safety limit's default; then the tightest of the kind's, the organisation's and the unit's.
 * p_upto says how far down to go: 'platform', 'kind', 'organisation' or 'unit'.
 */
create function public.module_limit_at(p_limit text, p_org uuid, p_unit_kind text, p_unit uuid,
  p_upto text) returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v bigint;
  x bigint;
  v_kind text;
  v_depth int := array_position(array['platform', 'kind', 'organisation', 'unit'], p_upto);
begin
  select * into l from public.module_limits where id = p_limit;
  if l.id is null then raise exception 'no such limit' using errcode = '22023'; end if;
  v := coalesce(public.module_limit_source(p_limit),
                (select value from public.module_limit_values
                  where limit_id = p_limit and level = 'platform'), l.dflt);
  if l.safety and not public.module_limit_tighter(l.direction, v, l.dflt) then v := l.dflt; end if;
  if p_org is not null and v_depth >= 2 then
    select o.kind::text into v_kind from public.organisations o where o.id = p_org;
    for x in
      select lv.value from public.module_limit_values lv
       where lv.limit_id = p_limit
         and ((lv.level = 'kind' and lv.org_kind = v_kind)
           or (v_depth >= 3 and lv.level = 'organisation' and lv.organisation_id = p_org)
           or (v_depth >= 4 and lv.level = 'unit' and lv.organisation_id = p_org
               and lv.unit_kind = p_unit_kind and lv.unit_id = p_unit))
    loop
      if public.module_limit_tighter(l.direction, x, v) then v := x; end if;
    end loop;
  end if;
  return least(l.ceiling, greatest(l.floor, v));
end
$$;

/** The value a limit has here (MOD-24, MOD-25): what services enforce. */
create function public.module_limit_value(p_limit text, p_org uuid default null,
  p_unit_kind text default null, p_unit uuid default null) returns bigint
language sql stable security definer
set search_path = ''
as $$ select public.module_limit_at(p_limit, p_org, p_unit_kind, p_unit, 'unit') $$;

/**
 * Is a sub-switch on here (MOD-21)? Off whenever its module is off; then the platform's value
 * (on unless set off), the organisation's own value else its kind's (on unless set off), and off
 * when switched off for the unit.
 */
create function public.module_sub_on(p_sub text, p_org uuid default null,
  p_unit_kind text default null, p_unit uuid default null) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_module text;
  v_kind text;
  v_own boolean;
begin
  select module into v_module from public.module_subs where id = p_sub;
  if v_module is null then return false; end if;
  if p_unit_kind = 'class' then
    if not public.module_on_at(v_module, p_org, p_unit) then return false; end if;
  elsif not public.module_on(v_module, p_org) then
    return false;
  end if;
  if exists (select 1 from public.module_sub_values
              where sub = p_sub and level = 'platform' and not is_on) then
    return false;
  end if;
  if p_org is null then return true; end if;
  select o.kind::text into v_kind from public.organisations o where o.id = p_org;
  select is_on into v_own from public.module_sub_values
   where sub = p_sub and level = 'organisation' and organisation_id = p_org;
  if v_own is null then
    select is_on into v_own from public.module_sub_values
     where sub = p_sub and level = 'kind' and org_kind = v_kind;
  end if;
  if v_own is false then return false; end if;
  if p_unit_kind is not null and exists (
      select 1 from public.module_sub_values
       where sub = p_sub and level = 'unit' and organisation_id = p_org
         and unit_kind = p_unit_kind and unit_id = p_unit and not is_on) then
    return false;
  end if;
  return true;
end
$$;

-- --- Setting values ----------------------------------------------------------------------------

/** Who may set this level: owners above the organisation, its admin inside it. */
create function public.module_level_check(p_level text, p_kind text, p_org uuid, p_unit_kind text,
  p_unit uuid, p_reason text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_level not in ('platform', 'kind', 'organisation', 'unit') then
    raise exception 'no such level' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if p_level = 'unit' then
    if p_org is null or not public.is_org_staff(p_org, true) then
      raise exception 'only the organisation''s admin sets this' using errcode = '42501';
    end if;
    if not exists (select 1 from public.org_module_units(p_org) u
                    where u.unit_kind = p_unit_kind and u.id = p_unit) then
      raise exception 'not part of this organisation' using errcode = '22023';
    end if;
  else
    if not public.has_role('owner') then
      raise exception 'only an owner sets this' using errcode = '42501';
    end if;
    if p_level = 'kind' and (p_kind is null or p_kind not in
        ('school', 'club', 'family', 'foundation', 'organiser', 'none')) then
      raise exception 'choose a kind of organisation' using errcode = '22023';
    end if;
    if p_level = 'organisation'
       and not exists (select 1 from public.organisations where id = p_org) then
      raise exception 'no such organisation' using errcode = '22023';
    end if;
  end if;
end
$$;

/** Set a sub-switch on or off at one level, or clear it (p_on null) (MOD-21, MOD-30). */
create function public.set_module_sub(p_sub text, p_level text, p_kind text, p_org uuid,
  p_unit_kind text, p_unit uuid, p_on boolean, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before boolean;
  k text := case when p_level = 'kind' then p_kind end;
  o uuid := case when p_level in ('organisation', 'unit') then p_org end;
  uk text := case when p_level = 'unit' then p_unit_kind end;
  u uuid := case when p_level = 'unit' then p_unit end;
begin
  if not exists (select 1 from public.module_subs where id = p_sub) then
    raise exception 'no such sub-switch' using errcode = '22023';
  end if;
  perform public.module_level_check(p_level, p_kind, p_org, p_unit_kind, p_unit, p_reason);
  if p_level = 'unit' and p_on then
    raise exception 'inside an organisation a sub-switch is only switched off' using errcode = '22023';
  end if;
  select is_on into v_before from public.module_sub_values
   where sub = p_sub and level = p_level and org_kind is not distinct from k
     and organisation_id is not distinct from o and unit_kind is not distinct from uk
     and unit_id is not distinct from u;
  delete from public.module_sub_values
   where sub = p_sub and level = p_level and org_kind is not distinct from k
     and organisation_id is not distinct from o and unit_kind is not distinct from uk
     and unit_id is not distinct from u;
  if p_on is not null then
    insert into public.module_sub_values (sub, level, org_kind, organisation_id, unit_kind, unit_id,
      is_on, reason, set_by)
    values (p_sub, p_level, k, o, uk, u, p_on, btrim(p_reason), auth.uid());
  end if;
  perform public.write_audit('modules.sub', 'sub:' || p_sub || ':' || p_level
      || coalesce(':' || k, '') || coalesce(':' || o, '') || coalesce(':' || uk || ':' || u, ''),
    jsonb_build_object('on', v_before), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;

/**
 * Set a limit's value at one level, or clear it (p_value null) (MOD-23, MOD-24, MOD-30): a whole
 * number inside the bounds, no looser than a safety limit's default, and no looser than the value
 * of the levels above. A moved-in cap's platform value is set on its own screen (MOD-31).
 */
create function public.set_module_limit(p_limit text, p_level text, p_kind text, p_org uuid,
  p_unit_kind text, p_unit uuid, p_value bigint, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v_before bigint;
  v_above bigint;
  k text := case when p_level = 'kind' then p_kind end;
  o uuid := case when p_level in ('organisation', 'unit') then p_org end;
  uk text := case when p_level = 'unit' then p_unit_kind end;
  u uuid := case when p_level = 'unit' then p_unit end;
begin
  select * into l from public.module_limits where id = p_limit;
  if l.id is null then raise exception 'no such limit' using errcode = '22023'; end if;
  perform public.module_level_check(p_level, p_kind, p_org, p_unit_kind, p_unit, p_reason);
  if not (p_level = any (l.levels)) then
    raise exception '% is not set at % level', p_limit, p_level using errcode = '22023';
  end if;
  if p_level = 'platform' and public.module_limit_has_source(p_limit) then
    raise exception 'set this on its own screen (%)', l.source using errcode = '22023';
  end if;
  if p_value is not null then
    if p_value < l.floor or p_value > l.ceiling then
      raise exception 'between % and %', l.floor, l.ceiling using errcode = '22023';
    end if;
    if l.safety and not public.module_limit_tighter(l.direction, p_value, l.dflt) then
      raise exception 'a safety limit can only be tightened' using errcode = '22023';
    end if;
    if p_level <> 'platform' then
      -- The value of every level above this one (at kind level: the platform's).
      v_above := public.module_limit_at(p_limit, o, null, null,
        case p_level when 'kind' then 'platform' when 'organisation' then 'kind'
                     else 'organisation' end);
      if not public.module_limit_tighter(l.direction, p_value, v_above) then
        raise exception 'no looser than the level above (%)', v_above using errcode = '22023';
      end if;
    end if;
  end if;
  select value into v_before from public.module_limit_values
   where limit_id = p_limit and level = p_level and org_kind is not distinct from k
     and organisation_id is not distinct from o and unit_kind is not distinct from uk
     and unit_id is not distinct from u;
  delete from public.module_limit_values
   where limit_id = p_limit and level = p_level and org_kind is not distinct from k
     and organisation_id is not distinct from o and unit_kind is not distinct from uk
     and unit_id is not distinct from u;
  if p_value is not null then
    insert into public.module_limit_values (limit_id, level, org_kind, organisation_id, unit_kind,
      unit_id, value, reason, set_by)
    values (p_limit, p_level, k, o, uk, u, p_value, btrim(p_reason), auth.uid());
  end if;
  perform public.write_audit('modules.limit', 'limit:' || p_limit || ':' || p_level
      || coalesce(':' || k, '') || coalesce(':' || o, '') || coalesce(':' || uk || ':' || u, ''),
    jsonb_build_object('value', v_before), jsonb_build_object('value', p_value), btrim(p_reason));
end
$$;

/** Every value set for a limit or sub-switch, for the back office (owners). */
create function public.module_settings_values()
returns table (what text, id text, level text, org_kind text, organisation_id uuid,
  unit_kind text, unit_id uuid, is_on boolean, value bigint, reason text, set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees these' using errcode = '42501';
  end if;
  return query
    select 'sub', s.sub, s.level, s.org_kind, s.organisation_id, s.unit_kind, s.unit_id, s.is_on,
           null::bigint, s.reason, s.set_at from public.module_sub_values s
    union all
    select 'limit', v.limit_id, v.level, v.org_kind, v.organisation_id, v.unit_kind, v.unit_id,
           null::boolean, v.value, v.reason, v.set_at from public.module_limit_values v
    order by 2, 3, 11;
end
$$;

revoke all on function public.module_limit_source(text), public.module_limit_at(text, uuid, text,
  uuid, text), public.module_level_check(text, text, uuid, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.module_limit_value(text, uuid, text, uuid),
  public.module_sub_on(text, uuid, text, uuid),
  public.set_module_sub(text, text, text, uuid, text, uuid, boolean, text),
  public.set_module_limit(text, text, text, uuid, text, uuid, bigint, text),
  public.module_settings_values() from public, anon;
grant execute on function public.module_limit_value(text, uuid, text, uuid),
  public.module_sub_on(text, uuid, text, uuid),
  public.set_module_sub(text, text, text, uuid, text, uuid, boolean, text),
  public.set_module_limit(text, text, text, uuid, text, uuid, bigint, text),
  public.module_settings_values() to authenticated;
