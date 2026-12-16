-- AI checks of lesson hand-ins, photos of builds (submissions S4, SUB-4b; spec §6, §6.1): the
-- helper also looks at the photos a learner handed in, and only those the on-device face check
-- passed or blurred (never one kept as taken while the face blur was switched off). A third tip,
-- about the photos, from a fixed list. Still behind the `ai_checks` legal switch and consent.

alter type public.ai_check_tip add value if not exists 'photo_unclear';
alter type public.ai_check_tip add value if not exists 'photo_off_task';

alter table public.submission_ai_checks
  add column photo_tip public.ai_check_tip not null default 'none';

/** Whether a photo may go to the AI: the face check passed or blurred it. */
create function public.ai_check_photo_ok(p_face public.face_check) returns boolean
language sql immutable
set search_path = ''
as $$ select p_face in ('passed', 'blurred') $$;

drop function public.ai_checks_take(int);
/** Hand-ins waiting for a check, for the helper service: each under a new random run id. */
create function public.ai_checks_take(p_limit int default 5)
returns table (run_id uuid, lesson text, runs boolean, notes text[], code_key text,
  photo_keys text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.submissions;
  v_run uuid;
begin
  if not public.legal_switch_on('ai_checks') then return; end if;
  for v in
    select s.* from public.submissions s
     where s.context = 'lesson'
       and s.handed_in_at > now() - interval '30 days'
       and not exists (select 1 from public.submission_ai_checks c
                        where c.submission_id = s.id and c.version = s.version)
       and not exists (select 1 from public.submission_ai_runs r
                        where r.submission_id = s.id and r.version = s.version
                          and r.taken_at > now() - interval '15 minutes')
       and (select bool_and(public.has_ai_checks_consent(l)) from unnest(s.learner_ids) l)
       and exists (select 1 from public.submission_items i
                    where i.submission_id = s.id and i.hidden_at is null and not i.is_test
                      and (i.type in ('code', 'notes')
                           or (i.type = 'photo' and public.ai_check_photo_ok(i.face_check))))
     order by s.handed_in_at limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update skip locked
  loop
    insert into public.submission_ai_runs (submission_id, version) values (v.id, v.version)
      returning id into v_run;
    return query select v_run, v.context_ref,
      (select bool_and(i.runs) from public.submission_items i
        where i.submission_id = v.id and i.type = 'code' and i.hidden_at is null),
      array(select i.body from public.submission_items i
             where i.submission_id = v.id and i.type = 'notes' and i.hidden_at is null
             order by i.position),
      (select i.object_key from public.submission_items i
        where i.submission_id = v.id and i.type = 'code' and i.hidden_at is null
        order by i.position limit 1),
      array(select i.object_key from public.submission_items i
             where i.submission_id = v.id and i.type = 'photo' and i.hidden_at is null
               and i.object_key is not null and public.ai_check_photo_ok(i.face_check)
             order by i.position limit 4);
  end loop;
end
$$;

/** The program and photos of one run, for the files service (valid while the run is). */
create or replace function public.ai_check_run_keys(p_run uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key
    from public.submission_ai_runs r
    join public.submissions s on s.id = r.submission_id and s.version = r.version
    join public.submission_items i on i.submission_id = s.id
   where r.id = p_run and r.taken_at > now() - interval '15 minutes'
     and i.object_key is not null and i.hidden_at is null
     and (i.type = 'code' or (i.type = 'photo' and public.ai_check_photo_ok(i.face_check)))
     and public.legal_switch_on('ai_checks')
$$;

drop function public.ai_check_record(uuid, text, text, text, numeric, text, text);
/** The helper records the verdict of a run; a stale run, or the switch off, records nothing. */
create function public.ai_check_record(p_run uuid, p_verdict text, p_code_tip text,
  p_notes_tip text, p_confidence numeric, p_model text, p_prompt text,
  p_photo_tip text default 'none') returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare r public.submission_ai_runs;
begin
  if not public.legal_switch_on('ai_checks') then return false; end if;
  select * into r from public.submission_ai_runs
   where id = p_run and taken_at > now() - interval '15 minutes';
  if r.id is null then return false; end if;
  if not exists (select 1 from public.submissions s
                  where s.id = r.submission_id and s.version = r.version) then
    return false;
  end if;
  insert into public.submission_ai_checks (submission_id, version, verdict, code_tip, notes_tip,
    photo_tip, confidence, model, prompt_version)
  values (r.submission_id, r.version, p_verdict::public.ai_check_verdict,
    p_code_tip::public.ai_check_tip, p_notes_tip::public.ai_check_tip,
    coalesce(p_photo_tip, 'none')::public.ai_check_tip,
    greatest(0, least(1, p_confidence)), p_model, p_prompt)
  on conflict (submission_id, version) do nothing;
  delete from public.submission_ai_runs where id = p_run;
  return true;
end
$$;

drop function public.my_hand_in_checks(text);
/** The AI checks of the caller's own hand-ins of one lesson, newest first. */
create function public.my_hand_in_checks(p_lesson text)
returns table (id text, version int, verdict public.ai_check_verdict,
  code_tip public.ai_check_tip, notes_tip public.ai_check_tip, photo_tip public.ai_check_tip)
language sql stable security definer
set search_path = ''
as $$
  select s.id, c.version, c.verdict, c.code_tip, c.notes_tip, c.photo_tip
    from public.submissions s
    join public.submission_ai_checks c on c.submission_id = s.id
   where s.context_ref = p_lesson and public.current_learner() = any (s.learner_ids)
     and public.legal_switch_on('ai_checks')
   order by c.version desc
   limit 20
$$;

revoke all on function public.ai_checks_take(int), public.ai_check_run_keys(uuid),
  public.ai_check_record(uuid, text, text, text, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ai_checks_take(int), public.ai_check_run_keys(uuid),
  public.ai_check_record(uuid, text, text, text, numeric, text, text, text) to service_role;
revoke all on function public.my_hand_in_checks(text) from public, anon;
grant execute on function public.my_hand_in_checks(text) to authenticated;
