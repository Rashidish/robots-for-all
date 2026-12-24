-- Event builder EV-SF, the document checklist's second part (EV-SF-c2; docs/specs/event-builder.md
-- EV-89): a project's documents handed in before the event through the submission kit, shown with
-- the ticks at project approval and to judges. It builds on the checklist (migration 0421), the
-- exhibition's stands (0296) and the submission kit (0072, 0255).
--
-- How each listed document is handed in (the same rule is in packages/events/src/blocks.ts):
--   * journal, research plan, report and the organiser's own: photos of the pages (1 to 12),
--     made safe on the phone as for every hand-in (faces blurred, no location kept);
--   * abstract: the words typed in, at most 250 words (2,000 letters), through the blocked words
--     check;
--   * plagiarism declaration: the team ticks "This project is our own work and we have named
--     every source we used" in the app, so no signed paper (and no name) is photographed;
--   * permission letters and ethics clearance: shown on the day only. They carry adults' names
--     and signatures, so they are never uploaded (CLAUDE.md §7, collect the minimum).
-- Each hand-in of a document again is a new version; the organiser and judges see the latest.
-- Threat notes:
--   * Only a member of the project's team, signed in as a learner whose parent agreed to keep
--     their work (consent "record"), hands in; only while the event is open, before it closes,
--     before its results are published or locked, and while the exhibition and checklist modules
--     are on. The database checks the document is on this event's checklist.
--   * A hand-in names no learner: it is credited to the team's members by id, as every
--     submission. The phone's hand-in page tells learners to leave surnames off the pages.
--   * The pages and the abstract go only to the team's members and their parents and teachers
--     (as every submission), the event's judges and its organiser; never to the public.

alter type public.submission_context add value if not exists 'event_document';

