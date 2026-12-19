-- Event builder EV-k3c (docs/specs/event-builder.md EV-58): the feedback survey block, with its
-- own module (EV-50) and price item (EV-47).
--
-- Questions: the organiser's survey, up to ten questions: stars (1 to 5), a choice (two to five
--   answers) or a short text (adults only). Only the organiser changes them; blocked words are
--   refused. Once anyone has answered, a question's kind and choices are fixed.
-- Who answers: people who were at the event: an adult with a pass checked in there (a ticket, a
--   staff pass, or a team's pass they hold), and a learner on one of its teams that was checked in
--   (by the desk or by its pass). Children never get or send a text question ("no free text from
--   children"). One answer set per person, changeable while the survey is open.
-- Anonymous: an answer set is kept under a one-way key (HMAC of the event and the person), never
--   the person's id, so answers can't be traced back. The organiser sees counts, averages and the
--   adults' texts, never who answered. Opening and closing the survey is audited.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_feedback', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_feedback', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_feedback');
insert into public.event_services (id, kind, module) values ('feedback_survey', 'block', 'event_feedback');

alter table public.competitions add column feedback_open boolean not null default false;

create table public.event_feedback_questions (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  kind text not null check (kind in ('stars', 'choice', 'text')),
  prompt text not null check (char_length(btrim(prompt)) between 3 and 120),
  choices text[] not null default '{}',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'choice') = (cardinality(choices) between 2 and 5))
);
create index event_feedback_questions_competition on public.event_feedback_questions (competition_id);
alter table public.event_feedback_questions enable row level security;
revoke all on public.event_feedback_questions from public, anon, authenticated;

create table public.event_feedback_responses (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  -- One-way: hex HMAC of the event and the person (never their id).
  respondent text not null check (respondent ~ '^[0-9a-f]{64}$'),
  child boolean not null,
  updated_at timestamptz not null default now(),
  unique (competition_id, respondent)
);
alter table public.event_feedback_responses enable row level security;
revoke all on public.event_feedback_responses from public, anon, authenticated;

create table public.event_feedback_answers (
  response_id uuid not null references public.event_feedback_responses (id) on delete cascade,
  question_id uuid not null references public.event_feedback_questions (id) on delete cascade,
  stars integer check (stars between 1 and 5),
  choice integer check (choice between 0 and 4),
  answer text check (char_length(answer) between 1 and 300),
  primary key (response_id, question_id),
  check (num_nonnulls(stars, choice, answer) = 1)
);
create index event_feedback_answers_question on public.event_feedback_answers (question_id);
alter table public.event_feedback_answers enable row level security;
revoke all on public.event_feedback_answers from public, anon, authenticated;

/** Only the event's organiser changes its survey, and only while its module is on. */
create function public.feedback_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its survey' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_feedback') then
    raise exception 'the feedback survey is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** Was the signed-in learner at the event (on one of its teams, checked in)? */
