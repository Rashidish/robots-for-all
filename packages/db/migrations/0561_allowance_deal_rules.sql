-- Allowances AL-e2 (docs/specs/allowances.md AL-15, AL-13, AL-16): sponsor deals by a rule, for
-- example quintile 1 to 3 schools in one district, up to 20. Private class (back-office logic,
-- ADR-0029): only owners set them.
--   * A rule names any of: the kind (schools or clubs), quintiles (1 to 5), the province and the
--     district; and how many at most (1 to 500). Only verified schools and clubs match (never the
--     drafts site's samples).
--   * The rule picks its schools and clubs when the deal is saved, so a sponsor always knows which
--     ones it pays for: lowest quintile first, then the ones registered first. Saving the deal
--     again picks again, keeping the ones it already had first, so a school is never dropped just
--     because another joined. The picked list is the deal's schools and clubs (migration 0558),
--     with the same grants, dates, grace and audit.
--   * A preview shows how many match and the ones the rule would pick, before saving (AL-13).

alter table public.allowance_deals
  add column rule jsonb check (rule is null or jsonb_typeof(rule) = 'object'),
  add column rule_up_to int check (rule_up_to is null or rule_up_to between 1 and 500),
  add constraint allowance_deals_rule_shape check ((rule is null) = (rule_up_to is null));

/** The rule checked; raises the first problem in plain words. */
create function public.allowance_deal_rule_check(p_rule jsonb, p_up_to int) returns void
language plpgsql immutable
set search_path = ''
as $$
declare k text;
begin
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' or p_rule = '{}'::jsonb then
    raise exception 'give the rule at least one of kind, quintiles, province or district'
      using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_rule) loop
    if k not in ('kind', 'quintiles', 'province', 'district') then
      raise exception 'a rule names the kind, quintiles, province or district, not %', k
        using errcode = '22023';
    end if;
  end loop;
  if p_rule ? 'kind' and coalesce(p_rule ->> 'kind', '') not in ('school', 'club') then
    raise exception 'the kind is school or club' using errcode = '22023';
  end if;
  if p_rule ? 'quintiles' then
    if jsonb_typeof(p_rule -> 'quintiles') <> 'array'
       or jsonb_array_length(p_rule -> 'quintiles') = 0
       or exists (select 1 from jsonb_array_elements(p_rule -> 'quintiles') q
                   where jsonb_typeof(q) <> 'number' or q::text !~ '^[1-5]$') then
      raise exception 'quintiles are 1 to 5' using errcode = '22023';
    end if;
    if coalesce(p_rule ->> 'kind', 'school') <> 'school' then
      raise exception 'quintiles are for schools' using errcode = '22023';
    end if;
  end if;
  if p_rule ? 'province' and char_length(btrim(coalesce(p_rule ->> 'province', ''))) not between 2
      and 40 then
    raise exception 'name the province' using errcode = '22023';
  end if;
  if p_rule ? 'district' then
    if not p_rule ? 'province' then
      raise exception 'a district needs its province' using errcode = '22023';
    end if;
    if char_length(btrim(coalesce(p_rule ->> 'district', ''))) not between 2 and 60 then
      raise exception 'name the district (2 to 60 characters)' using errcode = '22023';
    end if;
  end if;
  if p_up_to is null or p_up_to not between 1 and 500 then
    raise exception 'a rule picks 1 to 500 schools or clubs' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.allowance_deal_rule_check(jsonb, int) from public, anon, authenticated;

/**
 * The schools and clubs a rule picks, in order (the ones in p_keep first, then lowest quintile,
 * then registered first), at most p_up_to; with how many match in all.
 */
create function public.allowance_deal_rule_pick(p_rule jsonb, p_up_to int, p_keep uuid[])
returns table (id uuid, name text, quintile int, matching int)
language sql stable security definer
set search_path = ''
as $$
  with m as (
    select o.id, o.name, o.quintile, o.created_at
      from public.organisations o
     where o.kind::text in ('school', 'club')
       and o.verified_at is not null and not o.sample
       and (not p_rule ? 'kind' or o.kind::text = p_rule ->> 'kind')
       and (not p_rule ? 'quintiles' or (o.kind::text = 'school' and o.quintile in
             (select q::int from jsonb_array_elements_text(p_rule -> 'quintiles') q)))
       and (not p_rule ? 'province'
            or lower(btrim(o.province)) = lower(btrim(p_rule ->> 'province')))
       and (not p_rule ? 'district'
            or lower(btrim(o.district)) = lower(btrim(p_rule ->> 'district')))
  )
  select m.id, m.name, m.quintile, (select count(*)::int from m)
    from m
   order by (m.id = any (coalesce(p_keep, '{}'))) desc, m.quintile nulls last, m.created_at, m.name
   limit p_up_to