-- The enum's new value can't be used in this transaction, so the check compares its text.
alter table public.submissions drop constraint submissions_context_ref_check;
alter table public.submissions add constraint submissions_context_ref_check check (
  case when allocation_id is not null then context_ref = allocation_id::text
       when context::text = 'challenge'
         then context_ref ~ '^[a-z]+(_[a-z]+)*$' and length(context_ref) <= 30
       when context::text in ('competition', 'event_document')
         then context_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       else context_ref ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$' end);

-- One document handed in for one project: the submission (context event_document, the stand's
-- id as its reference), which document, its version, and the typed abstract or the declaration.
create table public.event_document_hand_ins (
  submission_id text primary key references public.submissions (id) on delete cascade,
  stand_id uuid not null references public.event_stands (id) on delete cascade,
  document_id uuid not null references public.event_documents (id) on delete cascade,
  version int not null check (version between 1 and 100),
  abstract text check (char_length(abstract) between 1 and 2000),
  words int check (words between 1 and 250),
  declared boolean,
  handed_in_at timestamptz not null default now(),
  unique (stand_id, document_id, version),
  check ((abstract is null) = (words is null))
);
create index event_document_hand_ins_document on public.event_document_hand_ins (document_id);
alter table public.event_document_hand_ins enable row level security;
revoke all on public.event_document_hand_ins from public, anon, authenticated;

/** How a document is handed in: pages (photos), text (the abstract), declared, or on the day. */
create function public.document_hand_in_way(p_kind text) returns text
language sql immutable
set search_path = ''
as $$
  select case p_kind when 'abstract' then 'text'
                     when 'plagiarism' then 'declaration'
                     when 'permission' then 'on_the_day'
                     when 'ethics' then 'on_the_day'
                     else 'pages' end
$$;

/** The words in a text, as counted for the abstract (runs of non-space letters). */
create function public.word_count(p_text text) returns int
language sql immutable
set search_path = ''
as $$
  select coalesce(array_length(regexp_split_to_array(btrim(coalesce(p_text, '')), '\s+'), 1), 0)
         - case when btrim(coalesce(p_text, '')) = '' then 1 else 0 end
$$;

/**
 * A team member hands in one of their project's documents: the submission now, its pages (if
 * any) afterwards through the files service. Idempotent by id; each hand-in of the same document
 * again is a new version. Returns the version.
 */
create function public.hand_in_stand_document(p_id text, p_stand uuid, p_document uuid,
  p_recorded_at timestamptz, p_abstract text, p_declared boolean, p_files int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  s public.event_stands;
  c public.competitions;
  d public.event_documents;
  v_way text;
  v_members uuid[];
  v_version int;
  v_abstract text := nullif(btrim(coalesce(p_abstract, '')), '');
  v_words int;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'A parent has not agreed to keep this learner''s work';
  end if;
  select version into v_version from public.submissions where id = p_id;
  if found then return v_version; end if;
  select * into s from public.event_stands where id = p_stand;
  -- Plain refusals (400), not 42501: the phone's outbox reads 403 as signed out.
  if s.id is null or s.team_id is null or not exists (
       select 1 from public.competition_team_members m
        where m.team_id = s.team_id and m.learner_id = v_learner) then
    raise exception 'You are not in this project''s team' using errcode = '22023';
  end if;
  select * into c from public.competitions where id = s.competition_id;
  if not public.document_checklist_on(c.id) then
    raise exception 'This event takes no documents' using errcode = '22023';
  end if;
  perform public.competition_switch_check(c.id);
  if c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at
     or c.stand_results_at is not null or c.rubric_locked_at is not null then
    raise exception 'This event is not taking documents now' using errcode = '22023';
  end if;
  select * into d from public.event_documents where id = p_document and competition_id = c.id;
  if d.id is null then
    raise exception 'This document is not on the event''s list' using errcode = '22023';
  end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  v_way := public.document_hand_in_way(d.kind);
  if v_way = 'on_the_day' then
    raise exception 'Show this document on the day: it is not handed in here' using errcode = '22023';
  elsif v_way = 'text' then
    v_words := public.word_count(v_abstract);
    if v_abstract is null or coalesce(p_files, 0) <> 0 or p_declared is not null then
      raise exception 'Type the abstract in' using errcode = '22023';
    end if;
    if v_words > 250 or char_length(v_abstract) > 2000 then
      raise exception 'The abstract is at most 250 words' using errcode = '22023';
    end if;
    if public.words_flagged(v_abstract) then
      raise exception 'The abstract has a word that isn''t allowed' using errcode = '22023';
    end if;
  elsif v_way = 'declaration' then
    if p_declared is distinct from true or v_abstract is not null or coalesce(p_files, 0) <> 0 then
      raise exception 'Tick the declaration' using errcode = '22023';
    end if;
  else
    if p_files is null or p_files not between 1 and 12 or v_abstract is not null
       or p_declared is not null then
      raise exception 'A document needs 1 to 12 photos of its pages' using errcode = '22023';
    end if;
  end if;
  select array_agg(m.learner_id order by m.learner_id) into v_members
    from public.competition_team_members m where m.team_id = s.team_id;
  select coalesce(max(h.version), 0) + 1 into v_version from public.event_document_hand_ins h
   where h.stand_id = p_stand and h.document_id = p_document;
  if v_version > 100 then
    raise exception 'This document has been handed in too many times' using errcode = '22023';
  end if;
  insert into public.submissions (id, context, context_ref, learner_ids, submitted_by_learner,
      version, files_expected, recorded_at)
    values (p_id, 'event_document', p_stand::text, v_members, v_learner, v_version,
      coalesce(p_files, 0), p_recorded_at);
  insert into public.event_document_hand_ins (submission_id, stand_id, document_id, version,
      abstract, words, declared)
    values (p_id, p_stand, p_document, v_version, v_abstract,
      case when v_abstract is not null then v_words end, p_declared);
  return v_version;
end
$$;

/** The competition a hand-in was made for (a remote build, or now a project's document). */
create or replace function public.submission_competition(p_submission text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select t.competition_id from public.submissions s
       join public.competition_teams t on t.id::text = s.context_ref
      where s.id = p_submission and s.context::text = 'competition'),
    (select st.competition_id from public.submissions s
       join public.event_stands st on st.id::text = s.context_ref
      where s.id = p_submission and s.context::text = 'event_document'))
$$;

-- As in migration 0255, and the event's organiser sees its projects' documents too.
create or replace function public.sees_submission(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
    where s.id = p_submission
      and (l.id = public.current_learner() or public.is_guardian(l.id)
        or public.staff_sees_learner(l.id)))
  or exists (select 1 from public.task_marks tm
      join public.moderations m on m.allocation_id = tm.allocation_id
     where tm.submission_id = p_submission and tm.learner_id = any (m.sample)
       and public.is_smt(public.allocation_org(m.allocation_id)))
  or coalesce(public.can_judge(public.submission_competition(p_submission)), false)
  or coalesce(exists (select 1 from public.submissions s
                       where s.id = p_submission and s.context::text = 'event_document')
              and public.confirms_results(public.submission_competition(p_submission)), false)
$$;

/**
 * Each document's latest hand-in for a project: document id to its version, when, the pages'
 * keys (photos that passed the face check or were blurred, as the files service serves them),
 * the abstract and its words, or the declaration. For the exhibition (organiser and judges).
 */
create function public.stand_document_hand_ins(p_stand uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(h.document_id, jsonb_build_object(
           'submission', h.submission_id, 'version', h.version, 'at', h.handed_in_at,
           'pages', (select coalesce(jsonb_agg(i.object_key order by i.position), '[]')
                       from public.submission_items i
                      where i.submission_id = h.submission_id and i.type::text = 'photo'
                        and i.hidden_at is null and i.face_check in ('passed', 'blurred')),
           'expected', (select x.files_expected from public.submissions x
                         where x.id = h.submission_id),
           'abstract', h.abstract, 'words', h.words, 'declared', h.declared)), '{}')
    from (select distinct on (x.document_id) x.*
            from public.event_document_hand_ins x
           where x.stand_id = p_stand
           order by x.document_id, x.version desc) h
$$;

/**
 * For a learner: the projects of their teams in this event, the event's documents (and how each
 * is handed in), and each document's latest hand-in by their team (version and when; no pages).
 * Null when the checklist is off or the learner has no project here.
 */
create function public.my_project_documents(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  c public.competitions;
begin
  if v_learner is null or not public.document_checklist_on(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  if not exists (select 1 from public.event_stands s
                   join public.competition_team_members m on m.team_id = s.team_id
                  where s.competition_id = p_comp and m.learner_id = v_learner) then
    return null;
  end if;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'open', c.status = 'open' and c.hidden_at is null and now() <= c.closes_at
            and c.stand_results_at is null and c.rubric_locked_at is null,
    'closes_at', c.closes_at,
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', d.id, 'kind', d.kind, 'name', d.name, 'where_needed', d.where_needed,
                    'way', public.document_hand_in_way(d.kind))
                    order by d.position, d.created_at), '[]')
                    from public.event_documents d where d.competition_id = p_comp),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', s.id, 'name', s.name,
                   'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                   'handed', (select coalesce(jsonb_object_agg(h.document_id, jsonb_build_object(
                                'version', h.version, 'at', h.handed_in_at)), '{}')
                                from (select distinct on (x.document_id) x.*
                                        from public.event_document_hand_ins x
                                       where x.stand_id = s.id
                                       order by x.document_id, x.version desc) h))
                   order by lower(s.name)), '[]')
                   from public.event_stands s
                  where s.competition_id = p_comp
                    and exists (select 1 from public.competition_team_members m
                                 where m.team_id = s.team_id and m.learner_id = v_learner)));