create function public.learner_at_event(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_learner() is not null
     and exists (select 1 from public.competition_team_members m
                   join public.competition_teams t on t.id = m.team_id
                  where m.competition_id = p_comp and m.learner_id = public.current_learner()
                    and (t.checked_in in ('here', 'late')
                         or exists (select 1 from public.event_passes e
                                      join public.event_pass_scans s on s.pass_id = e.id
                                     where e.team_id = t.id and e.kind = 'team'
                                       and e.cancelled_at is null and s.direction = 'in')))
$$;

/**
 * Who the caller answers as here: 'adult' (a pass checked in at the event), 'child' (a learner on
 * a checked-in team), or null when they weren't there. The organiser doesn't answer their own.
 */
create function public.feedback_answerer(p_comp uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when public.learner_at_event(p_comp) then 'child'
    when public.current_adult() is not null and not public.confirms_results(p_comp)
         and exists (select 1 from public.my_voting_passes(p_comp)) then 'adult'
  end
$$;

/** The one-way key an answer set is kept under. */
create function public.feedback_key(p_comp uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select encode(public.hmac_sha256(convert_to('event-feedback:' || p_comp::text, 'UTF8'),
    convert_to(coalesce(public.current_learner(), public.current_adult())::text, 'UTF8')), 'hex')
$$;

/**
 * The survey for the organiser and the people who were at the event: its questions (no text
 * questions for a child), whether it is open, whether the caller may answer and their own answers;
 * the organiser also gets the results (counts, averages, the adults' texts; never who). Null for
 * anyone else.
 */
create function public.event_feedback(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_edit boolean := public.confirms_results(p_comp);
  v_on boolean := public.event_module_on(p_comp, 'event_feedback');
  v_who text := public.feedback_answerer(p_comp);
  v_resp uuid;
  c public.competitions;
begin
  if not v_edit and v_who is null then return null; end if;
  select * into c from public.competitions where id = p_comp;
  if v_who is not null then
    select r.id into v_resp from public.event_feedback_responses r
     where r.competition_id = p_comp and r.respondent = public.feedback_key(p_comp);
  end if;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'open', v_on and c.feedback_open,
    'answerer', v_who,
    'questions', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', q.id, 'kind', q.kind, 'prompt', q.prompt, 'choices', q.choices,
                   'answered', exists (select 1 from public.event_feedback_answers a
                                        where a.question_id = q.id))
                   order by q.position, q.created_at), '[]')
                   from public.event_feedback_questions q
                  where q.competition_id = p_comp and (v_who is distinct from 'child' or q.kind <> 'text'))
                 else '[]'::jsonb end,
    'mine', case when v_resp is not null then (select coalesce(jsonb_object_agg(a.question_id,
              coalesce(to_jsonb(a.stars), to_jsonb(a.choice), to_jsonb(a.answer))), '{}')
              from public.event_feedback_answers a where a.response_id = v_resp) end,
    'responses', case when v_edit and v_on then (select count(*)::int
                   from public.event_feedback_responses r where r.competition_id = p_comp) end,
    'results', case when v_edit and v_on then (select coalesce(jsonb_object_agg(q.id, jsonb_build_object(
                 'count', (select count(*)::int from public.event_feedback_answers a
                            where a.question_id = q.id),
                 'average', (select round(avg(a.stars), 1) from public.event_feedback_answers a
                              where a.question_id = q.id),
                 'counts', case when q.kind = 'stars' then
                             (select jsonb_agg((select count(*)::int from public.event_feedback_answers a
                                                 where a.question_id = q.id and a.stars = n) order by n)
                                from generate_series(1, 5) n)
                           when q.kind = 'choice' then
                             (select jsonb_agg((select count(*)::int from public.event_feedback_answers a
                                                 where a.question_id = q.id and a.choice = n) order by n)
                                from generate_series(0, cardinality(q.choices) - 1) n)
                           end,
                 'texts', case when q.kind = 'text' then
                            (select coalesce(jsonb_agg(a.answer order by a.answer), '[]')
                               from public.event_feedback_answers a where a.question_id = q.id)
                          end)), '{}')
                 from public.event_feedback_questions q where q.competition_id = p_comp) end);
end
$$;

/** The events the caller can answer a survey for now, or runs one (for the card's link). */
create function public.events_with_feedback() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct q.competition_id), '{}')
    from public.event_feedback_questions q
    join public.competitions c on c.id = q.competition_id
   where auth.uid() is not null
     and public.event_module_on(q.competition_id, 'event_feedback')
     and (public.confirms_results(q.competition_id)
          or (c.feedback_open and public.feedback_answerer(q.competition_id) is not null))
$$;

/** Adds (p_id null) or changes a question. Returns its id. */
create function public.save_feedback_question(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_kind text := coalesce(p ->> 'kind', '');
  v_prompt text := btrim(coalesce(p ->> 'prompt', ''));
  v_choices text[] := coalesce(array(select btrim(x) from jsonb_array_elements_text(
                        coalesce(p -> 'choices', '[]'::jsonb)) x where btrim(x) <> ''), '{}');
  q public.event_feedback_questions;
begin
  perform public.feedback_guard(p_comp);
  if v_kind not in ('stars', 'choice', 'text') then
    raise exception 'a question is stars, a choice or a short text' using errcode = '22023';
  end if;
  if char_length(v_prompt) not between 3 and 120 then
    raise exception 'a question is 3 to 120 letters' using errcode = '22023';
  end if;
  if v_kind <> 'choice' then v_choices := '{}';
  elsif cardinality(v_choices) not between 2 and 5
     or exists (select 1 from unnest(v_choices) x where char_length(x) > 40) then
    raise exception 'a choice question has 2 to 5 answers of at most 40 letters' using errcode = '22023';
  end if;
  if public.words_flagged(v_prompt)
     or exists (select 1 from unnest(v_choices) x where public.words_flagged(x)) then
    raise exception 'the question has a word that isn''t allowed' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_feedback_questions x where x.competition_id = p_comp) >= 10 then
      raise exception 'at most 10 questions per survey' using errcode = '22023';
    end if;
    insert into public.event_feedback_questions (competition_id, kind, prompt, choices, position)
    values (p_comp, v_kind, v_prompt, v_choices,
            (select coalesce(max(x.position), 0) + 1 from public.event_feedback_questions x
              where x.competition_id = p_comp))
    returning id into v_id;
  else
    select * into q from public.event_feedback_questions x
     where x.id = p_id and x.competition_id = p_comp for update;
    if q.id is null then raise exception 'no such question' using errcode = '22023'; end if;
    if (q.kind <> v_kind or q.choices <> v_choices)
       and exists (select 1 from public.event_feedback_answers a where a.question_id = p_id) then
      raise exception 'people have answered this question: only its words can change' using errcode = '22023';
    end if;
    update public.event_feedback_questions x set kind = v_kind, prompt = v_prompt, choices = v_choices
     where x.id = p_id returning x.id into v_id;
  end if;
  return v_id;
