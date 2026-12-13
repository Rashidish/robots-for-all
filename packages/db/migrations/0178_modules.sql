-- Modules MOD-a (docs/specs/modules.md MOD-1 to MOD-4): every feature is a module, checked in one
-- place, in the order of spec §2:
--   1. its legal switch (migration 0091), if it has one;
--   2. the platform switch: CPT-8's switch for competition modules (migration 0176), else
--      module_switches (all on; the site's own pages also use its site feature switch);
--   3. the modules it depends on, through every level;
--   4. the organisation's own setting, else the default for its kind (competition kinds use
--      CPT-8's organiser_<kind> switches as their defaults); core modules are never withheld
--      from one organisation;
--   5. a foundation's licence (foundations FO-20, FO-38, FO-39).
-- The register is packages/modules/src/modules.ts; a test keeps these rows the same as it.
-- CPT-8's per-organisation switch moves in as the organisation's setting for `competitions`, with
-- no change in behaviour. Nothing here holds learners' data.

create table public.modules (
  id text primary key check (id ~ '^[a-z][a-z_]{2,39}$'),
  grp text not null,
  kind text not null check (kind in ('core', 'addon')),
  legal_key text references public.legal_switches (key),
  depends_on text[] not null default '{}',
  feature text,
  competition_switch text references public.competition_switches (key),
  organiser_defaults boolean not null default false,
  licence text check (licence in ('private_lessons', 'ai_drafting', 'competitions', 'events'))
);
alter table public.modules enable row level security;
revoke all on public.modules from public, anon, authenticated;
grant select on public.modules to anon, authenticated;
create policy everyone on public.modules for select to anon, authenticated using (true);

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('lessons', 'learning', 'core', null, '{}', null, null, false, null),
  ('junior', 'learning', 'core', null, '{}', null, null, false, null),
  ('libraries', 'learning', 'core', null, '{}', null, null, false, null),
  ('editor', 'learning', 'core', null, '{}', null, null, false, null),
  ('python', 'learning', 'core', null, array['editor'], null, null, false, null),
  ('electronics_lab', 'learning', 'core', null, '{}', null, null, false, null),
  ('seasons', 'learning', 'addon', null, '{}', 'seasons', null, false, null),
  ('accounts', 'teaching', 'core', null, '{}', 'accounts', null, false, null),
  ('certificates', 'teaching', 'addon', null, array['accounts'], null, null, false, null),
  ('submissions', 'teaching', 'addon', null, array['accounts'], null, null, false, null),
  ('formal_assessment', 'teaching', 'addon', null, array['accounts'], 'formal_assessment', null, false, null),
  ('teacher_courses', 'teaching', 'core', null, '{}', null, null, false, null),
  ('ai_helper', 'ai', 'addon', null, '{}', 'ai_helper', null, false, null),
  ('ai_helper_children', 'ai', 'addon', null, array['ai_helper', 'accounts'], null, null, false, null),
  ('ai_moderator', 'ai', 'addon', null, array['formal_assessment'], null, null, false, null),
  ('ai_drafting', 'ai', 'addon', null, array['foundations'], null, null, false, 'ai_drafting'),
  ('build_together', 'together', 'addon', null, array['accounts'], null, null, false, null),
  ('build_together_voice', 'together', 'addon', null, array['build_together'], null, null, false, null),
  ('community_projects', 'together', 'addon', null, array['accounts'], 'projects', null, false, null),
  ('live_sessions', 'together', 'addon', null, array['accounts'], null, null, false, null),
  ('competitions', 'competitions', 'addon', null, array['accounts'], 'competitions', 'competitions', false, null),
  ('community_competitions', 'competitions', 'addon', null, array['competitions'], null, 'community_competitions', true, 'competitions'),
  ('official_competitions', 'competitions', 'addon', null, array['competitions'], null, 'official_competitions', false, null),
  ('simulator_challenges', 'competitions', 'addon', null, array['competitions'], null, 'simulator_challenges', true, null),
  ('real_robot_events', 'competitions', 'addon', null, array['competitions'], null, 'real_robot_events', true, null),
  ('match_play', 'competitions', 'addon', null, array['competitions'], null, 'match_play', true, null),
  ('hosted_events', 'competitions', 'addon', null, array['competitions'], null, 'hosted_events', true, 'events'),
  ('guest_teams', 'competitions', 'addon', 'guest_teams', array['hosted_events'], 'guest_teams', null, false, null),
  ('sponsors', 'competitions', 'addon', null, array['official_competitions'], 'sponsors', null, false, null),
  ('prizes', 'competitions', 'addon', null, array['competitions'], 'prizes', null, false, null),
  ('parent_engagement', 'families', 'addon', null, array['accounts'], null, null, false, null),
  ('parent_whatsapp', 'families', 'addon', null, array['parent_engagement'], 'parent_channels', null, false, null),
  ('parent_sms', 'families', 'addon', null, array['parent_engagement'], 'parent_channels', null, false, null),
  ('parent_email', 'families', 'addon', null, array['parent_engagement'], 'parent_channels', null, false, null),
  ('newsletter', 'families', 'addon', 'newsletter_subscriptions', '{}', 'newsletter', null, false, null),
  ('price_list', 'parts', 'addon', null, '{}', null, null, false, null),
  ('where_to_buy', 'parts', 'addon', null, '{}', null, null, false, null),
  ('class_kits', 'parts', 'addon', null, '{}', null, null, false, null),
  ('kit_store', 'parts', 'addon', 'kit_store', '{}', 'store', null, false, null),
  ('foundations', 'foundations', 'addon', 'foundations', array['accounts'], 'foundations', null, false, null),
  ('impact_reports', 'reports', 'addon', null, array['accounts'], null, null, false, null),
  ('monthly_reports', 'reports', 'addon', null, array['impact_reports'], null, null, false, null),
  ('paper_use', 'reports', 'addon', null, '{}', null, null, false, null);

/** The default per kind of organisation (level 3; `none` is people with no organisation). */
create table public.module_kind_defaults (
  module text not null references public.modules (id) on delete cascade,
  kind text not null check (kind in ('school', 'club', 'family', 'foundation', 'organiser', 'none')),
  is_on boolean not null,
  primary key (module, kind)
);
alter table public.module_kind_defaults enable row level security;
revoke all on public.module_kind_defaults from public, anon, authenticated;
-- Every default is on today (MOD-4: moving in changes nothing); MOD-b sets them per kind.
insert into public.module_kind_defaults (module, kind, is_on)
select m.id, k, true
  from public.modules m
 cross join unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;

/** The platform switch of modules that have no CPT-8 switch (level 2); all on today. */
create table public.module_switches (
  module text primary key references public.modules (id) on delete cascade,
  is_on boolean not null default true,
  reason text check (char_length(btrim(reason)) between 10 and 300),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.module_switches enable row level security;
revoke all on public.module_switches from public, anon, authenticated;
insert into public.module_switches (module)
select id from public.modules where competition_switch is null;

/** An organisation's own setting for an add-on module (level 3), with the reason. */
create table public.module_org_settings (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  module text not null references public.modules (id) on delete cascade,
  is_on boolean not null,
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (organisation_id, module)
);
alter table public.module_org_settings enable row level security;
revoke all on public.module_org_settings from public, anon, authenticated;

/** Core learning is never withheld from one organisation (spec §3). */
create function public.module_org_settings_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select kind from public.modules where id = new.module) = 'core' then
    raise exception 'core learning can''t be switched for one organisation' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger module_org_settings_guard before insert or update on public.module_org_settings
  for each row execute function public.module_org_settings_guard();

-- CPT-8's organisations switched off for competitions move in as their setting.
insert into public.module_org_settings (organisation_id, module, is_on, reason, set_by, set_at)
select organisation_id, 'competitions', false, reason, set_by, set_at
  from public.competition_org_overrides;

/** The platform switch (level 2). */
create function public.module_platform_on(p_module text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case when m.competition_switch is not null
             then (select s.is_on from public.competition_switches s
                    where s.key = m.competition_switch)
             else (select s.is_on from public.module_switches s where s.module = m.id) end
      from public.modules m where m.id = p_module), false)