$$;
revoke all on function public.allowance_deal_rule_pick(jsonb, int, uuid[])
  from public, anon, authenticated;

/** Before a deal by a rule is saved (AL-13): how many match, and the ones it would pick. */
create function public.allowance_deal_rule_preview(p_id uuid, p_rule jsonb, p_up_to int)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_keep uuid[];
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees sponsor deals' using errcode = '42501';
  end if;
  perform public.allowance_deal_rule_check(p_rule, p_up_to);
  select d.organisation_ids into v_keep from public.allowance_deals d where d.id = p_id;
  return jsonb_build_object(
    'matching', coalesce((select max(p.matching) from public.allowance_deal_rule_pick(p_rule,
      p_up_to, v_keep) p), 0),
    'picked', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
      'quintile', p.quintile)) from public.allowance_deal_rule_pick(p_rule, p_up_to, v_keep) p),
      '[]'::jsonb));
end
$$;
revoke all on function public.allowance_deal_rule_preview(uuid, jsonb, int) from public, anon;
grant execute on function public.allowance_deal_rule_preview(uuid, jsonb, int) to authenticated;

/**
 * An owner saves a sponsor deal by a rule (new when p_id is null): the rule picks the schools and
 * clubs now, then the deal is saved as save_allowance_deal saves it (checks, grants, audit), and
 * the rule is kept on it, audited too. Returns the deal's id.
 */
create function public.save_allowance_deal_by_rule(p_id uuid, p_sponsor uuid, p_name text,
  p_values jsonb, p_rule jsonb, p_up_to int, p_starts date, p_ends date, p_grace int,
  p_reason text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_keep uuid[];
  v_orgs uuid[];
  v_old jsonb;
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  perform public.allowance_deal_rule_check(p_rule, p_up_to);
  select d.organisation_ids, case when d.rule is null then null
           else jsonb_build_object('rule', d.rule, 'up_to', d.rule_up_to) end
    into v_keep, v_old from public.allowance_deals d where d.id = p_id;
  select array_agg(p.id) into v_orgs from public.allowance_deal_rule_pick(p_rule, p_up_to, v_keep) p;
  if v_orgs is null then
    raise exception 'no verified school or club matches the rule' using errcode = '22023';
  end if;
  perform set_config('rfa.allowance_rule_save', 'on', true);
  v_id := public.save_allowance_deal(p_id, p_sponsor, p_name, p_values, v_orgs, p_starts, p_ends,
    p_grace, p_reason);
  update public.allowance_deals set rule = p_rule, rule_up_to = p_up_to where id = v_id;
  perform set_config('rfa.allowance_rule_save', 'off', true);
  perform public.write_audit('allowances.deal_rule', 'allowance_deals', v_old,
    jsonb_build_object('id', v_id, 'rule', p_rule, 'up_to', p_up_to), btrim(p_reason));
  return v_id;
end
$$;
revoke all on function public.save_allowance_deal_by_rule(uuid, uuid, text, jsonb, jsonb, int,
  date, date, int, text) from public, anon;
grant execute on function public.save_allowance_deal_by_rule(uuid, uuid, text, jsonb, jsonb, int,
  date, date, int, text) to authenticated;

/** A deal saved again by its named schools and clubs (save_allowance_deal) is no longer by a rule. */
create function public.allowance_deals_rule_cleared() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.rule is not null and new.rule is not distinct from old.rule
     and coalesce(current_setting('rfa.allowance_rule_save', true), '') <> 'on' then
    new.rule := null;
    new.rule_up_to := null;
  end if;
  return new;
end
$$;
revoke all on function public.allowance_deals_rule_cleared() from public, anon, authenticated;
create trigger allowance_deals_rule_cleared before update on public.allowance_deals
  for each row execute function public.allowance_deals_rule_cleared();

/** Sponsor deals for the back office (owners), now with each deal's rule. */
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
        'rule', d.rule, 'rule_up_to', d.rule_up_to,
        'starts_on', d.starts_on, 'ends_on', d.ends_on, 'grace_days', d.grace_days,
        'reason', d.reason, 'set_at', d.set_at) order by d.ends_on desc, d.name)
      from public.allowance_deals d join public.fr_organisations f on f.id = d.sponsor_id),
      '[]'::jsonb),
    'sponsors', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
        order by f.name) from public.fr_organisations f
       where f.card <> 'rejected'), '[]'::jsonb));
end
$$;
