-- Event builder EV-SF, third part (EV-SF-c1; docs/specs/event-builder.md EV-86, EV-89; owner
-- 2026-12-23): the document checklist, a shopping-list block with its own module (EV-50) and
-- price item (EV-47; free until the owner sets a price, never priced on our own or class events,
-- EV-48). It builds on the exhibition's stands (migration 0296).
--
-- EV-89: the organiser picks the documents each project must bring: from the listed kinds
--   (journal, research plan, report, abstract of at most 250 words, plagiarism declaration,
--   permission letters, ethics clearance; words in content/i18n) and their own, up to 12, each
--   either always needed or needed only where it applies. At project approval the organiser or a
--   judge ticks each document present, missing or (for a where-needed one) not needed. Judges
--   and the organiser see the ticks on the exhibition and in the judge app. Handing documents in
--   through the submission kit before the event comes next (EV-SF-c2).
-- Threat notes:
--   * Only the organiser changes the checklist; only the organiser and the event's judges tick;
--     each while the exhibition and the checklist modules are on. Changing the list is audited;
--     each tick keeps who made it and when.
--   * No children's data: the ticks belong to a project (a stand), not to a learner, and no
--     document is kept here. Own document names pass the blocked words check.
--   * The ticks go only to the organiser and the event's judges; anyone who may see the event
--     sees the list of documents, so teams know what to bring.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_document_checklist', 'competitions', 'addon', null, '{competitions}', null, null, false,
   null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_document_checklist', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_document_checklist');
insert into public.event_services (id, kind, module)
values ('document_checklist', 'block', 'event_document_checklist');

create table public.event_documents (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  -- A listed kind, or null for the organiser's own (then name is set).
  kind text check (kind in ('journal', 'research_plan', 'report', 'abstract', 'plagiarism',
    'permission', 'ethics')),
  name text check (char_length(btrim(name)) between 2 and 60),
  where_needed boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check ((kind is null) <> (name is null))
);
create unique index event_documents_kind on public.event_documents (competition_id, kind)
  where kind is not null;
create unique index event_documents_name on public.event_documents (competition_id, lower(name))
  where name is not null;
alter table public.event_documents enable row level security;
revoke all on public.event_documents from public, anon, authenticated;

create table public.event_stand_documents (
  stand_id uuid not null references public.event_stands (id) on delete cascade,
  document_id uuid not null references public.event_documents (id) on delete cascade,
  state text not null check (state in ('present', 'missing', 'not_needed')),
  checked_by uuid references auth.users (id) on delete set null,
  checked_at timestamptz not null default now(),
  primary key (stand_id, document_id)
);
create index event_stand_documents_document on public.event_stand_documents (document_id);
alter table public.event_stand_documents enable row level security;
revoke all on public.event_stand_documents from public, anon, authenticated;

