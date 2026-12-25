-- Outcome packages OP-a1 (docs/specs/outcome-packages.md v0.4, §3 to §5a): the ladder and the
-- outcome packages in the back office, built only from what modules already have (§2.5).
--
-- * A module package (migration 0185) now has a role: a **tier** of the ladder (Starter, Programme,
--   Events), an **add-on** to any paid tier, or a plain package as before. Each package also names
--   the services it comes with (email support, training days and so on), which are people's work,
--   not modules. Packages still carry no price (§2.3).
-- * An organisation still has at most one package, its tier. An add-on is given as the
--   organisation's own settings (on, with the add-on named in the reason), so the module check
--   (module_stopped_by) is unchanged; taking the add-on away clears the settings it made.
-- * An **outcome package** (OP-1 to OP-5) is a named bundle with its outcome text: one tier, any
--   add-ons, services. Applying one to an organisation sets its tier and its add-ons in one step.
--   One that isn't available yet (OP-5 until the Cyber books are final) can't be applied.
-- Owners only, with a reason; every change is in the audit log. Private class (ADR-0029: packages).

alter table public.module_packages
  add column role text not null default 'package' check (role in ('package', 'tier', 'addon')),
  add column services text[] not null default '{}',
  add column position int not null default 0;

/** The services a package can name: what people do, not modules (§1, §3). */
create function public.package_services_ok(p text[]) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p <@ array['help_pages', 'email_support', 'event_set_up', 'training_days',
    'talks', 'foundation_set_up', 'kit_fulfilment', 'live_help']::text[], true)
$$;
alter table public.module_packages
  add constraint module_packages_services_ok check (public.package_services_ok(services));

/** An add-on is never an organisation's one package: it comes on top of a tier. */
create function public.organisation_packages_role_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.module_packages p where p.id = new.package_id and p.role = 'addon')
  then
    raise exception 'an add-on comes on top of a tier; give the organisation a tier and the add-on'
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.organisation_packages_role_guard() from public, anon, authenticated;
create trigger organisation_packages_role_guard before insert or update
  on public.organisation_packages for each row
  execute function public.organisation_packages_role_guard();

