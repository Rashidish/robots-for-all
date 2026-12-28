-- Allowances AL-e2 (docs/specs/allowances.md AL-15, AL-16): sponsor deals by a rule, for example
-- quintile 1 to 3 schools in one district, up to 20. Private class (back-office logic, ADR-0029),
-- like migration 0558: only owners set them.
--   * A rule names any of: the kind (school or club), the school type (no-fee or fee-paying) or
--     the quintiles, the province and the district, and always how many at most (1 to 500).
--   * The rule is worked out when the deal is saved: verified schools and clubs that match, the
--     first to join first, up to the most. The deal keeps that list (its grants, migration 0557),
--     so a school never gains or loses a sponsor's allowance without a person saving it. *Recheck*
--     works the rule out again: schools already in the deal stay first while they still match, so
--     a recheck only fills empty places and drops schools that no longer match.
--   * Saving a deal by names (save_allowance_deal) clears its rule; the rule is in the audit log
--     with the deal (AL-16).

alter table public.allowance_deals
  add column rule jsonb check (rule is null or jsonb_typeof(rule) = 'object');

/**
 * The rule checked and put in one shape: {"kind", "school_type", "quintiles", "province",
 * "district", "max"} (null where not given). Raises on a rule the deal can't use.
 */
create function public.allowance_rule_clean(p_rule jsonb) returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  v_kind text;
  v_type text;
  v_q int[];
  v_province text;
  v_district text;
  v_max int;