$$;

/** The default for a kind of organisation (level 3). */
create function public.module_kind_default(p_module text, p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case when m.organiser_defaults
             then p_kind = 'none' or coalesce((select s.is_on from public.competition_switches s
                                                where s.key = 'organiser_' || p_kind), false)
             else (select d.is_on from public.module_kind_defaults d
                    where d.module = m.id and d.kind = p_kind) end
      from public.modules m where m.id = p_module), false)
$$;

/**
 * The first level that stops a module for an organisation (null for no organisation), or null
 * when it is on (MOD-2): 'unknown', 'legal', 'platform', 'needs:<module>', 'organisation', 'kind'
 * or 'licence'.
 */
create function public.module_stopped_by(p_module text, p_org uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.modules;
  v_dep text;
  v_why text;
  v_kind text;
  v_own boolean;
begin
  select * into v from public.modules where id = p_module;
  if v.id is null then return 'unknown'; end if;
  if v.legal_key is not null and not public.legal_switch_on(v.legal_key) then return 'legal'; end if;
  if not public.module_platform_on(v.id) then return 'platform'; end if;
  foreach v_dep in array v.depends_on loop
    v_why := public.module_stopped_by(v_dep, p_org);
    if v_why is not null then
      return case when v_why like 'needs:%' then v_why else 'needs:' || v_dep end;
    end if;
  end loop;
  if v.kind = 'core' then return null; end if;
  if p_org is null then
    v_kind := 'none';
  else
    select o.kind::text into v_kind from public.organisations o where o.id = p_org;
    if v_kind is null then return 'unknown'; end if;
    select s.is_on into v_own from public.module_org_settings s
     where s.organisation_id = p_org and s.module = v.id;
  end if;
  if v_own is not null then
    if not v_own then return 'organisation'; end if;
  elsif not public.module_kind_default(v.id, v_kind) then
    return 'kind';
  end if;
  if v_kind = 'foundation' and v.licence is not null
     and not public.foundation_switch_on(p_org, v.licence) then
    return 'licence';
  end if;
  return null;
end
$$;

/** Is the module on for this organisation (null: people with no organisation)? */
create function public.module_on(p_module text, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_stopped_by(p_module, p_org) is null
$$;

-- CPT-8 reads the organisation's setting from the module settings now.
create or replace function public.competition_stopped_by(p_official boolean,
  p_format public.competition_format, p_template text, p_org uuid, p_class uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select n from unnest(public.competition_needs(p_official, p_format, p_template, p_org, p_class))
       with ordinality as x (n, i)
      where not coalesce((select s.is_on from public.competition_switches s where s.key = x.n),
                         false)
      order by i limit 1),
    case when not p_official and exists (select 1 from public.module_org_settings v
                                          where v.organisation_id = p_org
                                            and v.module = 'competitions' and not v.is_on)
         then 'organisation' end)
$$;

create or replace function public.set_competition_org_override(p_org uuid, p_off boolean,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches an organisation''s competitions' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organisations where id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_off then
    insert into public.module_org_settings (organisation_id, module, is_on, reason, set_by)
    values (p_org, 'competitions', false, btrim(p_reason), auth.uid())
    on conflict (organisation_id, module) do update
      set is_on = false, reason = excluded.reason, set_by = excluded.set_by, set_at = now();
  else
    delete from public.module_org_settings
     where organisation_id = p_org and module = 'competitions';
  end if;
  perform public.write_audit('competitions.organisation_switch', 'organisation:' || p_org, null,
    jsonb_build_object('off', p_off), btrim(p_reason));
end
$$;

create or replace function public.competition_org_overrides_for_back_office()
returns table (organisation_id uuid, organisation text, kind text, reason text,
  set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the competition switches' using errcode = '42501';
  end if;
  return query
    select v.organisation_id, o.name, o.kind::text, v.reason, v.set_at
      from public.module_org_settings v
      join public.organisations o on o.id = v.organisation_id
     where v.module = 'competitions' and not v.is_on
     order by o.name;
end
$$;

drop table public.competition_org_overrides;

revoke all on function public.module_org_settings_guard(), public.module_platform_on(text),
  public.module_kind_default(text, text), public.module_stopped_by(text, uuid),
  public.module_on(text, uuid) from public, anon, authenticated;
-- Pages ask to show or hide a module; the services ask before taking new work (MOD-3).
grant execute on function public.module_on(text, uuid), public.module_stopped_by(text, uuid)
  to anon, authenticated, service_role;