create table public.outcome_packages (
  id text primary key check (id ~ '^op-[0-9]{1,2}$'),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  audience text not null check (char_length(btrim(audience)) between 2 and 120),
  outcome text not null check (char_length(btrim(outcome)) between 10 and 400),
  tier text not null references public.module_packages (id),
  addons text[] not null default '{}',
  services text[] not null default '{}' check (public.package_services_ok(services)),
  -- In the launch set (§5a: OP-1, OP-3 and OP-5).
  launch boolean not null default false,
  -- Can be applied and shown as available (OP-5 waits for the final Cyber books).
  available boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.organisation_outcome_packages (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  outcome_package text not null references public.outcome_packages (id),
  -- The add-on modules this package switched on as the organisation's own settings.
  addon_modules text[] not null default '{}',
  reason text not null,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.outcome_packages enable row level security;
alter table public.organisation_outcome_packages enable row level security;
revoke all on public.outcome_packages, public.organisation_outcome_packages
  from public, anon, authenticated;

/** A tier is a tier, and every add-on an add-on. */
create function public.outcome_packages_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.module_packages p where p.id = new.tier and p.role = 'tier')
  then
    raise exception '% is not a tier', new.tier using errcode = '22023';
  end if;
  if exists (select 1 from unnest(new.addons) a
              where not exists (select 1 from public.module_packages p
                                 where p.id = a and p.role = 'addon')) then
    raise exception 'every add-on must be a package with the add-on role' using errcode = '22023';
  end if;
  new.addons := array(select distinct a from unnest(new.addons) a order by 1);
  new.updated_at := now();
  return new;
end
$$;
revoke all on function public.outcome_packages_guard() from public, anon, authenticated;
create trigger outcome_packages_guard before insert or update on public.outcome_packages
  for each row execute function public.outcome_packages_guard();

/** A package's role can't change while it is used in a way the new role doesn't allow. */
create function public.module_packages_role_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if new.role = 'addon' and exists (select 1 from public.organisation_packages
                                        where package_id = new.id) then
      raise exception 'organisations have this as their package; it can''t become an add-on'
        using errcode = '23503';
    end if;
    if old.role = 'tier' and exists (select 1 from public.outcome_packages where tier = new.id) then
      raise exception 'an outcome package is built on this tier' using errcode = '23503';
    end if;
    if old.role = 'addon' and exists (select 1 from public.outcome_packages
                                        where new.id = any (addons)) then
      raise exception 'an outcome package uses this add-on' using errcode = '23503';
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.module_packages_role_guard() from public, anon, authenticated;
create trigger module_packages_role_guard before update on public.module_packages
  for each row execute function public.module_packages_role_guard();

/** An add-on that an outcome package uses can't be removed. */
create or replace function public.delete_module_package(p_id text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_owner_check(p_reason);
  if exists (select 1 from public.organisation_packages where package_id = p_id) then
    raise exception 'organisations still have this package; give them another first'
      using errcode = '23503';
  end if;
  if exists (select 1 from public.outcome_packages where tier = p_id or p_id = any (addons)) then
    raise exception 'an outcome package is built from this package; change it first'
      using errcode = '23503';
  end if;
  delete from public.module_packages where id = p_id;
  if not found then raise exception 'no such package' using errcode = '22023'; end if;
  perform public.write_audit('modules.package', 'package:' || p_id, null,
    jsonb_build_object('deleted', true), btrim(p_reason));
end
$$;

drop function public.module_packages_for_back_office();
/** Every package with its role, services, modules and how many organisations have it (MOD-19). */
create function public.module_packages_for_back_office()
returns table (id text, name text, about text, role text, services text[], modules text[],
  organisations int, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees packages' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.about, p.role, p.services,
           coalesce((select array_agg(i.module order by i.module) from public.module_package_items i
                      where i.package_id = p.id), '{}'),
           (select count(*)::int from public.organisation_packages op where op.package_id = p.id),
           p.updated_at
      from public.module_packages p
     order by case p.role when 'tier' then 0 when 'addon' then 1 else 2 end, p.position, p.name;
end
$$;

/** A package's role on the ladder and the services it comes with (OP-a1). */
create function public.set_module_package_role(p_id text, p_role text, p_services text[],
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform public.module_owner_check(p_reason);
  if p_role is null or p_role not in ('package', 'tier', 'addon') then
    raise exception 'choose package, tier or add-on' using errcode = '22023';
  end if;
  if not public.package_services_ok(p_services) then
    raise exception 'unknown service' using errcode = '22023';
  end if;
  select jsonb_build_object('role', role, 'services', to_jsonb(services)) into v_before
    from public.module_packages where id = p_id;
  if v_before is null then raise exception 'no such package' using errcode = '22023'; end if;
  update public.module_packages
     set role = p_role,
         services = array(select distinct s from unnest(coalesce(p_services, '{}')) s order by 1),
         updated_at = now()
   where id = p_id;
  perform public.write_audit('modules.package_role', 'package:' || p_id, v_before,
    jsonb_build_object('role', p_role, 'services', to_jsonb(coalesce(p_services, '{}'))),
    btrim(p_reason));
end
$$;

/** The outcome packages with their tier, add-ons and services (OP-1 to OP-5). */
create function public.outcome_packages_for_back_office()
returns table (id text, name text, audience text, outcome text, tier text, tier_name text,
  addons text[], own_services text[], services text[], modules text[], launch boolean,
  available boolean, organisations int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees packages' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, o.audience, o.outcome, o.tier, t.name, o.addons, o.services,
           array(select distinct s from unnest(o.services || t.services
                   || coalesce((select array_agg(x) from public.module_packages a,
                                  unnest(a.services) x where a.id = any (o.addons)), '{}')) s
                  order by 1),
           array(select distinct i.module from public.module_package_items i
                  where i.package_id = o.tier or i.package_id = any (o.addons) order by 1),
           o.launch, o.available,
           (select count(*)::int from public.organisation_outcome_packages x
             where x.outcome_package = o.id)
      from public.outcome_packages o join public.module_packages t on t.id = o.tier
     order by o.id;
end
$$;

/** Change an outcome package's words, tier, add-ons, services, launch or availability. */
create function public.save_outcome_package(p_id text, p_name text, p_audience text,
  p_outcome text, p_tier text, p_addons text[], p_services text[], p_launch boolean,
  p_available boolean, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform public.module_owner_check(p_reason);
  select to_jsonb(o) - 'updated_at' into v_before from public.outcome_packages o where o.id = p_id;
  insert into public.outcome_packages (id, name, audience, outcome, tier, addons, services,
    launch, available)
  values (p_id, btrim(p_name), btrim(p_audience), btrim(p_outcome), p_tier,
    coalesce(p_addons, '{}'), array(select distinct s from unnest(coalesce(p_services, '{}')) s
      order by 1), coalesce(p_launch, false), coalesce(p_available, true))
  on conflict (id) do update
    set name = excluded.name, audience = excluded.audience, outcome = excluded.outcome,
        tier = excluded.tier, addons = excluded.addons, services = excluded.services,
        launch = excluded.launch, available = excluded.available;
  perform public.write_audit('modules.outcome_package', 'outcome:' || p_id, v_before,
    (select to_jsonb(o) - 'updated_at' from public.outcome_packages o where o.id = p_id),
    btrim(p_reason));
end
$$;

/**
 * Give an organisation an outcome package, or none (OP-a1). Sets its tier as its package and
 * switches its add-ons' modules on as the organisation's own settings; the add-on modules of the
 * package it had before are cleared first (only those still on). With p_outcome null, the
 * organisation keeps its tier and loses the add-ons.
 */
create function public.set_organisation_outcome_package(p_org uuid, p_outcome text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.organisation_outcome_packages;
  v public.outcome_packages;
  v_mods text[];
  m text;
begin
  perform public.module_owner_check(p_reason);
  if not exists (select 1 from public.organisations where id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_outcome is not null then
    select * into v from public.outcome_packages where id = p_outcome;
    if v.id is null then raise exception 'no such outcome package' using errcode = '22023'; end if;
    if not v.available then
      raise exception '% is not available yet', v.name using errcode = '22023';
    end if;
  end if;
  select * into v_old from public.organisation_outcome_packages where organisation_id = p_org;
  if v_old.organisation_id is not null then
    foreach m in array v_old.addon_modules loop
      if exists (select 1 from public.module_org_settings s
                  where s.organisation_id = p_org and s.module = m and s.is_on) then
        perform public.module_apply_org_setting(p_org, m, 'default', p_reason);
      end if;
    end loop;
    delete from public.organisation_outcome_packages where organisation_id = p_org;
  end if;
  if p_outcome is not null then
    perform public.module_apply_package(p_org, v.tier, p_reason);
    v_mods := array(select distinct i.module from public.module_package_items i
                     where i.package_id = any (v.addons) order by 1);
    foreach m in array v_mods loop
      perform public.module_apply_org_setting(p_org, m, 'on',
        left('Add-on of ' || v.name || ': ' || btrim(p_reason), 300));
    end loop;
    insert into public.organisation_outcome_packages (organisation_id, outcome_package,
      addon_modules, reason, set_by)
    values (p_org, v.id, v_mods, btrim(p_reason), auth.uid());
  end if;
  perform public.write_audit('modules.organisation_outcome_package', 'organisation:' || p_org,
    jsonb_build_object('outcome_package', v_old.outcome_package),
    jsonb_build_object('outcome_package', p_outcome), btrim(p_reason));
end
$$;

/** The organisation's outcome package, for its Modules screen. */
create function public.organisation_outcome_package(p_org uuid)
returns table (id text, name text, addon_modules text[], reason text, set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees packages' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, x.addon_modules, x.reason, x.set_at
      from public.organisation_outcome_packages x
      join public.outcome_packages o on o.id = x.outcome_package
     where x.organisation_id = p_org;
end
$$;

revoke all on function public.package_services_ok(text[]) from public, anon;
grant execute on function public.package_services_ok(text[]) to authenticated;
revoke all on function public.module_packages_for_back_office(),
  public.set_module_package_role(text, text, text[], text),
  public.outcome_packages_for_back_office(),
  public.save_outcome_package(text, text, text, text, text, text[], text[], boolean, boolean, text),
  public.set_organisation_outcome_package(uuid, text, text),
  public.organisation_outcome_package(uuid) from public, anon;
grant execute on function public.module_packages_for_back_office(),
  public.set_module_package_role(text, text, text[], text),
  public.outcome_packages_for_back_office(),
  public.save_outcome_package(text, text, text, text, text, text[], text[], boolean, boolean, text),
  public.set_organisation_outcome_package(uuid, text, text),
  public.organisation_outcome_package(uuid) to authenticated;

-- The ladder (§3). Starter is free and has no modules: the defaults for each kind apply. Simple
-- club and school events need community competitions, which stay with who may organise (CPT-8).
insert into public.module_packages (id, name, about, role, services, position) values
  ('starter', 'Starter', 'Free: every lesson and path, classes and progress, joining competitions and the newsletter.',
    'tier', '{help_pages}', 1),
  ('programme', 'Programme', 'Teacher courses with certificates, assessment, term and impact reports, simple club and school events, parent engagement.',
    'tier', '{email_support,help_pages}', 2),
  ('events', 'Events', 'Working name. Programme plus full events management: check-in, tickets and door sales, science fair blocks, programmes, big screen and voice, Follow and My event.',
    'tier', '{email_support,event_set_up,help_pages}', 3),
  ('addon-training', 'Training days and talks', 'Delivered by verified partners, on our material and our child-safety rules (§5a).',
    'addon', '{talks,training_days}', 1),
  ('addon-foundation', 'Foundation workspace', 'The foundation workspace, its own lessons by licence and monthly reports.',
    'addon', '{foundation_set_up}', 2),
  ('addon-live-help', 'Live help sessions', 'Live group help sessions run by verified coaches.',
    'addon', '{live_help}', 3)
on conflict (id) do nothing;

insert into public.module_package_items (package_id, module)
select p, m from (values
  ('programme', 'certificates'), ('programme', 'submissions'), ('programme', 'formal_assessment'),
  ('programme', 'impact_reports'), ('programme', 'paper_use'), ('programme', 'competitions'),
  ('programme', 'parent_engagement'), ('programme', 'parent_email'), ('programme', 'seasons'),
  ('events', 'certificates'), ('events', 'submissions'), ('events', 'formal_assessment'),
  ('events', 'impact_reports'), ('events', 'paper_use'), ('events', 'competitions'),
  ('events', 'parent_engagement'), ('events', 'parent_email'), ('events', 'seasons'),
  ('events', 'event_checkin_qr'), ('events', 'event_tickets'), ('events', 'event_door_sales'),
  ('events', 'event_programme'), ('events', 'event_follow'), ('events', 'event_my_event'),
  ('events', 'event_exhibition'), ('events', 'event_medal_bands'),
  ('events', 'event_project_rubric'), ('events', 'event_document_checklist'),
  ('events', 'event_next_round'), ('events', 'event_table_plan'), ('events', 'event_hall_rule'),
  ('events', 'event_voice'), ('events', 'event_shifts'), ('events', 'event_feedback'),
  ('events', 'event_impact'),
  ('addon-foundation', 'foundations'), ('addon-foundation', 'monthly_reports'),
  ('addon-live-help', 'live_sessions')
) as v (p, m)
where exists (select 1 from public.module_packages where id = p)
on conflict do nothing;

insert into public.outcome_packages (id, name, audience, outcome, tier, addons, services, launch,
  available) values
  ('op-1', 'Robotics club in a term', 'Schools and clubs',
    'A running club with weekly lessons, a showcase event at the end of term, badges and a short report for the principal.',
    'programme', '{}', '{}', true, true),
  ('op-2', 'Teachers ready for Coding and Robotics', 'Schools and districts',
    'Named teachers complete a SACE-endorsed course, earn PD points and teach the CAPS lessons with the markbook.',
    'programme', '{addon-training}', '{}', false, true),
  ('op-3', 'Funder-ready programme', 'Foundations and sponsors',
    'Every centre running lessons and events, with a monthly impact report a funder accepts.',
    'events', '{addon-foundation}', '{}', true, true),
  ('op-4', 'Science fair season', 'Schools and districts',
    'A school science fair with judging and medals, feeding the next round.',
    'events', '{}', '{}', false, true),
  ('op-5', 'A cyber-safe school in one term', 'Schools, foundations and companies sponsoring schools',
    'Learners, teachers and parents trained against scams and online risks, with a parent talk and a closing family badge.',
    'programme', '{addon-training}', '{talks}', true, false)
on conflict (id) do nothing;
