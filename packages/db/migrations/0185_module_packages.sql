-- Modules MOD-e1 (docs/specs/modules.md §5.5, MOD-18, MOD-19): packages. A package is a named set
-- of add-on modules, set in the back office and applied to an organisation in one step; an
-- organisation has at most one package plus its own settings. The check becomes, at level 3:
-- the organisation's own setting if it has one, else on if its package has the module, else the
-- default for its kind. Packages carry no price. Core learning is never in a package (§6), and the
-- kinds of competition stay with CPT-8's "who may organise" switches, so they aren't either.
-- Owners only; every change is in the audit log.

create table public.module_packages (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{1,39}$'),
  name text not null unique check (char_length(btrim(name)) between 2 and 60),
  about text check (about is null or char_length(about) <= 300),
  updated_at timestamptz not null default now()
);
create table public.module_package_items (
  package_id text not null references public.module_packages (id) on delete cascade,
  module text not null references public.modules (id) on delete cascade,
  primary key (package_id, module)
);
create table public.organisation_packages (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  package_id text not null references public.module_packages (id),
  reason text not null,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.module_packages enable row level security;
alter table public.module_package_items enable row level security;
alter table public.organisation_packages enable row level security;
revoke all on public.module_packages, public.module_package_items, public.organisation_packages
  from public, anon, authenticated;

/** Only add-on modules outside CPT-8's organiser switches go in a package. */
create function public.module_package_items_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.modules m where m.id = new.module and m.kind = 'addon'
                   and not m.organiser_defaults) then
    raise exception '% can''t be in a package (core learning, or a kind of competition)',
      new.module using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.module_package_items_guard() from public, anon, authenticated;
create trigger module_package_items_guard before insert or update on public.module_package_items
  for each row execute function public.module_package_items_guard();

create or replace function public.module_stopped_by(p_module text, p_org uuid) returns text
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
  elsif p_org is not null and exists (
    select 1 from public.organisation_packages op
      join public.module_package_items i on i.package_id = op.package_id
     where op.organisation_id = p_org and i.module = v.id) then
    null; -- on through its package (MOD-18)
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