begin
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' then
    raise exception 'give the rule' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_rule) k
              where k not in ('kind', 'school_type', 'quintiles', 'province', 'district', 'max')) then
    raise exception 'a rule names kind, school type, quintiles, province, district and the most'
      using errcode = '22023';
  end if;
  v_kind := nullif(btrim(coalesce(p_rule ->> 'kind', '')), '');
  if v_kind is not null and v_kind not in ('school', 'club') then
    raise exception 'the kind is school or club' using errcode = '22023';
  end if;
  v_type := nullif(btrim(coalesce(p_rule ->> 'school_type', '')), '');
  if v_type is not null and v_type not in ('no_fee', 'fee_paying') then
    raise exception 'the school type is no-fee or fee-paying' using errcode = '22023';
  end if;
  if p_rule ? 'quintiles' and jsonb_typeof(p_rule -> 'quintiles') not in ('array', 'null') then
    raise exception 'quintiles are a list from 1 to 5' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rule -> 'quintiles') = 'array' then
    if exists (select 1 from jsonb_array_elements(p_rule -> 'quintiles') e
                where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[1-5]$') then
      raise exception 'quintiles are a list from 1 to 5' using errcode = '22023';
    end if;
    select array_agg(distinct (e #>> '{}')::int order by (e #>> '{}')::int) into v_q
      from jsonb_array_elements(p_rule -> 'quintiles') e;
  end if;
  if v_type is not null and v_q is not null then
    raise exception 'choose a school type or quintiles, not both' using errcode = '22023';
  end if;
  if (v_type is not null or v_q is not null) then
    if v_kind = 'club' then
      raise exception 'school types and quintiles are for schools' using errcode = '22023';
    end if;
    v_kind := 'school';
  end if;
  v_province := nullif(btrim(coalesce(p_rule ->> 'province', '')), '');
  if v_province is not null and char_length(v_province) not between 2 and 40 then
    raise exception 'a province is 2 to 40 characters' using errcode = '22023';
  end if;
  v_district := nullif(btrim(coalesce(p_rule ->> 'district', '')), '');
  if v_district is not null and char_length(v_district) not between 2 and 60 then
    raise exception 'a district is 2 to 60 characters' using errcode = '22023';
  end if;
  if v_district is not null and v_province is null then
    raise exception 'name the district''s province too' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_rule -> 'max'), '') <> 'number'
     or (p_rule ->> 'max') !~ '^[0-9]{1,3}$'
     or (p_rule ->> 'max')::int not between 1 and 500 then
    raise exception 'say how many at most (1 to 500)' using errcode = '22023';
  end if;
  v_max := (p_rule ->> 'max')::int;
  if v_kind is null and v_province is null then
    raise exception 'a rule names at least a kind, a school type, quintiles or a province'
      using errcode = '22023';
  end if;
  return jsonb_build_object('kind', v_kind, 'school_type', v_type, 'quintiles', to_jsonb(v_q),
    'province', v_province, 'district', v_district, 'max', v_max);
end
$$;
revoke all on function public.allowance_rule_clean(jsonb) from public, anon, authenticated;

/**
 * The verified schools and clubs a clean rule matches, in the order they get places: those in
 * p_keep first (already in the deal), then the first to join. All of them; the caller takes the
 * most the rule allows.
 */
create function public.allowance_rule_matches(p_rule jsonb, p_keep uuid[])
returns table (id uuid, name text)
language sql stable
set search_path = ''
as $$
  select o.id, o.name from public.organisations o
   where o.kind::text in ('school', 'club')
     and o.verified_at is not null
     and (p_rule ->> 'kind' is null or o.kind::text = p_rule ->> 'kind')
     and (p_rule ->> 'school_type' is null
          or (o.quintile is not null
              and p_rule ->> 'school_type' = case when o.quintile <= 3 then 'no_fee'
                                                 else 'fee_paying' end))
     and (jsonb_typeof(p_rule -> 'quintiles') is distinct from 'array'
          or o.quintile in (select (e #>> '{}')::int
                              from jsonb_array_elements(p_rule -> 'quintiles') e))
     and (p_rule ->> 'province' is null
          or lower(btrim(o.province)) = lower(p_rule ->> 'province'))
     and (p_rule ->> 'district' is null
          or lower(btrim(o.district)) = lower(p_rule ->> 'district'))
   order by (o.id = any (coalesce(p_keep, '{}'::uuid[]))) desc, o.created_at, o.id
$$;
revoke all on function public.allowance_rule_matches(jsonb, uuid[]) from public, anon,
  authenticated;

/**
 * An owner previews a rule before saving (p_id: the deal being changed, or null): how many match,
 * the schools and clubs that would get places (in order) and how many match beyond the most.
 */
create function public.allowance_rule_preview(p_rule jsonb, p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
  v_keep uuid[];
  v_count int;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  v_rule := public.allowance_rule_clean(p_rule);
  select d.organisation_ids into v_keep from public.allowance_deals d where d.id = p_id;
  select count(*) into v_count from public.allowance_rule_matches(v_rule, v_keep);
  return jsonb_build_object('rule', v_rule, 'matched', v_count,
    'chosen', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name))
        from (select * from public.allowance_rule_matches(v_rule, v_keep)
               limit (v_rule ->> 'max')::int) m), '[]'::jsonb),
    'beyond', greatest(v_count - (v_rule ->> 'max')::int, 0));
end
$$;
revoke all on function public.allowance_rule_preview(jsonb, uuid) from public, anon;
grant execute on function public.allowance_rule_preview(jsonb, uuid) to authenticated;

-- The rule a deal is being saved with: set only by save_allowance_rule_deal for its own call to
-- save_allowance_deal, so a deal saved by names has no rule.
create function public.allowance_deals_rule() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.rule := nullif(current_setting('rfa.allowance_deal_rule', true), '')::jsonb;
  return new;
end
$$;
create trigger allowance_deals_rule before insert or update on public.allowance_deals
  for each row execute function public.allowance_deals_rule();

/**
 * An owner saves a sponsor deal by a rule (new when p_id is null). The rule is worked out now
 * (allowance_rule_matches, up to its most); at least one school or club must match. Returns the
 * deal's id. Checks, grants and the audit as save_allowance_deal (migration 0558).
 */
