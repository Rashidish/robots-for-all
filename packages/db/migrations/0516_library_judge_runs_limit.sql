-- Modules MOD-g4aw (docs/specs/modules.md §5.8, Community project library): AI judge runs per
-- day. The helper service asks for up to 5 shares every five minutes (apps/helper judge.ts,
-- RUNS_PER_JOB), so at most 1 440 runs a day, with no limit of their own. It is now a limit in the
-- register, community_projects.judge_runs_day, a quota for the whole platform, set from
-- Modules → Limits between 0 and 5 760 (library_judge_take hands out at most 20 a job).
--   * Counted from the runs handed out in the last 24 hours (library_runs.taken_at).
--   * At the limit, library_judge_take hands out nothing more; the shares wait as Being checked
--     (like the ai_publish sub-switch, MOD-g4ap) and the judge carries on as the day's runs age out.
--   * The default, 1 440, is the most the job can take today, so nothing changes until someone
--     sets a value; 0 stops the judge without touching the owner's kill switch.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('community_projects.judge_runs_day', 'community_projects', null, 'quota', 'count',
    'platform', 'day', 'max', 1440, 0, 5760, false, array['platform'],
    'library_judge_take (0143)');

create index library_runs_taken on public.library_runs (taken_at);

/** Shares for the AI judge (migration 0503), now no more than the day's runs allow. */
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
  -- Judge runs a day (MOD-g4aw): what is left of the platform's value in the last 24 hours.
  v_left := public.module_limit_value('community_projects.judge_runs_day')
    - (select count(*) from public.library_runs r where r.taken_at > now() - interval '1 day');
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
