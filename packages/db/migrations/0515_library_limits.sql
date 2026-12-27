-- Modules MOD-g4ba and MOD-g4bb (docs/specs/modules.md §5.8, Community project library): the
-- library's two limits move into the register, set from Modules → Limits.
--
-- MOD-g4ba, shares per learner per week (community_projects.shares_per_learner_week): a quota,
-- counted per learner over the last 7 days, set for the platform, a kind of organisation or the
-- organisation the share is credited to (the learner's school or club, as for the sharing
-- sub-switch, migration 0431), between 1 and 20.
--   * The default is 20, the ceiling, so nothing changes for anyone until a value is set.
--   * Counted on new projects only: sending a project back after "changes requested" or a parent's
--     no is a re-share of the same project and is never refused by the limit.
--   * A trigger on library_projects, so every way in is covered; the share page says so in plain
--     words (project_weekly).
--   * Adults share as makers, not learners: §5.8 limits learners, so adults are not counted here.
--
-- MOD-g4bb, AI judge runs per day (community_projects.judge_runs_per_day): a quota for the
-- platform only, counted over the last 24 hours of library_runs, between 1 and 10 000.
--   * The default is 10 000, the ceiling, so nothing changes until the owner sets a value.
--   * When it is reached, library_judge_take hands the judge nothing more; shares wait as
--     "Being checked", in order, and are taken once older runs fall out of the 24 hours. Nothing
--     is declined or deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
  ('community_projects.shares_per_learner_week', 'community_projects', null, 'quota', 'count',
    'person', 'week', 'max', 20, 1, 20, false, array['platform', 'kind', 'organisation'],
    'library_share (0143)'),
  ('community_projects.judge_runs_per_day', 'community_projects', null, 'quota', 'count',
    'platform', 'day', 'max', 10000, 1, 10000, false, array['platform'],
    'library_judge_take (0143)');

/** Refuses a learner's new project past their shares for the week (MOD-g4ba). */
create function public.library_weekly_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_most int;
begin
  if new.owner_learner is null
     or exists (select 1 from public.library_projects p where p.id = new.id) then
    return new;
  end if;
  v_most := public.module_limit_value('community_projects.shares_per_learner_week', new.credit_org);
  if (select count(*) from public.library_projects p
       where p.owner_learner = new.owner_learner
         and p.shared_at > now() - interval '7 days') >= v_most then
    raise exception 'you can share % projects a week: try again in a few days', v_most
      using errcode = '54000';
  end if;
  return new;
end
$$;
revoke all on function public.library_weekly_guard() from public, anon, authenticated;

-- BEFORE INSERT fires for library_share's insert ... on conflict too; re-shares return early.
create trigger library_weekly_guard before insert on public.library_projects
  for each row execute function public.library_weekly_guard();

/** Shares for the AI judge (migration 0503), now no more than the runs left for the day. */
create or replace function public.library_judge_take(p_limit int default 5)
returns table (run_id uuid, title text, description text, difficulty int, phase int,
  grades int[], parts jsonb, safety_notes text[], adult_help boolean, steps text[],
  photo_keys text[], code_key text, circuit_key text, strict_rules boolean, appeal boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
  v_run uuid;
  v_left bigint;
begin
  if not (select auto_publish from public.library_settings where id = 1) then
    return;
  end if;
  -- AI judge runs per day (MOD-g4bb): the last 24 hours' runs count against the platform's value.
  v_left := public.module_limit_value('community_projects.judge_runs_per_day')
    - (select count(*) from public.library_runs r where r.taken_at > now() - interval '24 hours');
  if v_left <= 0 then
    return;
  end if;
  for v in
    select p.* from public.library_projects p
     where p.status = 'judging'
       and (p.owner_learner is null or public.legal_switch_on('community_projects_children'))
       and coalesce(public.module_sub_on('community_projects.ai_publish', p.credit_org), false)
       and not exists (select 1 from public.library_runs r where r.project_id = p.id
                        and r.version = p.version and r.taken_at > now() - interval '15 minutes')
     order by p.shared_at limit least(greatest(1, least(coalesce(p_limit, 5), 20)), v_left)
       for update skip locked
  loop
    insert into public.library_runs (project_id, version) values (v.id, v.version)
      returning id into v_run;
    return query select v_run, v.title, v.description, v.difficulty, v.phase, v.grades, v.parts,
      v.safety_notes, v.adult_help,
      array(select s.body from public.library_steps s where s.project_id = v.id order by s.position),
      array(select si.object_key from unnest(v.photo_items) with ordinality i(id, n)
              join public.submission_items si on si.id = i.id order by i.n),
      (select si.object_key from public.submission_items si where si.id = v.code_item),
      (select si.object_key from public.submission_items si where si.id = v.circuit_item),
      v.strict_rules or v.under_13, v.appeal_pending;
  end loop;
end
$$;
revoke all on function public.library_judge_take(int) from public, anon, authenticated;
grant execute on function public.library_judge_take(int) to service_role;
