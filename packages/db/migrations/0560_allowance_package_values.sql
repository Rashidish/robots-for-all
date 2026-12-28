-- Allowances AL-b2 (docs/specs/allowances.md AL-5 to AL-7, AL-13, AL-16): allowance values on a
-- package. Private class (packages and back-office logic, ADR-0029): only owners set them.
--   * A package (a tier or a plain package, migration 0185; never an add-on, which is given as
--     the organisation's own settings, migration 0461) may carry a value for any of the six
--     allowances, with optional dates and a grace period after the end (default 30 days, AL-7).
--   * Every school or club with that package gets the value at the package level (migration
--     0559): below an exception and a sponsor deal, above district, province, quintile and school
--     type. Giving, changing or taking away an organisation's package, and setting or clearing a
--     package's value, write its package grants again at once (triggers), so nothing can miss.
--   * Setting or clearing a value is audited with the old and new value and a reason (AL-16); a
--     preview first says how many schools and clubs have the package and how many are over the
--     new value (AL-13).

create table public.allowance_package_values (
  package_id text not null references public.module_packages (id) on delete cascade,
  limit_id text not null references public.module_limits (id) on delete cascade
    check (public.allowance_limit(limit_id)),
  value bigint not null,
  starts_on date,
  ends_on date,
  grace_days int not null default 30 check (grace_days between 0 and 365),
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (package_id, limit_id),
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
alter table public.allowance_package_values enable row level security;
revoke all on public.allowance_package_values from public, anon, authenticated;

/** Write one organisation's package grants again from its package's values. */
create function public.allowance_package_grants_sync(p_org uuid) returns void
language sql security definer
set search_path = ''
as $$
  delete from public.allowance_grants g where g.source = 'package' and g.organisation_id = p_org;
  insert into public.allowance_grants (limit_id, organisation_id, value, starts_on, ends_on,
    grace_days, source, source_id)
  select v.limit_id, op.organisation_id, v.value, v.starts_on, v.ends_on, v.grace_days,
         'package', null
    from public.organisation_packages op
    join public.organisations o on o.id = op.organisation_id and o.kind::text in ('school', 'club')
    join public.allowance_package_values v on v.package_id = op.package_id
   where op.organisation_id = p_org;
$$;
revoke all on function public.allowance_package_grants_sync(uuid) from public, anon, authenticated;

create function public.organisation_packages_allowances() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.allowance_package_grants_sync(old.organisation_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.allowance_package_grants_sync(new.organisation_id);
  end if;
  return null;
end
$$;
revoke all on function public.organisation_packages_allowances() from public, anon, authenticated;
create trigger organisation_packages_allowances after insert or update or delete
  on public.organisation_packages for each row
  execute function public.organisation_packages_allowances();

create function public.allowance_package_values_sync() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  for v_org in
    select op.organisation_id from public.organisation_packages op
     where op.package_id in (coalesce(new.package_id, old.package_id),
                             coalesce(old.package_id, new.package_id))
  loop
    perform public.allowance_package_grants_sync(v_org);
  end loop;
  return null;
end
$$;
revoke all on function public.allowance_package_values_sync() from public, anon, authenticated;
create trigger allowance_package_values_sync after insert or update or delete
  on public.allowance_package_values for each row
  execute function public.allowance_package_values_sync();

/** The package a value may go on: a tier or plain package, never an add-on. */
create function public.allowance_package_check(p_package text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare v_role text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  select p.role into v_role from public.module_packages p where p.id = p_package;
  if v_role is null then
    raise exception 'no such package' using errcode = '22023';
  end if;
  if v_role = 'addon' then
    raise exception 'an add-on isn''t an organisation''s package: set the value on its tier'
      using errcode = '22023';
  end if;
end
$$;
revoke all on function public.allowance_package_check(text) from public, anon, authenticated;

/** An owner sets one allowance value on a package, with optional dates and a reason (audited). */
create function public.set_allowance_package_value(p_package text, p_limit text, p_value bigint,
  p_starts date, p_ends date, p_grace int, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v_old jsonb;
begin
  perform public.allowance_package_check(p_package);
  select * into l from public.module_limits where id = p_limit;
  if l.id is null or not public.allowance_limit(p_limit) then
    raise exception 'not an allowance' using errcode = '22023';
  end if;
  if p_value is null or p_value < l.floor or p_value > l.ceiling then
    raise exception 'the value must be from % to %', l.floor, l.ceiling using errcode = '22023';
  end if;
  if p_starts is not null and p_ends is not null and p_starts > p_ends then
    raise exception 'the end date comes after the start' using errcode = '22023';
  end if;
  if p_grace is not null and p_grace not between 0 and 365 then
    raise exception 'a grace period is 0 to 365 days' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select to_jsonb(v) - 'set_by' - 'set_at' into v_old from public.allowance_package_values v
   where v.package_id = p_package and v.limit_id = p_limit;
  insert into public.allowance_package_values (package_id, limit_id, value, starts_on, ends_on,
    grace_days, reason, set_by)
  values (p_package, p_limit, p_value, p_starts, p_ends, coalesce(p_grace, 30), btrim(p_reason),
    auth.uid())
  on conflict (package_id, limit_id) do update
    set value = excluded.value, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
        grace_days = excluded.grace_days, reason = excluded.reason, set_by = excluded.set_by,
        set_at = now();
  perform public.write_audit('allowances.package_value', 'package:' || p_package, v_old,
    (select to_jsonb(v) - 'set_by' - 'set_at' from public.allowance_package_values v
      where v.package_id = p_package and v.limit_id = p_limit),
    btrim(p_reason));
end
$$;
revoke all on function public.set_allowance_package_value(text, text, bigint, date, date, int,
  text) from public, anon;
grant execute on function public.set_allowance_package_value(text, text, bigint, date, date, int,
  text) to authenticated;

/** An owner clears a package's value with a reason (audited): the level below applies again. */
create function public.clear_allowance_package_value(p_package text, p_limit text,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_old jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  delete from public.allowance_package_values v
   where v.package_id = p_package and v.limit_id = p_limit
  returning to_jsonb(v) - 'set_by' - 'set_at' into v_old;
  if v_old is null then
    raise exception 'that package has no value for this allowance' using errcode = 'P0002';
  end if;
  perform public.write_audit('allowances.package_value', 'package:' || p_package, v_old, null,
    btrim(p_reason));
end
$$;
revoke all on function public.clear_allowance_package_value(text, text, text) from public, anon;
grant execute on function public.clear_allowance_package_value(text, text, text) to authenticated;

/**
 * Before a package value is set (AL-13): how many schools and clubs have the package, how many
 * use more than the new value now (the first 50 by name), the value set on it now and the
 * platform's value.
 */
create function public.allowance_package_value_preview(p_package text, p_limit text,
  p_value bigint) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_reach int;
  v_over int;
  v_list jsonb;
begin
  perform public.allowance_package_check(p_package);
  if not public.allowance_limit(p_limit) then
    raise exception 'not an allowance' using errcode = '22023';
  end if;
  with reached as (
    select o.id, o.name, public.allowance_used(p_limit, o.id) as used
      from public.organisation_packages op
      join public.organisations o on o.id = op.organisation_id
     where op.package_id = p_package and o.kind::text in ('school', 'club')
  ), over_orgs as (
    select * from reached where p_value is not null and used > p_value
  )
  select (select count(*)::int from reached), (select count(*)::int from over_orgs),
         (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name,
                    'used', x.used) order by x.used desc, x.name), '[]'::jsonb)
            from (select * from over_orgs order by used desc, name limit 50) x)
    into v_reach, v_over, v_list;
  return jsonb_build_object('organisations', v_reach, 'over', v_over, 'over_list', v_list,
    'set_now', (select v.value from public.allowance_package_values v
                 where v.package_id = p_package and v.limit_id = p_limit),
    'platform', public.module_limit_at(p_limit, null, null, null, 'platform'));
end
$$;
revoke all on function public.allowance_package_value_preview(text, text, bigint)
  from public, anon;
grant execute on function public.allowance_package_value_preview(text, text, bigint)
  to authenticated;

/** Packages a value may go on, their values and how many schools and clubs have each (owners). */
create function public.allowance_package_values_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowances' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
      'role', p.role,
      'organisations', (select count(*)::int from public.organisation_packages op
                          join public.organisations o on o.id = op.organisation_id
                         where op.package_id = p.id and o.kind::text in ('school', 'club')),
      'values', coalesce((select jsonb_agg(jsonb_build_object('limit_id', v.limit_id,
           'value', v.value, 'starts_on', v.starts_on, 'ends_on', v.ends_on,
           'grace_days', v.grace_days, 'reason', v.reason, 'set_at', v.set_at)
           order by v.limit_id)
         from public.allowance_package_values v where v.package_id = p.id), '[]'::jsonb))
      order by case p.role when 'tier' then 0 else 1 end, p.position, p.name)
    from public.module_packages p where p.role <> 'addon'), '[]'::jsonb);
end
$$;
revoke all on function public.allowance_package_values_list() from public, anon;
grant execute on function public.allowance_package_values_list() to authenticated;
