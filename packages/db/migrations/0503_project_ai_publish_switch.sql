-- Modules MOD-g4ap (docs/specs/modules.md §5.8, Community project library): the AI judge's
-- auto-publishing (project library §4b, PL-a5, migrations 0143 and 0217) is a sub-switch of the
-- community projects module in the module register's mirror (migration 0187), with its site switch
-- project_ai_publish, on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the
-- same). The kill switch (library_settings.auto_publish, owners only, after a passing calibration)
-- stays as it is and comes first: this sub-switch can only keep the judge away from more shares.
--   * Read for the platform, a kind and the organisation the share is credited to (a learner's
--     school or club, or the adult's chosen organisation), else the platform, as sharing is
--     (MOD-g4t, migration 0431).
--   * Off, library_judge_take hands the judge no share from there, and an answer that comes back
--     after it was switched off publishes nothing: the share stays waiting (status judging) and the
--     kill switch is not touched. The service's own gate (changes asked for before any AI call)
--     still applies. Nothing is deleted; switching it on again lets the judge carry on.

insert into public.module_subs (id, module, feature) values
  ('community_projects.ai_publish', 'community_projects', 'project_ai_publish');

/** Shares waiting for the judge (migration 0217), now none from where auto-publishing is off. */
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
begin
  if not (select auto_publish from public.library_settings where id = 1) then
    return;
  end if;
  for v in
    select p.* from public.library_projects p
     where p.status = 'judging'
       and (p.owner_learner is null or public.legal_switch_on('community_projects_children'))
       and coalesce(public.module_sub_on('community_projects.ai_publish', p.credit_org), false)
       and not exists (select 1 from public.library_runs r where r.project_id = p.id
                        and r.version = p.version and r.taken_at > now() - interval '15 minutes')
     order by p.shared_at limit greatest(1, least(coalesce(p_limit, 5), 20))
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

/**
 * The judge's answer (migration 0143), now leaving the share waiting when auto-publishing was
 * switched off for it after it was taken. The gate's reasons are still recorded first.
 */
create or replace function public.library_judge_record(p_run uuid, p_gate text[], p_checklist jsonb,
  p_second jsonb, p_quality int, p_second_quality int, p_model text, p_prompt text)
returns public.library_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_run public.library_runs;
  v public.library_projects;
  s public.library_settings;
  r1 record;
  r2 record;
  v_out public.library_outcome;
  v_reasons text[];
  v_strict boolean;
begin
  select * into v_run from public.library_runs where id = p_run;
  if not found then
    raise exception 'no such run' using errcode = '22023';
  end if;
  select * into v from public.library_projects where id = v_run.project_id for update;
  if v.status <> 'judging' or v.version <> v_run.version then
    return v.status;  -- withdrawn, changed or decided meanwhile: the answer is out of date
  end if;
  delete from public.library_runs where id = p_run;
  if cardinality(coalesce(p_gate, '{}')) > 0 then
    perform public.library_close(v.id, 'gate', 'changes_requested', p_gate, p_run, null, null,
      null, p_model, p_prompt);
    return 'changes_requested';
  end if;
  select * into s from public.library_settings where id = 1;
  if not s.auto_publish or p_prompt is distinct from s.calibrated_prompt
     or p_model is distinct from s.calibrated_model then
    update public.library_settings set auto_publish = false, updated_at = now() where id = 1;
    return 'judging';
  end if;
  if not coalesce(public.module_sub_on('community_projects.ai_publish', v.credit_org), false) then
    return 'judging';  -- switched off meanwhile: the share waits, the kill switch stays as it is
  end if;
  v_strict := v.strict_rules or v.under_13;
  select * into r1 from public.library_rule(p_checklist, p_quality, v_strict, s.confidence,
    s.min_quality);
  v_out := r1.outcome;
  v_reasons := r1.reasons;
  if v.appeal_pending then
    select * into r2 from public.library_rule(p_second, p_second_quality, v_strict, s.confidence,
      s.min_quality);
    -- The stricter of the two: declined over changes asked for over published.
    if r2.outcome = 'declined' or (r2.outcome = 'changes_requested' and v_out = 'published') then
      v_out := r2.outcome;
      v_reasons := r2.reasons;
    elsif r2.outcome = v_out then
      v_reasons := array(select distinct unnest(r1.reasons || r2.reasons) order by 1);
    end if;
  end if;
  perform public.library_close(v.id, case when v.appeal_pending then 'appeal' else 'judge' end,
    v_out, v_reasons, p_run, p_checklist, case when v.appeal_pending then p_second end,
    p_quality, p_model, p_prompt);
  return v_out::text::public.library_status;
end
$$;

revoke all on function public.library_judge_take(int) from public, anon, authenticated;
grant execute on function public.library_judge_take(int) to service_role;
revoke all on function public.library_judge_record(uuid, text[], jsonb, jsonb, int, int, text, text)
  from public, anon, authenticated;
grant execute on function public.library_judge_record(uuid, text[], jsonb, jsonb, int, int, text,
  text) to service_role;
