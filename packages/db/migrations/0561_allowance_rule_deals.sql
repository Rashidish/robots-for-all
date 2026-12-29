-- Allowances AL-e2 (docs/specs/allowances.md AL-15, AL-16): sponsor deals by a rule, for example
-- quintile 1 to 3 schools in one district, up to 20. Private class (back-office logic, ADR-0029).
--   * A deal names its schools and clubs (AL-e1, migration 0558) or gives a rule and a number of
--     places: the kind (school or club), the school type, quintiles, the province and district.
--   * The places go to verified schools and clubs that match, first verified first. Once in, a
--     school or club keeps its place for the deal's dates (a sponsored class never shrinks because
--     another school joined); a free place is filled when the deal is saved again or an owner
--     fills its free places. Changing the rule keeps only the members that still match it.
--   * The members are kept in organisation_ids, so grants, the check and the list work as before.
--   * Every save and fill is audited with the old and new deal and a reason (AL-16).

alter table public.allowance_deals
  add column rule jsonb check (rule is null or jsonb_typeof(rule) = 'object'),
  add column places int check (places is null or places between 1 and 500),
  add constraint allowance_deals_rule_places check ((rule is null) = (places is null));

/** A deal's rule, checked: kind, school_type, quintiles, province, district (with a province). */
create function public.allowance_rule_problem(p_rule jsonb) returns text
language plpgsql immutable
set search_path = ''
as $$
declare k text;
begin
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' or p_rule = '{}'::jsonb then
    return 'give the rule at least one part';
  end if;
  for k in select jsonb_object_keys(p_rule) loop
    if k <> all (array['kind', 'school_type', 'quintiles', 'province', 'district']) then
      return 'not part of a rule: ' || k;
    end if;
  end loop;
  if p_rule ? 'kind' and coalesce(p_rule ->> 'kind', '') not in ('school', 'club') then
    return 'a rule''s kind is school or club';
  end if;
  if p_rule ? 'school_type'
     and coalesce(p_rule ->> 'school_type', '') not in ('no_fee', 'fee_paying') then
    return 'a school type is no_fee or fee_paying';
  end if;
  if p_rule ? 'quintiles' and (jsonb_typeof(p_rule -> 'quintiles') <> 'array'
     or jsonb_array_length(p_rule -> 'quintiles') = 0
     or exists (select 1 from jsonb_array_elements(p_rule -> 'quintiles') q
                 where jsonb_typeof(q) <> 'number' or q::text not in ('1', '2', '3', '4', '5')))
  then
    return 'quintiles are 1 to 5';
  end if;
  if (p_rule ? 'school_type' or p_rule ? 'quintiles') and p_rule ->> 'kind' = 'club' then
    return 'school types and quintiles are for schools';
  end if;
  if p_rule ? 'province' and char_length(btrim(coalesce(p_rule ->> 'province', ''))) < 2 then
    return 'name the province';
  end if;
  if p_rule ? 'district' and (not p_rule ? 'province'
     or char_length(btrim(coalesce(p_rule ->> 'district', ''))) < 2) then
    return 'a district comes with its province';
  end if;
  return null;
end
$$;
revoke all on function public.allowance_rule_problem(jsonb) from public, anon, authenticated;

