-- Modules MOD-g4bd (docs/specs/modules.md §5.8, Formal assessment): AI moderations per term.
-- The AI first moderator (assessment ASM-8c1, migration 0230) stops handing work to the helper
-- once a school reaches the owner's daily or term cap (ai_moderation_settings), and while those
-- are empty there is no cap. AI moderations per term is now also a limit in the register, set
-- from Modules → Limits for the platform, a kind of organisation or one school:
--   * ai_moderator.moderations_per_term, 0 to 100 000, default 100 000, so nothing changes today.
--   * Counted as before: the school's AI task reviews and marking views (and runs handed out) in
--     this term (the calendar quarter, as term_of), tasks and learners together.
--   * The tightest of the owner's term cap and the limit applies; the daily cap stays as it is.
--     Past it, the AI step waits and moderation carries on with people only (H-5); 0 hands
--     nothing to the AI for that school. Nothing already moderated is touched or deleted.
--   * Limits gain the window 'term' (packages/modules LimitDef.window).

alter table public.module_limits drop constraint module_limits_win_check;
alter table public.module_limits add constraint module_limits_win_check
  check (win in ('minute', 'hour', 'day', 'week', 'month', 'term'));

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('ai_moderator.moderations_per_term', 'ai_moderator', null, 'quota', 'count', 'organisation',
     'term', 'max', 100000, 0, 100000, false, array['platform', 'kind', 'organisation'],
     'ai_school_under_cap (0230)');

/**
 * Whether a school is under its daily and term caps (migration 0230), now with the module limit
 * for the term (MOD-g4bd): the tightest of the owner's term cap and the limit.
 */
create or replace function public.ai_school_under_cap(p_org uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.ai_moderation_settings;
  v_day timestamptz := (public.helper_today()::timestamp at time zone 'Africa/Johannesburg');
  v_term timestamptz := date_trunc('quarter', now());
  v_limit bigint := least(100000, greatest(0,
    public.module_limit_value('ai_moderator.moderations_per_term', p_org)));
  v_term_cap bigint;
  n_day int;
  n_term int;
begin
  select * into s from public.ai_moderation_settings where id = 1;
  -- The limit at its ceiling is no cap, as before.
  v_term_cap := case when v_limit >= 100000 then s.school_term_cap
                     else least(coalesce(s.school_term_cap, v_limit), v_limit) end;
  if s.school_daily_cap is null and v_term_cap is null then return true; end if;
  if v_term_cap = 0 then return false; end if;
  with done as (
    select r.reviewed_at as at from public.task_ai_reviews r
      join public.assessment_tasks t on t.id = r.task_id
      join public.programmes p on p.id = t.programme_id
     where p.organisation_id = p_org and r.reviewed_at >= least(v_day, v_term)
    union all
    select u.taken_at from public.task_ai_runs u
      join public.assessment_tasks t on t.id = u.task_id
      join public.programmes p on p.id = t.programme_id
     where p.organisation_id = p_org and u.taken_at >= least(v_day, v_term)
    union all
    select x.reviewed_at from public.mark_ai_reviews x
     where x.reviewed_at >= least(v_day, v_term)
       and public.allocation_org(x.allocation_id) = p_org
    union all
    select u.taken_at from public.mark_ai_runs u
     where u.taken_at >= least(v_day, v_term)
       and public.allocation_org(u.allocation_id) = p_org
  )
  select count(*) filter (where at >= v_day), count(*) filter (where at >= v_term)
    into n_day, n_term from done;
  return (s.school_daily_cap is null or n_day < s.school_daily_cap)
     and (v_term_cap is null or n_term < v_term_cap);
end
$$;