end
$$;

create function public.delete_feedback_question(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.feedback_guard(p_comp);
  delete from public.event_feedback_questions x where x.id = p_id and x.competition_id = p_comp;
end
$$;

/** The organiser opens or closes the survey. Audited. */
create function public.set_feedback_open(p_comp uuid, p_open boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.feedback_guard(p_comp);
  if p_open and not exists (select 1 from public.event_feedback_questions x
                             where x.competition_id = p_comp) then
    raise exception 'add a question first' using errcode = '22023';
  end if;
  update public.competitions c set feedback_open = p_open where c.id = p_comp;
  perform public.write_audit('events.feedback', 'competition:' || p_comp, null,
    jsonb_build_object('open', p_open), null);
end
$$;

/**
 * Sends the caller's answers ({question id: stars 1–5, a choice's number from 0, or a text}),
 * replacing any they sent before. Questions left out stay unanswered.
 */
create function public.answer_feedback(p_comp uuid, p_answers jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_who text := public.feedback_answerer(p_comp);
  v_resp uuid;
  v_key text;
  v_val jsonb;
  q public.event_feedback_questions;
begin
  if v_who is null then
    raise exception 'only people who were at the event answer its survey' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_feedback')
     or not (select c.feedback_open from public.competitions c where c.id = p_comp) then
    raise exception 'the survey isn''t open' using errcode = '22023';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'answers are a list by question' using errcode = '22023';
  end if;
  insert into public.event_feedback_responses (competition_id, respondent, child)
  values (p_comp, public.feedback_key(p_comp), v_who = 'child')
  on conflict (competition_id, respondent) do update set updated_at = now()
  returning id into v_resp;
  delete from public.event_feedback_answers a where a.response_id = v_resp;
  for v_key, v_val in select * from jsonb_each(p_answers) loop
    select * into q from public.event_feedback_questions x
     where x.id = v_key::uuid and x.competition_id = p_comp;
    if q.id is null then raise exception 'no such question' using errcode = '22023'; end if;
    if q.kind = 'stars' then
      if jsonb_typeof(v_val) <> 'number' or (v_val #>> '{}')::numeric not in (1, 2, 3, 4, 5) then
        raise exception 'stars are 1 to 5' using errcode = '22023';
      end if;
      insert into public.event_feedback_answers (response_id, question_id, stars)
      values (v_resp, q.id, (v_val #>> '{}')::integer);
    elsif q.kind = 'choice' then
      if jsonb_typeof(v_val) <> 'number' or (v_val #>> '{}')::numeric <> floor((v_val #>> '{}')::numeric)
         or (v_val #>> '{}')::integer not between 0 and cardinality(q.choices) - 1 then
        raise exception 'pick one of the answers' using errcode = '22023';
      end if;
      insert into public.event_feedback_answers (response_id, question_id, choice)
      values (v_resp, q.id, (v_val #>> '{}')::integer);
    else
      if v_who = 'child' then
        raise exception 'children don''t answer text questions' using errcode = '42501';
      end if;
      if jsonb_typeof(v_val) <> 'string' or char_length(btrim(v_val #>> '{}')) not between 1 and 300 then
        raise exception 'a text answer is 1 to 300 letters' using errcode = '22023';
      end if;
      if public.words_flagged(v_val #>> '{}') then
        raise exception 'the answer has a word that isn''t allowed' using errcode = '22023';
      end if;
      insert into public.event_feedback_answers (response_id, question_id, answer)
      values (v_resp, q.id, btrim(v_val #>> '{}'));
    end if;
  end loop;
end
$$;

revoke all on function public.feedback_guard(uuid), public.learner_at_event(uuid),
  public.feedback_answerer(uuid), public.feedback_key(uuid), public.event_feedback(uuid),
  public.events_with_feedback(), public.save_feedback_question(uuid, uuid, jsonb),
  public.delete_feedback_question(uuid, uuid), public.set_feedback_open(uuid, boolean),
  public.answer_feedback(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.event_feedback(uuid), public.events_with_feedback(),
  public.save_feedback_question(uuid, uuid, jsonb), public.delete_feedback_question(uuid, uuid),
  public.set_feedback_open(uuid, boolean), public.answer_feedback(uuid, jsonb)
  to authenticated;