/** Does a verified school or club match a deal's rule? */
create function public.allowance_rule_matches(p_rule jsonb, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organisations o
     where o.id = p_org and o.verified_at is not null
       and o.kind::text in ('school', 'club')
       and (not p_rule ? 'kind' or o.kind::text = p_rule ->> 'kind')
       and (not (p_rule ? 'school_type' or p_rule ? 'quintiles') or o.kind::text = 'school')
       and (not p_rule ? 'school_type' or (o.quintile is not null
            and p_rule ->> 'school_type' = case when o.quintile <= 3 then 'no_fee'
                                                else 'fee_paying' end))
       and (not p_rule ? 'quintiles' or (o.quintile is not null and o.quintile::text in
            (select q #>> '{}' from jsonb_array_elements(p_rule -> 'quintiles') q)))
       and (not p_rule ? 'province'
            or lower(btrim(o.province)) = lower(btrim(p_rule ->> 'province')))
       and (not p_rule ? 'district'
            or lower(btrim(o.district)) = lower(btrim(p_rule ->> 'district'))))
$$;
revoke all on function public.allowance_rule_matches(jsonb, uuid) from public, anon, authenticated;

/**
 * The members for a rule deal: the ones kept (in order), then matching verified schools and
 * clubs, first verified first, up to the places.
 */
create function public.allowance_rule_members(p_rule jsonb, p_places int, p_keep uuid[])
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.id order by x.n, x.verified_at, x.id), '{}')
    from (
      select m.id, m.n, m.verified_at from (
        select o.id, case when o.id = any (coalesce(p_keep, '{}')) then 0 else 1 end as n,
               o.verified_at
          from public.organisations o
         where o.id = any (coalesce(p_keep, '{}'))
            or public.allowance_rule_matches(p_rule, o.id)
      ) m
      order by m.n, m.verified_at, m.id
      limit p_places
    ) x
$$;
revoke all on function public.allowance_rule_members(jsonb, int, uuid[])
  from public, anon, authenticated;

drop function public.save_allowance_deal(uuid, uuid, text, jsonb, uuid[], date, date, int, text);

/**
 * An owner saves a sponsor deal (new when p_id is null): the sponsor, a name, the values as
 * {"accounts.learners_per_class": 80, ...}, either the schools and clubs (p_orgs) or a rule and
 * its places (p_rule, p_places), the dates and grace, and a reason. Returns the deal's id.
 */
create function public.save_allowance_deal(p_id uuid, p_sponsor uuid, p_name text,
  p_values jsonb, p_orgs uuid[], p_starts date, p_ends date, p_grace int, p_reason text,
  p_rule jsonb default null, p_places int default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_old jsonb;
  v_old_d public.allowance_deals;
  v_orgs uuid[];
  v_problem text;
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

  if v_id is not null then
    select * into v_old_d from public.allowance_deals d where d.id = v_id;
    if v_old_d.id is null then
      raise exception 'no such sponsor deal' using errcode = 'P0002';
    end if;
    v_old := to_jsonb(v_old_d) - 'set_by' - 'set_at';
  end if;

  if p_rule is not null or p_places is not null then
    if p_orgs is not null and cardinality(p_orgs) > 0 then
      raise exception 'a deal names its schools and clubs or gives a rule, not both'
        using errcode = '22023';
    end if;
    v_problem := public.allowance_rule_problem(p_rule);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '22023';
    end if;
    if p_places is null or p_places not between 1 and 500 then
      raise exception 'a rule deal has 1 to 500 places' using errcode = '22023';
    end if;
    -- Members kept: those already in that still match the (perhaps changed) rule.
    v_orgs := public.allowance_rule_members(p_rule, p_places,
      array(select x from unnest(coalesce(v_old_d.organisation_ids, '{}')) x
             where public.allowance_rule_matches(p_rule, x)));
    if cardinality(v_orgs) = 0 then
      raise exception 'no verified school or club matches that rule yet' using errcode = '22023';
    end if;
  else
    select array_agg(distinct x) into v_orgs from unnest(p_orgs) x;
    if v_orgs is null or cardinality(v_orgs) not between 1 and 500 then
      raise exception 'name 1 to 500 schools or clubs' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_orgs) x
                where not exists (select 1 from public.organisations o where o.id = x
                                    and o.kind::text in ('school', 'club'))) then
      raise exception 'every organisation in a deal is a school or club' using errcode = '22023';
    end if;
  end if;

  if v_id is not null then
    update public.allowance_deals set sponsor_id = p_sponsor, name = btrim(p_name),
      limit_values = p_values, organisation_ids = v_orgs, rule = p_rule, places = p_places,
      starts_on = p_starts, ends_on = p_ends, grace_days = coalesce(p_grace, 30),
      reason = btrim(p_reason), set_by = auth.uid(), set_at = now()
     where id = v_id;
  else
    insert into public.allowance_deals (sponsor_id, name, limit_values, organisation_ids, rule,
      places, starts_on, ends_on, grace_days, reason, set_by)
    values (p_sponsor, btrim(p_name), p_values, v_orgs, p_rule, p_places, p_starts, p_ends,
      coalesce(p_grace, 30), btrim(p_reason), auth.uid())
    returning id into v_id;
  end if;

  perform public.allowance_deal_grants(v_id);
  perform public.write_audit('allowances.deal', 'allowance_deals', v_old,
    (select to_jsonb(d) - 'set_by' - 'set_at' from public.allowance_deals d where d.id = v_id),
    btrim(p_reason));
  return v_id;