end
$$;

/** The events on now in which the learner's team has a project that takes documents. */
create function public.events_with_my_documents() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.competition_id), '{}')
    from public.event_stands s
    join public.competition_team_members m on m.team_id = s.team_id
    join public.competitions c on c.id = s.competition_id
   where public.current_learner() is not null and m.learner_id = public.current_learner()
     and c.status = 'open' and c.hidden_at is null and now() <= c.closes_at
     and exists (select 1 from public.event_documents d where d.competition_id = c.id)
     and public.document_checklist_on(c.id)
$$;

/**
 * The exhibition (migrations 0296, 0411, 0412, 0421), now with each project's handed-in documents
 * beside the ticks (EV-SF-c2), for the organiser and the event's judges only.
 */
create or replace function public.exhibition(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_edit boolean;
  v_judge boolean;
  v_head boolean;
  v_shown boolean;
  v_bands_on boolean;
  v_rubric boolean;
  v_marks boolean;
  v_docs boolean;
  c public.competitions;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  v_on := public.event_module_on(p_comp, 'event_exhibition');
  v_edit := public.confirms_results(p_comp);
  v_judge := public.current_adult() is not null and public.can_judge(p_comp);
  v_rubric := public.event_module_on(p_comp, 'event_project_rubric');
  v_head := v_on and v_rubric and public.current_adult() is not null
            and public.is_head_judge(p_comp);
  v_shown := v_edit or c.stand_results_at is not null;
  v_bands_on := public.event_module_on(p_comp, 'event_medal_bands') and c.medal_bands is not null;
  v_marks := v_shown and (v_edit or not (v_bands_on and c.bands_only));
  v_docs := v_on and public.event_module_on(p_comp, 'event_document_checklist');
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'can_judge', v_judge,
    'can_moderate', v_head,
    'voting_open', v_on and c.peoples_choice_open,
    'published', c.stand_results_at is not null,
    'bands_on', public.event_module_on(p_comp, 'event_medal_bands'),
    'bands', case when v_bands_on then c.medal_bands else '[]'::jsonb end,
    'bands_only', v_bands_on and c.bands_only,
    'rubric_on', v_rubric,
    'rubric_mode', case when v_rubric then c.rubric_mode else 'average' end,
    'locked', v_rubric and c.rubric_locked_at is not null,
    'docs_on', v_docs,
    'documents', case when v_docs then (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', d.id, 'kind', d.kind, 'name', d.name, 'where_needed', d.where_needed)
                   order by d.position, d.created_at), '[]')
                   from public.event_documents d where d.competition_id = p_comp)
                 else '[]'::jsonb end,
    'criteria', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', k.id, 'name', k.name, 'max_points', k.max_points,
                  'weight', case when v_rubric then k.weight end)
                  order by k.position, k.created_at), '[]')
                  from public.event_stand_criteria k where k.competition_id = p_comp)
                else '[]'::jsonb end,
    'stands', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'place', s.place, 'about', s.about,
                'team_id', s.team_id,
                'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                'mark', case when v_marks then r.mark end,
                'final', case when v_marks or v_head then f.final end,
                'computed', case when v_head then f.computed end,
                'moderated', case when v_head then f.moderated end,
                'judges', case when v_shown or v_head then r.judges end,
                'votes', case when v_shown then r.votes end,
                'band', case when v_shown and v_bands_on and r.judges > 0
                             then public.medal_band(p_comp, f.final) end,
                'docs', case when v_docs and (v_edit or v_judge) then (select coalesce(
                          jsonb_object_agg(x.document_id, x.state), '{}')
                          from public.event_stand_documents x where x.stand_id = s.id) end,
                'handed', case when v_docs and (v_edit or v_judge)
                            then public.stand_document_hand_ins(s.id) end,
                'my_scores', case when v_judge then (select coalesce(jsonb_object_agg(
                               x.criterion_id, x.points), '{}')
                               from public.event_stand_scores x
                              where x.stand_id = s.id and x.judge = public.current_adult()) end)
                order by s.place nulls last, lower(s.name)), '[]')
                from public.event_stands s
                join public.stand_results(p_comp) r on r.stand_id = s.id
                join public.stand_final(p_comp) f on f.stand_id = s.id
               where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'teams', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name) order by lower(t.name)), '[]')
               from public.competition_teams t where t.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;
revoke all on function public.document_hand_in_way(text), public.word_count(text),
  public.hand_in_stand_document(text, uuid, uuid, timestamptz, text, boolean, int),
  public.stand_document_hand_ins(uuid), public.my_project_documents(uuid),
  public.events_with_my_documents()
  from public, anon, authenticated;
grant execute on function public.hand_in_stand_document(text, uuid, uuid, timestamptz, text,
  boolean, int), public.my_project_documents(uuid), public.events_with_my_documents()
  to authenticated;
