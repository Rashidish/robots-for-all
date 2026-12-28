-- Modules MOD-g4bf and MOD-g4bg (docs/specs/modules.md §5.8, AI drafting (foundations)): drafts
-- per month and rand per month. A foundation's AI drafting (FO-f, migration 0171) already stops at
-- the day and month caps an owner sets on its licence (FO-29). Both are now also limits in the
-- register, set from Modules → Limits for the platform, a kind of organisation or one foundation:
--   * ai_drafting.drafts_per_month, 0 to 2 000 (the licence cap's own ceiling), default 2 000;
--   * ai_drafting.rand_per_month, in cents, 0 to 10 000 000 (R100 000), default 10 000 000;
--   so nothing changes today.
--   * Counted as the licence caps already are: the foundation's drafts asked for this month (not
--     those failed because the switch went off), and what they cost.
--   * The tightest of the licence's month cap and drafts_per_month applies, and the usage the
--     console shows gives that number. Past either limit, asking for one more draft is refused in
--     plain words (MOD-26); drafts already asked for or made stay, and nothing is deleted. A draft's
--     cost is known only once it is made, so the rand limit stops the next ask, not a draft already
--     waiting.
--   * The day cap and the helper's monthly budget for the whole platform stay as they are.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('ai_drafting.drafts_per_month', 'ai_drafting', null, 'quota', 'count', 'organisation',
     'month', 'max', 2000, 0, 2000, false, array['platform', 'kind', 'organisation'],
     'ask_foundation_draft (0171)'),
    ('ai_drafting.rand_per_month', 'ai_drafting', null, 'quota', 'cents', 'organisation',
     'month', 'max', 10000000, 0, 10000000, false, array['platform', 'kind', 'organisation'],
     'ask_foundation_draft (0171)');

/** The month cap in use for a foundation (MOD-g4bf): the tightest of its licence and the limit. */
create function public.foundation_draft_month_cap(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(l.draft_month_cap::bigint, 2000, greatest(0,
           public.module_limit_value('ai_drafting.drafts_per_month', p_org)))::int
    from public.foundation_licences l
   where l.organisation_id = p_org
$$;
revoke all on function public.foundation_draft_month_cap(uuid) from public, anon, authenticated;

/** Ask for a draft (FO-27): editors and the admin, with the switch on and within the caps. */
create or replace function public.ask_foundation_draft(p_org uuid, p_phase int, p_grades int[],
  p_topic text, p_parts text, p_minutes int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_caps record;
  v_used record;
  v_rand bigint;
begin
  perform public.foundation_editor_check(p_org);
  if not public.foundation_switch_on(p_org, 'ai_drafting') then
    raise exception 'AI drafting isn''t part of your licence' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(p_grades) g where g < 1 or g > 12) then
    raise exception 'grades are 1 to 12' using errcode = '22023';
  end if;
  select l.draft_day_cap, public.foundation_draft_month_cap(p_org) as month_cap into v_caps
    from public.foundation_licences l where l.organisation_id = p_org;
  select * into v_used from public.foundation_draft_counts(p_org);
  if v_used.today >= v_caps.draft_day_cap then
    raise exception 'today''s AI drafts are used up; try again tomorrow' using errcode = 'P0001';
  end if;
  if v_used.month >= v_caps.month_cap then
    raise exception 'this month''s AI drafts are used up' using errcode = 'P0001';
  end if;
  -- MOD-g4bg: what this month's drafts have cost so far.
  v_rand := least(10000000, greatest(0,
    public.module_limit_value('ai_drafting.rand_per_month', p_org)));
  if v_used.month_cents >= v_rand then
    raise exception 'this month''s AI drafting budget is used up' using errcode = 'P0001';
  end if;
  insert into public.foundation_drafts (organisation_id, phase, grades, topic, parts, minutes)
    values (p_org, p_phase, p_grades, btrim(p_topic), btrim(coalesce(p_parts, '')), p_minutes)
    returning id into v_id;
  -- The audit keeps that a draft was asked for, not its words.
  perform public.write_audit('foundation.draft_asked', 'foundation:' || p_org, null,
    jsonb_build_object('draft', v_id, 'phase', p_phase), null);
  return v_id;
end $$;

/** Usage against the caps, and cost (FO-29): the month cap in use (MOD-g4bf). */
create or replace function public.foundation_drafting_usage(p_org uuid)
returns table (day_cap smallint, month_cap smallint, today int, month int, month_cents int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_editor_check(p_org);
  return query
    select l.draft_day_cap, public.foundation_draft_month_cap(p_org)::smallint, c.today, c.month,
           c.month_cents
      from public.foundation_licences l, public.foundation_draft_counts(p_org) c
     where l.organisation_id = p_org;
end $$;