end
$$;

/** Write a deal's grants again from its members, values and dates. */
create function public.allowance_deal_grants(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  delete from public.allowance_grants g where g.source = 'deal' and g.source_id = p_id;
  insert into public.allowance_grants (limit_id, organisation_id, value, starts_on, ends_on,
    grace_days, source, source_id)
  select e.key, o, (e.value #>> '{}')::bigint, d.starts_on, d.ends_on, d.grace_days, 'deal', d.id
    from public.allowance_deals d
    cross join jsonb_each(d.limit_values) e
    cross join unnest(d.organisation_ids) o
   where d.id = p_id;
$$;
revoke all on function public.allowance_deal_grants(uuid) from public, anon, authenticated;

revoke all on function public.save_allowance_deal(uuid, uuid, text, jsonb, uuid[], date, date,
  int, text, jsonb, int) from public, anon;
grant execute on function public.save_allowance_deal(uuid, uuid, text, jsonb, uuid[], date, date,
  int, text, jsonb, int) to authenticated;

/**
 * An owner fills a rule deal's free places, with a reason (audited): every member keeps its
 * place, then matching verified schools and clubs join, first verified first. Returns how many
 * joined.
 */
create function public.fill_allowance_deal(p_id uuid, p_reason text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.allowance_deals;
  v_orgs uuid[];
  v_joined int;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select * into d from public.allowance_deals where id = p_id;
  if d.id is null then
    raise exception 'no such sponsor deal' using errcode = 'P0002';
  end if;
  if d.rule is null then
    raise exception 'only a deal by a rule has places to fill' using errcode = '22023';
  end if;
  v_orgs := public.allowance_rule_members(d.rule, greatest(d.places, cardinality(d.organisation_ids)),
    d.organisation_ids);
  v_joined := cardinality(v_orgs) - cardinality(d.organisation_ids);
  if v_joined = 0 then return 0; end if;
  update public.allowance_deals set organisation_ids = v_orgs where id = p_id;
  perform public.allowance_deal_grants(p_id);
  perform public.write_audit('allowances.deal', 'allowance_deals',
    to_jsonb(d) - 'set_by' - 'set_at',
    (select to_jsonb(x) - 'set_by' - 'set_at' from public.allowance_deals x where x.id = p_id),
    btrim(p_reason));
  return v_joined;
end
$$;
revoke all on function public.fill_allowance_deal(uuid, text) from public, anon;
grant execute on function public.fill_allowance_deal(uuid, text) to authenticated;

/** Sponsor deals for the back office (owners), with a rule deal's rule, places and waiting list. */
create or replace function public.allowance_deals_list() returns jsonb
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
        'rule', d.rule, 'places', d.places,
        'waiting', case when d.rule is null then 0 else
             (select count(*)::int from public.organisations o
               where not (o.id = any (d.organisation_ids))
                 and public.allowance_rule_matches(d.rule, o.id)) end,
        'starts_on', d.starts_on, 'ends_on', d.ends_on, 'grace_days', d.grace_days,
        'reason', d.reason, 'set_at', d.set_at) order by d.ends_on desc, d.name)
      from public.allowance_deals d join public.fr_organisations f on f.id = d.sponsor_id),
      '[]'::jsonb),
    'sponsors', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
        order by f.name) from public.fr_organisations f
       where f.card <> 'rejected'), '[]'::jsonb));
end
$$;
