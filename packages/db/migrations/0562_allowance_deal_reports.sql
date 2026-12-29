-- Allowances AL-e3 (docs/specs/allowances.md AL-15): the impact report for a sponsor deal's
-- schools and clubs. Private class (back-office logic and reports, ADR-0029).
--   * A deal gets a report scope (impact reporting IR-4, migration 0040) named after it, holding
--     its schools and clubs, so the report builder makes the sponsor's report with every rule it
--     already has: counts only, groups below the minimum size (10 or more) shown as "fewer than",
--     no learner named, and splits that would narrow to a few people refused.
--   * The scope follows the deal: when its schools and clubs or its name change (a save, or free
--     places filled), the scope changes too. Ending a deal keeps the scope, so the final report
--     can still be made.
--   * Owners make it (deals are theirs); making or changing it is audited as a report scope is.

alter table public.allowance_deals
  add column report_scope_id uuid references public.report_scopes (id) on delete set null;

/** The scope's name for a deal: "Sponsor deal: <name>", at most 80 characters, kept unique. */
create function public.allowance_deal_scope_name(p_deal uuid, p_name text) returns text
language sql immutable
set search_path = ''
as $$
  select left('Sponsor deal: ' || btrim(p_name), 71) || ' ' || left(p_deal::text, 8)
$$;
revoke all on function public.allowance_deal_scope_name(uuid, text) from public, anon, authenticated;

/**
 * An owner makes (or brings up to date) the report scope for a sponsor deal and gets its id, to
 * open the report builder with it (AL-15).
 */
create function public.allowance_deal_report_scope(p_id uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.allowance_deals;
  v_scope uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner makes a sponsor deal''s report' using errcode = '42501';
  end if;
  select * into d from public.allowance_deals where id = p_id;
  if d.id is null then
    raise exception 'no such sponsor deal' using errcode = 'P0002';
  end if;
  -- A new scope the first time, or if the old one was deleted in the report builder.
  v_scope := public.save_report_scope(
    (select s.id from public.report_scopes s where s.id = d.report_scope_id),
    public.allowance_deal_scope_name(d.id, d.name), d.organisation_ids);
  update public.allowance_deals set report_scope_id = v_scope where id = p_id;
  return v_scope;
end
$$;
revoke all on function public.allowance_deal_report_scope(uuid) from public, anon;
grant execute on function public.allowance_deal_report_scope(uuid) to authenticated;

/** A deal's scope follows its schools, clubs and name. */
create function public.allowance_deals_scope_follow() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.report_scope_id is not null
     and (new.organisation_ids is distinct from old.organisation_ids
          or new.name is distinct from old.name) then
    update public.report_scopes
       set name = public.allowance_deal_scope_name(new.id, new.name),
           organisation_ids = new.organisation_ids, updated_at = now()
     where id = new.report_scope_id;
  end if;
  return null;
end
$$;
revoke all on function public.allowance_deals_scope_follow() from public, anon, authenticated;
create trigger allowance_deals_scope_follow after update on public.allowance_deals
  for each row execute function public.allowance_deals_scope_follow();

/** Sponsor deals for the back office (owners), with each deal's report scope. */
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
        'report_scope_id', d.report_scope_id,
        'starts_on', d.starts_on, 'ends_on', d.ends_on, 'grace_days', d.grace_days,
        'reason', d.reason, 'set_at', d.set_at) order by d.ends_on desc, d.name)
      from public.allowance_deals d join public.fr_organisations f on f.id = d.sponsor_id),
      '[]'::jsonb),
    'sponsors', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
        order by f.name) from public.fr_organisations f
       where f.card <> 'rejected'), '[]'::jsonb));
end
$$;