create function public.save_allowance_rule_deal(p_id uuid, p_sponsor uuid, p_name text,
  p_values jsonb, p_rule jsonb, p_starts date, p_ends date, p_grace int, p_reason text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
  v_keep uuid[];
  v_orgs uuid[];
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  v_rule := public.allowance_rule_clean(p_rule);
  if p_id is not null then
    select d.organisation_ids into v_keep from public.allowance_deals d where d.id = p_id;
    if v_keep is null then
      raise exception 'no such sponsor deal' using errcode = 'P0002';
    end if;
  end if;
  select array_agg(m.id) into v_orgs
    from (select * from public.allowance_rule_matches(v_rule, v_keep)
           limit (v_rule ->> 'max')::int) m;
  if v_orgs is null then
    raise exception 'no verified school or club matches the rule' using errcode = '22023';
  end if;
  perform set_config('rfa.allowance_deal_rule', v_rule::text, true);
  v_id := public.save_allowance_deal(p_id, p_sponsor, p_name, p_values, v_orgs, p_starts, p_ends,
    p_grace, p_reason);
  perform set_config('rfa.allowance_deal_rule', '', true);
  return v_id;
end
$$;
revoke all on function public.save_allowance_rule_deal(uuid, uuid, text, jsonb, jsonb, date,
  date, int, text) from public, anon;
grant execute on function public.save_allowance_rule_deal(uuid, uuid, text, jsonb, jsonb, date,
  date, int, text) to authenticated;

/** An owner works a rule deal's rule out again now, with a reason (audited). */
create function public.recheck_allowance_rule_deal(p_id uuid, p_reason text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare d public.allowance_deals;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets sponsor deals' using errcode = '42501';
  end if;
  select * into d from public.allowance_deals where id = p_id;
  if d.id is null then
    raise exception 'no such sponsor deal' using errcode = 'P0002';
  end if;
  if d.rule is null then
    raise exception 'this deal names its schools and clubs; it has no rule' using errcode = '22023';
  end if;
  return public.save_allowance_rule_deal(d.id, d.sponsor_id, d.name, d.limit_values, d.rule,
    d.starts_on, d.ends_on, d.grace_days, p_reason);
end
$$;
revoke all on function public.recheck_allowance_rule_deal(uuid, text) from public, anon;
grant execute on function public.recheck_allowance_rule_deal(uuid, text) to authenticated;

/** Sponsor deals for the back office (owners), now with each deal's rule (null: named). */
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
        'rule', d.rule, 'report_scope_id', d.report_scope_id,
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

-- Allowances AL-e3 (AL-15): the sponsor's impact report. Every deal keeps a report scope (the
-- report builder's named group of schools and clubs, impact reporting §6, migration 0040) in step
-- with its schools and clubs, so the report for those schools runs in Reports from the deal, with
-- every cell under the minimum group size hidden as in any report. The scope stays when the deal
-- ends, for the sponsor's last report. Sending the report is a person's step.

alter table public.allowance_deals
  add column report_scope_id uuid references public.report_scopes (id) on delete set null;

-- Replaces the rule trigger above with one that also keeps the deal's report scope.
create or replace function public.allowance_deals_rule() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_name text;
begin
  new.rule := nullif(current_setting('rfa.allowance_deal_rule', true), '')::jsonb;
  v_name := left('Sponsor deal: ' || btrim(new.name), 69) || ' · ' || left(new.id::text, 8);
  if new.report_scope_id is not null then
    update public.report_scopes set name = v_name, organisation_ids = new.organisation_ids,
      updated_at = now()
     where id = new.report_scope_id;
    if not found then new.report_scope_id := null; end if;
  end if;
  if new.report_scope_id is null then
    insert into public.report_scopes (name, organisation_ids, created_by)
    values (v_name, new.organisation_ids, auth.uid())
    on conflict (name) do update set organisation_ids = excluded.organisation_ids,
      updated_at = now()
    returning id into new.report_scope_id;
  end if;
  return new;
end
$$;
revoke all on function public.allowance_deals_rule() from public, anon, authenticated;

-- Deals saved before this migration get their scope now (none has a rule yet).
update public.allowance_deals set report_scope_id = report_scope_id;