/** Both the exhibition and the document checklist are on for this event. */
create function public.document_checklist_on(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_module_on(p_comp, 'event_exhibition')
     and public.event_module_on(p_comp, 'event_document_checklist')
$$;

/**
 * Replaces the event's checklist with p_items ([{kind} or {name}, where_needed], 0 to 12, in
 * order). A document kept (the same kind, or the same own name) keeps its ticks.
 */
create function public.save_document_checklist(p_comp uuid, p_items jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_keep uuid[] := '{}';
  v_id uuid;
  v_kind text;
  v_name text;
  v_pos integer := 0;
  i jsonb;
begin
  perform public.exhibition_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_document_checklist') then
    raise exception 'event document checklist is switched off for this event'
      using errcode = '42501';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 12 then
    raise exception 'at most 12 documents' using errcode = '22023';
  end if;
  for i in select value from jsonb_array_elements(v_items) loop
    v_kind := nullif(btrim(coalesce(i ->> 'kind', '')), '');
    v_name := nullif(btrim(coalesce(i ->> 'name', '')), '');
    if (v_kind is null) = (v_name is null) then
      raise exception 'each document is a listed kind or the organiser''s own name'
        using errcode = '22023';
    end if;
    if v_kind is not null and v_kind not in ('journal', 'research_plan', 'report', 'abstract',
         'plagiarism', 'permission', 'ethics') then
      raise exception 'no such document kind' using errcode = '22023';
    end if;
    if v_name is not null and char_length(v_name) not between 2 and 60 then
      raise exception 'a document''s name is 2 to 60 letters' using errcode = '22023';
    end if;
    if public.words_flagged(v_name) then
      raise exception 'the document has a word that isn''t allowed' using errcode = '22023';
    end if;
    select d.id into v_id from public.event_documents d
     where d.competition_id = p_comp
       and ((v_kind is not null and d.kind = v_kind)
            or (v_name is not null and lower(d.name) = lower(v_name)));
    if v_id = any (v_keep) then
      raise exception 'each document once' using errcode = '22023';
    end if;
    if v_id is null then
      insert into public.event_documents (competition_id, kind, name, where_needed, position)
      values (p_comp, v_kind, v_name, coalesce((i ->> 'where_needed')::boolean, false), v_pos)
      returning id into v_id;
    else
      update public.event_documents d
         set where_needed = coalesce((i ->> 'where_needed')::boolean, false), position = v_pos,
             name = coalesce(v_name, d.name)
       where d.id = v_id;
    end if;
    v_keep := v_keep || v_id;
    v_pos := v_pos + 1;
  end loop;
  delete from public.event_documents d
   where d.competition_id = p_comp and not (d.id = any (v_keep));
  -- A document no longer where-needed can't stay "not needed".
  delete from public.event_stand_documents x
   using public.event_documents d
   where d.id = x.document_id and d.competition_id = p_comp and not d.where_needed
     and x.state = 'not_needed';
  perform public.write_audit('events.document_checklist', 'competition:' || p_comp, null,
    jsonb_build_object('documents', jsonb_array_length(v_items)), null);
end
$$;

/**
 * Ticks one document of a project at project approval: present, missing or (where needed only)
 * not needed; null takes the tick away. The organiser and the event's judges.
 */
create function public.tick_stand_document(p_stand uuid, p_document uuid, p_state text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_where boolean;
begin
  select s.competition_id into v_comp from public.event_stands s where s.id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  if not (public.confirms_results(v_comp)
          or (public.current_adult() is not null and public.can_judge(v_comp))) then
    raise exception 'only the event''s organiser and judges tick documents' using errcode = '42501';
  end if;
  if not public.document_checklist_on(v_comp) then
    raise exception 'event document checklist is switched off for this event'
      using errcode = '42501';
  end if;
  select d.where_needed into v_where from public.event_documents d
   where d.id = p_document and d.competition_id = v_comp;
  if v_where is null then raise exception 'no such document' using errcode = '22023'; end if;
  if p_state is null then
    delete from public.event_stand_documents
     where stand_id = p_stand and document_id = p_document;
    return;
  end if;
  if p_state not in ('present', 'missing', 'not_needed') then
    raise exception 'a document is present, missing or not needed' using errcode = '22023';
  end if;
  if p_state = 'not_needed' and not v_where then
    raise exception 'this document is always needed' using errcode = '22023';
  end if;
  insert into public.event_stand_documents (stand_id, document_id, state, checked_by)
  values (p_stand, p_document, p_state, public.current_adult())
  on conflict (stand_id, document_id)
    do update set state = excluded.state, checked_by = excluded.checked_by, checked_at = now();
end
$$;

/**
 * The exhibition (migrations 0296, 0411, 0412), now with the document checklist (EV-89): the
 * event's documents for everyone who may see it, and each project's ticks for the organiser and
 * the event's judges.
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
revoke all on function public.document_checklist_on(uuid),
  public.save_document_checklist(uuid, jsonb), public.tick_stand_document(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.save_document_checklist(uuid, jsonb),
  public.tick_stand_document(uuid, uuid, text) to authenticated;
