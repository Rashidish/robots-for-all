-- Allowances AL-b2 (docs/specs/allowances.md AL-5, AL-6, AL-16): allowance values on module
-- packages. Private class (packages and back-office logic, ADR-0029): only owners set them.
--   * A package (migration 0185; a tier since 0461) may give any of the six allowances a value.
--     A school or club with that package has it at the package level (migration 0559): below an
--     exception and a sponsor deal, above district, province, quintile and school type.
--   * The values reach the database's checks as allowance grants (public, source 'package'),
--     written again whenever a package's values change or an organisation's package does, so the
--     public check never reads a package table. A grant's source_id is the package's own
--     fixed uuid (md5 of 'package:' and its id), so a package's grants can be found and removed.
--   * Every change is audited with the old and new values and a reason (AL-16).

create table public.module_package_allowances (
  package_id text not null references public.module_packages (id) on delete cascade,
  limit_id text not null references public.module_limits (id) on delete cascade
    check (public.allowance_limit(limit_id)),
  value bigint not null,
  primary key (package_id, limit_id)
);
alter table public.module_package_allowances enable row level security;
revoke all on public.module_package_allowances from public, anon, authenticated;

/** The fixed uuid a package's grants carry as their source. */
create function public.package_grant_source(p_package text) returns uuid
language sql immutable
set search_path = ''
as $$
  select md5('package:' || p_package)::uuid
$$;
revoke all on function public.package_grant_source(text) from public, anon, authenticated;

/** Write one organisation's package grants again from its package (schools and clubs only). */
create function public.package_allowances_sync(p_org uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.allowance_grants g where g.source = 'package' and g.organisation_id = p_org;
  insert into public.allowance_grants (limit_id, organisation_id, value, starts_on, ends_on,
    grace_days, source, source_id)
  select a.limit_id, op.organisation_id, a.value, null, null, 0, 'package',
         public.package_grant_source(op.package_id)
    from public.organisation_packages op
    join public.organisations o on o.id = op.organisation_id and o.kind::text in ('school', 'club')
    join public.module_package_allowances a on a.package_id = op.package_id
   where op.organisation_id = p_org;
end
$$;
revoke all on function public.package_allowances_sync(uuid) from public, anon, authenticated;

/** An organisation's package changes: its grants follow. */
create function public.organisation_packages_allowances() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.package_allowances_sync(old.organisation_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.package_allowances_sync(new.organisation_id);
  end if;
  return null;
end
$$;
revoke all on function public.organisation_packages_allowances() from public, anon, authenticated;
create trigger organisation_packages_allowances after insert or update or delete
  on public.organisation_packages for each row
  execute function public.organisation_packages_allowances();

/**
 * An owner sets a package's allowance values all at once, as {"accounts.learners_per_class": 80}
 * ({} clears them), with a reason (audited). Every school and club with the package follows.
 */
create function public.set_package_allowances(p_package text, p_values jsonb, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  k text;
  l public.module_limits;
  v numeric;
  r record;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a package''s allowances' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.module_packages p where p.id = p_package) then
    raise exception 'no such package' using errcode = '22023';
  end if;
  if exists (select 1 from public.module_packages p where p.id = p_package and p.role = 'addon')
  then
    raise exception 'an add-on is never an organisation''s package, so it gives no allowance'
      using errcode = '22023';
  end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception 'give the values as an object' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_values) loop
    select * into l from public.module_limits where id = k;
    if l.id is null or not public.allowance_limit(k) then
      raise exception 'not an allowance: %', k using errcode = '22023';
    end if;
    if jsonb_typeof(p_values -> k) <> 'number' then
      raise exception 'the value for % is a number', k using errcode = '22023';
    end if;
    v := (p_values ->> k)::numeric;
    if v <> trunc(v) or v < l.floor or v > l.ceiling then
      raise exception 'the value must be from % to %', l.floor, l.ceiling using errcode = '22023';
    end if;
  end loop;

  select coalesce(jsonb_object_agg(a.limit_id, a.value), '{}'::jsonb) into v_old
    from public.module_package_allowances a where a.package_id = p_package;
  delete from public.module_package_allowances where package_id = p_package;
  insert into public.module_package_allowances (package_id, limit_id, value)
  select p_package, e.key, (e.value #>> '{}')::bigint from jsonb_each(p_values) e;
  for r in select op.organisation_id from public.organisation_packages op
            where op.package_id = p_package loop
    perform public.package_allowances_sync(r.organisation_id);
  end loop;
  perform public.write_audit('allowances.package', 'package:' || p_package, v_old, p_values,
    btrim(p_reason));
end
$$;
revoke all on function public.set_package_allowances(text, jsonb, text) from public, anon;
grant execute on function public.set_package_allowances(text, jsonb, text) to authenticated;

/** Every package that can be an organisation's (not add-ons), its values and its schools. */
create function public.package_allowances_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees a package''s allowances' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role,
      'values', coalesce((select jsonb_object_agg(a.limit_id, a.value)
                            from public.module_package_allowances a where a.package_id = p.id),
                         '{}'::jsonb),
      'organisations', (select count(*)::int from public.organisation_packages op
                          join public.organisations o on o.id = op.organisation_id
                         where op.package_id = p.id and o.kind::text in ('school', 'club')))
      order by p.position, p.name)
    from public.module_packages p where p.role <> 'addon'), '[]'::jsonb);
end
$$;
revoke all on function public.package_allowances_list() from public, anon;
grant execute on function public.package_allowances_list() to authenticated;
