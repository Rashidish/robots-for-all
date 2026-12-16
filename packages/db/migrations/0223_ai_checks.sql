-- AI checks of lesson hand-ins (submissions S4, SUB-4a1; spec §6, §6.1; lawyer review §2.2a):
-- the helper service checks a learner's program and notes against the lesson and records a short,
-- fixed verdict ("looks good" or "have another look", with a tip from a fixed list). Never a mark:
-- informal only, and any check can be sent to a person (the teacher) instead.
--   * Behind the `ai_checks` legal switch, off until the lawyer signs off §2.2a.
--   * Only for hand-ins whose every learner has the parent's own consent to AI checks (a new
--     consent control, off by default); an adult's own learner profile gives its own consent.
--     Without it the teacher checks the work and the learner loses nothing.
--   * The helper takes work under a random run id, valid 15 minutes, never with a name, nickname,
--     Learner ID or school; the files service hands over the program file for that run only.
--   * Photos (after the face check) come in SUB-4b; appeals in SUB-4c.

insert into public.legal_switches (key, about, review_ref) values
  ('ai_checks',
   'AI checks of children''s lesson hand-ins (programs and notes; photos later), through the helper service under random ids, with the parent''s own consent (submissions §6.1).',
   'AI checks of hand-ins (lawyer review §2.2a)');

alter type public.consent_control add value if not exists 'ai_checks';

/** Whether this learner may have hand-ins checked by AI: a parent's consent, or their own as an adult. */
create function public.has_ai_checks_consent(p_learner uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'ai_checks' and c.withdrawn_at is null);
end
$$;

/** A parent or guardian (or an adult for their own learner profile) turns AI checks on or off. */
create function public.set_ai_checks_consent(p_learner uuid, p_on boolean, p_notice text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not (public.is_guardian(p_learner)
          or exists (select 1 from public.learners l
                      where l.id = p_learner and l.self_user_id = v_user)) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  if p_on then
    if coalesce(p_notice, '') !~ '^[0-9]+(\.[0-9]+)*$' then
      raise exception 'notice version?' using errcode = '22023';
    end if;
    if not public.has_ai_checks_consent(p_learner) then
      insert into public.consents (learner_id, user_id, control, notice_version)
      values (p_learner, v_user, 'ai_checks'::text::public.consent_control, p_notice);
    end if;
  else
    update public.consents set withdrawn_at = now()
     where learner_id = p_learner and control::text = 'ai_checks' and withdrawn_at is null;
  end if;
end
$$;

/** Whether each of the parent's children has AI checks on (Your children). */
create function public.my_children_ai_checks()
returns table (learner_id uuid, ai_checks_on boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return query
    select g.learner_id, public.has_ai_checks_consent(g.learner_id)
      from public.learner_guardians g where g.user_id = public.current_adult();
end
$$;

-- One run of the helper on one version of a hand-in: the id is the only handle the AI's side has.
create table public.submission_ai_runs (
  id uuid primary key default gen_random_uuid(),
  submission_id text not null references public.submissions (id) on delete cascade,
  version int not null,
  taken_at timestamptz not null default now()
);
create index submission_ai_runs_sub on public.submission_ai_runs (submission_id, version);
alter table public.submission_ai_runs enable row level security;
revoke all on public.submission_ai_runs from public, anon, authenticated;

create type public.ai_check_verdict as enum ('looks_good', 'have_a_look');
create type public.ai_check_tip as enum ('none', 'code_unfinished', 'code_off_brief',
  'code_did_not_run', 'notes_short', 'notes_off_topic');

-- The verdict for one version of a hand-in. Fixed values only: the AI's words are never kept or
-- shown, so nothing it writes reaches a child.
create table public.submission_ai_checks (
  submission_id text not null references public.submissions (id) on delete cascade,
  version int not null,
  verdict public.ai_check_verdict not null,
  code_tip public.ai_check_tip not null default 'none',
  notes_tip public.ai_check_tip not null default 'none',
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  model text not null,
  prompt_version text not null check (prompt_version ~ '^[a-z]+-[0-9]+$'),
  checked_at timestamptz not null default now(),
  primary key (submission_id, version)
);
alter table public.submission_ai_checks enable row level security;
revoke all on public.submission_ai_checks from public, anon;
grant select on public.submission_ai_checks to authenticated;
-- Whoever may see the hand-in may see its check (the submissions table's own policies decide).
create policy submission_ai_checks_read on public.submission_ai_checks for select to authenticated
  using (exists (select 1 from public.submissions s where s.id = submission_id));

/** Hand-ins waiting for a check, for the helper service: each under a new random run id. */
create function public.ai_checks_take(p_limit int default 5)
returns table (run_id uuid, lesson text, runs boolean, notes text[], code_key text)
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
                      and i.type in ('code', 'notes'))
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
        order by i.position limit 1);
  end loop;
end
$$;

/** The program file of one run, for the files service (valid while the run is). */
create function public.ai_check_run_keys(p_run uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key
    from public.submission_ai_runs r
    join public.submissions s on s.id = r.submission_id and s.version = r.version
    join public.submission_items i on i.submission_id = s.id
   where r.id = p_run and r.taken_at > now() - interval '15 minutes'
     and i.type = 'code' and i.object_key is not null and i.hidden_at is null
     and public.legal_switch_on('ai_checks')
$$;

/** The helper records the verdict of a run; a stale run, or the switch off, records nothing. */
create function public.ai_check_record(p_run uuid, p_verdict text, p_code_tip text,
  p_notes_tip text, p_confidence numeric, p_model text, p_prompt text) returns boolean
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
    confidence, model, prompt_version)
  values (r.submission_id, r.version, p_verdict::public.ai_check_verdict,
    p_code_tip::public.ai_check_tip, p_notes_tip::public.ai_check_tip,
    greatest(0, least(1, p_confidence)), p_model, p_prompt)
  on conflict (submission_id, version) do nothing;
  delete from public.submission_ai_runs where id = p_run;
  return true;
end
$$;

revoke all on function public.has_ai_checks_consent(uuid) from public, anon, authenticated;
revoke all on function public.set_ai_checks_consent(uuid, boolean, text),
  public.my_children_ai_checks() from public, anon;
grant execute on function public.set_ai_checks_consent(uuid, boolean, text),
  public.my_children_ai_checks() to authenticated;
revoke all on function public.ai_checks_take(int), public.ai_check_run_keys(uuid),
  public.ai_check_record(uuid, text, text, text, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.ai_checks_take(int), public.ai_check_run_keys(uuid),
  public.ai_check_record(uuid, text, text, text, numeric, text, text) to service_role;
