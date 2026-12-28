-- Allowances AL-e1 (docs/specs/allowances.md AL-15, AL-16): sponsor deals for named schools and
-- clubs. Private class (back-office logic, ADR-0029): only owners set them.
--   * A deal names the sponsor (an organisation in the funders register), the schools and clubs it
--     pays for, the allowance values it gives them and its dates: an end date always, and a grace
--     period after it (default 30 days, AL-7). While it is live its values are the school's
--     allowance at the sponsor deal level (migration 0557), then the level above applies again.
--   * Saving a deal writes its grants again (allowance_grants, public); ending one removes them.
--     Every save and end is audited with the old and new deal and a reason (AL-16).
--   * Deals by a rule (for example quintile 1 to 3 schools in one district, up to 20) and the
--     sponsor's impact report come with AL-e2 and AL-e3.

create table public.allowance_deals (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.fr_organisations (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 3 and 120),
  limit_values jsonb not null check (jsonb_typeof(limit_values) = 'object'),
  organisation_ids uuid[] not null check (cardinality(organisation_ids) between 1 and 500),
  starts_on date,
  ends_on date not null,
  grace_days int not null default 30 check (grace_days between 0 and 365),
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check (starts_on is null or starts_on <= ends_on)
);
alter table public.allowance_deals enable row level security;
revoke all on public.allowance_deals from public, anon, authenticated;

/**
 * An owner saves a sponsor deal (new when p_id is null): the sponsor, a name, the values as
 * {"accounts.learners_per_class": 80, ...}, the schools and clubs, the dates and grace, and a
 * reason. Returns the deal's id.
 */
create function public.save_allowance_deal(p_id uuid, p_sponsor uuid, p_name text,
  p_values jsonb, p_orgs uuid[], p_starts date, p_ends date, p_grace int, p_reason text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_old jsonb;
  v_orgs uuid[];
  k text;
  l public.module_limits;
  v bigint;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  if not exists (select 1 from public.fr_organisations f where f.id = p_sponsor) then
    raise exception 'choose the sponsor from the funders register' using errcode = '22023';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 3 and 120 then
    raise exception 'name the deal (3 to 120 characters)' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if p_ends is null then
    raise exception 'a deal needs an end date' using errcode = '22023';
  end if;
  if p_starts is not null and p_starts > p_ends then
    raise exception 'the end date comes after the start' using errcode = '22023';
  end if;
  if p_grace is not null and p_grace not between 0 and 365 then
    raise exception 'a grace period is 0 to 365 days' using errcode = '22023';
  end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' or p_values = '{}'::jsonb then
    raise exception 'give the deal at least one allowance value' using errcode = '22023';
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
    if v <> (p_values ->> k)::numeric or v < l.floor or v > l.ceiling then
      raise exception 'the value must be from % to %', l.floor, l.ceiling using errcode = '22023';
    end if;
  end loop;
  select array_agg(distinct x) into v_orgs from unnest(p_orgs) x;
  if v_orgs is null or cardinality(v_orgs) not between 1 and 500 then
    raise exception 'name 1 to 500 schools or clubs' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_orgs) x
              where not exists (select 1 from public.organisations o where o.id = x
                                  and o.kind::text in ('school', 'club'))) then
    raise exception 'every organisation in a deal is a school or club' using errcode = '22023';
  end if;

  if v_id is not null then
    select to_jsonb(d) - 'set_by' - 'set_at' into v_old from public.allowance_deals d
     where d.id = v_id;
    if v_old is null then
      raise exception 'no such sponsor deal' using errcode = 'P0002';
    end if;
    update public.allowance_deals set sponsor_id = p_sponsor, name = btrim(p_name),
      limit_values = p_values, organisation_ids = v_orgs, starts_on = p_starts, ends_on = p_ends,
      grace_days = coalesce(p_grace, 30), reason = btrim(p_reason), set_by = auth.uid(),
      set_at = now()
     where id = v_id;
  else
    insert into public.allowance_deals (sponsor_id, name, limit_values, organisation_ids, starts_on,
      ends_on, grace_days, reason, set_by)
    values (p_sponsor, btrim(p_name), p_values, v_orgs, p_starts, p_ends, coalesce(p_grace, 30),
      btrim(p_reason), auth.uid())
    returning id into v_id;
  end if;

  delete from public.allowance_grants g where g.source = 'deal' and g.source_id = v_id;
  insert into public.allowance_grants (limit_id, organisation_id, value, starts_on, ends_on,
    grace_days, source, source_id)
  select e.key, o, (e.value #>> '{}')::bigint, p_starts, p_ends, coalesce(p_grace, 30), 'deal', v_id
    from jsonb_each(p_values) e cross join unnest(v_orgs) o;

  perform public.write_audit('allowances.deal', 'allowance_deals', v_old,
    (select to_jsonb(d) - 'set_by' - 'set_at' from public.allowance_deals d where d.id = v_id),
    btrim(p_reason));
  return v_id;
end
$$;
revoke all on function public.save_allowance_deal(uuid, uuid, text, jsonb, uuid[], date, date,
  int, text) from public, anon;
grant execute on function public.save_allowance_deal(uuid, uuid, text, jsonb, uuid[], date, date,
  int, text) to authenticated;

/** An owner ends a sponsor deal now, with a reason (audited): its grants go at once. */
create function public.end_allowance_deal(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_old jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select to_jsonb(d) - 'set_by' - 'set_at' into v_old from public.allowance_deals d
   where d.id = p_id;
  if v_old is null then
    raise exception 'no such sponsor deal' using errcode = 'P0002';
  end if;
  delete from public.allowance_grants g where g.source = 'deal' and g.source_id = p_id;
  delete from public.allowance_deals where id = p_id;
  perform public.write_audit('allowances.deal', 'allowance_deals', v_old, null, btrim(p_reason));
end
$$;
revoke all on function public.end_allowance_deal(uuid, text) from public, anon;
grant execute on function public.end_allowance_deal(uuid, text) to authenticated;

/** Sponsor deals for the back office (owners): the sponsor's name and the schools' names. */
create function public.allowance_deals_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees sponsor deals' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'deals', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name,
        'sponsor_id', d.sponsor_id, 'sponsor', f.name, 'values', d.limit_values,
        'organisations', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id,
             'name', o.name) order by o.name), '[]'::jsonb)
             from public.organisations o where o.id = any (d.organisation_ids)),
        'starts_on', d.starts_on, 'ends_on', d.ends_on, 'grace_days', d.grace_days,
        'reason', d.reason, 'set_at', d.set_at) order by d.ends_on desc, d.name)
      from public.allowance_deals d join public.fr_organisations f on f.id = d.sponsor_id),
      '[]'::jsonb),
    'sponsors', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
        order by f.name) from public.fr_organisations f
       where f.card <> 'rejected'), '[]'::jsonb));
end
$$;
revoke all on function public.allowance_deals_list() from public, anon;
grant execute on function public.allowance_deals_list() to authenticated;