/** Every package with its modules and how many organisations have it (MOD-19). */
create function public.module_packages_for_back_office()
returns table (id text, name text, about text, modules text[], organisations int,
  updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees packages' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.about,
           coalesce((select array_agg(i.module order by i.module) from public.module_package_items i
                      where i.package_id = p.id), '{}'),
           (select count(*)::int from public.organisation_packages op where op.package_id = p.id),
           p.updated_at
      from public.module_packages p order by p.name;
end
$$;

/** Make or change a package: its name, what it's for and its modules (all at once). */
create function public.save_module_package(p_id text, p_name text, p_about text,
  p_modules text[], p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform public.module_owner_check(p_reason);
  select jsonb_build_object('name', p.name, 'modules',
           coalesce((select jsonb_agg(i.module order by i.module) from public.module_package_items i
                      where i.package_id = p.id), '[]'::jsonb))
    into v_before from public.module_packages p where p.id = p_id;
  insert into public.module_packages (id, name, about)
  values (p_id, btrim(p_name), nullif(btrim(coalesce(p_about, '')), ''))
  on conflict (id) do update
    set name = excluded.name, about = excluded.about, updated_at = now();
  delete from public.module_package_items where package_id = p_id;
  insert into public.module_package_items (package_id, module)
  select p_id, m from unnest(coalesce(p_modules, '{}')) as m group by m;
  perform public.write_audit('modules.package', 'package:' || p_id, v_before,
    jsonb_build_object('name', btrim(p_name), 'modules',
      to_jsonb(array(select distinct m from unnest(coalesce(p_modules, '{}')) m order by 1))),
    btrim(p_reason));
end
$$;

/** Remove a package no organisation has. */
create function public.delete_module_package(p_id text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_owner_check(p_reason);
  if exists (select 1 from public.organisation_packages where package_id = p_id) then
    raise exception 'organisations still have this package; give them another first'
      using errcode = '23503';
  end if;
  delete from public.module_packages where id = p_id;
  if not found then raise exception 'no such package' using errcode = '22023'; end if;
  perform public.write_audit('modules.package', 'package:' || p_id, null,
    jsonb_build_object('deleted', true), btrim(p_reason));
end
$$;

create function public.module_apply_package(p_org uuid, p_package text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  select package_id into v_before from public.organisation_packages where organisation_id = p_org;
  if v_before is not distinct from p_package then return; end if;
  if p_package is null then
    delete from public.organisation_packages where organisation_id = p_org;
  else
    insert into public.organisation_packages (organisation_id, package_id, reason, set_by)
    values (p_org, p_package, btrim(p_reason), auth.uid())
    on conflict (organisation_id) do update
      set package_id = excluded.package_id, reason = excluded.reason, set_by = excluded.set_by,
          set_at = now();
  end if;
  perform public.write_audit('modules.organisation_package', 'organisation:' || p_org,
    jsonb_build_object('package', v_before), jsonb_build_object('package', p_package),
    btrim(p_reason));
end
$$;
revoke all on function public.module_apply_package(uuid, text, text) from public, anon, authenticated;

/** Give one organisation a package, or none (MOD-18). */
create function public.set_organisation_package(p_org uuid, p_package text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_owner_check(p_reason);
  if not exists (select 1 from public.organisations where id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_package is not null and not exists (select 1 from public.module_packages where id = p_package) then
    raise exception 'no such package' using errcode = '22023';
  end if;
  perform public.module_apply_package(p_org, p_package, p_reason);
end
$$;

/** The organisation's package, for its Modules screen. */
create function public.organisation_package(p_org uuid)
returns table (id text, name text, modules text[], reason text, set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees packages' using errcode = '42501';
  end if;
  return query
    select p.id, p.name,
           coalesce((select array_agg(i.module order by i.module) from public.module_package_items i
                      where i.package_id = p.id), '{}'),
           op.reason, op.set_at
      from public.organisation_packages op join public.module_packages p on p.id = op.package_id
     where op.organisation_id = p_org;
end
$$;

/**
 * A package for a list of organisations or a whole kind (MOD-7, acceptance 5). With p_apply false
 * it only previews: each organisation's package before and after, and the modules it would gain
 * and lose. With p_apply true it applies and logs each one.
 */
create function public.bulk_set_organisation_package(p_package text, p_orgs uuid[], p_kind text,
  p_reason text, p_apply boolean)
returns table (organisation_id uuid, organisation text, kind text, before_package text,
  after_package text, gained text[], lost text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  v_before text[];
  v_after text[];
begin
  perform public.module_owner_check(p_reason);
  if p_package is not null and not exists (select 1 from public.module_packages where id = p_package) then
    raise exception 'no such package' using errcode = '22023';
  end if;
  if (p_orgs is null) = (p_kind is null) then
    raise exception 'give a list of organisations or one kind' using errcode = '22023';
  end if;
  if p_orgs is not null and cardinality(p_orgs) > 500 then
    raise exception 'at most 500 organisations at once' using errcode = '22023';
  end if;
  for r in
    select o.id, o.name, o.kind::text as kind,
           (select op.package_id from public.organisation_packages op where op.organisation_id = o.id) as pk
      from public.organisations o
     where (p_orgs is not null and o.id = any (p_orgs))
        or (p_kind is not null and o.kind::text = p_kind)
     order by o.name
  loop
    organisation_id := r.id;
    organisation := r.name;
    kind := r.kind;
    before_package := r.pk;
    after_package := p_package;
    v_before := array(select m.id from public.modules m where m.kind = 'addon'
                       and public.module_on(m.id, r.id) order by m.id);
    if p_apply then
      perform public.module_apply_package(r.id, p_package, p_reason);
      v_after := array(select m.id from public.modules m where m.kind = 'addon'
                        and public.module_on(m.id, r.id) order by m.id);
    else
      begin
        perform public.module_apply_package(r.id, p_package, p_reason);
        v_after := array(select m.id from public.modules m where m.kind = 'addon'
                          and public.module_on(m.id, r.id) order by m.id);
        raise exception using errcode = 'P0R01';
      exception when sqlstate 'P0R01' then
        null;
      end;
    end if;
    gained := array(select x from unnest(v_after) x except select y from unnest(v_before) y order by 1);
    lost := array(select x from unnest(v_before) x except select y from unnest(v_after) y order by 1);
    return next;
  end loop;
end
$$;

revoke all on function public.module_packages_for_back_office(),
  public.save_module_package(text, text, text, text[], text),
  public.delete_module_package(text, text), public.set_organisation_package(uuid, text, text),
  public.organisation_package(uuid),
  public.bulk_set_organisation_package(text, uuid[], text, text, boolean) from public, anon;
grant execute on function public.module_packages_for_back_office(),
  public.save_module_package(text, text, text, text[], text),
  public.delete_module_package(text, text), public.set_organisation_package(uuid, text, text),
  public.organisation_package(uuid),
  public.bulk_set_organisation_package(text, uuid[], text, text, boolean) to authenticated;
