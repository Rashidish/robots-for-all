-- Event builder EV-k3d (docs/specs/event-builder.md EV-58): the post-event impact report block,
-- with its own module (EV-50) and price item (EV-47).
--
-- Figures: counts from the event's own records: teams registered and that came, learners who
--   took part (female and male), schools, categories, people checked in at the door, tickets,
--   staff and their shift hours, programme sessions, stands, awards, and the feedback survey's
--   answers and average stars. Counts of people under the minimum group size (impact reporting,
--   10) are withheld, female and male together, as in the exports. Never a name.
-- The story: the organiser's few words about the event (at most 1,000 letters; blocked words
--   refused).
-- Publishing: the organiser publishes the report: the figures are frozen as they are then, and
--   the story and those figures show on the event's public impact page to anyone who can see the
--   event. Taking it back hides it again. Publishing is audited.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_impact', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_impact', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_impact');
insert into public.event_services (id, kind, module) values ('impact_report', 'block', 'event_impact');

alter table public.competitions
  add column impact_story text check (char_length(impact_story) <= 1000),
  add column impact_snapshot jsonb,
  add column impact_published_at timestamptz;

/** Only the event's organiser works on its impact report, and only while its module is on. */
create function public.impact_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser makes its impact report' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_impact') then
    raise exception 'the impact report is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** The event's figures now (counts only; people under the minimum group size withheld). */
create function public.event_impact_figures(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int := (select s.min_group from public.report_settings s);
  v_any_checked boolean := exists (select 1 from public.competition_teams t
                                    where t.competition_id = p_comp and t.checked_in is not null);
  v_people int;
  v_f int;
  v_m int;
  v_door int;
  v_tickets int;
begin
  -- Learners (and guest members) of the teams that came (every team before check-in starts).
  with came as (
    select t.id from public.competition_teams t
     where t.competition_id = p_comp and (not v_any_checked or t.checked_in in ('here', 'late'))
  ), people as (
    select l.gender from came c
      join public.competition_team_members m on m.team_id = c.id
      join public.learners l on l.id = m.learner_id
    union all
    select gm.gender from came c
      join public.competition_teams t on t.id = c.id
      join public.guest_members gm on gm.team_id = t.guest_team_id
  )
  select count(*), count(*) filter (where gender = 'female'), count(*) filter (where gender = 'male')
    into v_people, v_f, v_m from people;
  select count(distinct e.id) into v_door
    from public.event_passes e join public.event_pass_scans s on s.pass_id = e.id
   where e.competition_id = p_comp and e.kind in ('ticket', 'staff') and s.direction = 'in';
  select count(*) into v_tickets from public.event_passes e
   where e.competition_id = p_comp and e.kind = 'ticket' and e.cancelled_at is null;
  return jsonb_build_object(
    'teams', (select count(*) from public.competition_teams t where t.competition_id = p_comp),
    'teams_arrived', (select count(*) from public.competition_teams t
                       where t.competition_id = p_comp
                         and (not v_any_checked or t.checked_in in ('here', 'late'))),
    'participants', case when v_people >= v_min then v_people end,
    'female', case when v_f >= v_min and v_m >= v_min then v_f end,
    'male', case when v_f >= v_min and v_m >= v_min then v_m end,
    'schools', (select count(distinct k.organisation_id) from public.competition_teams t
                  join public.classes k on k.id = t.class_id
                 where t.competition_id = p_comp)
               + (select count(distinct lower(btrim(g.school))) from public.competition_teams t
                    join public.guest_teams g on g.id = t.guest_team_id
                   where t.competition_id = p_comp),
    'categories', (select count(distinct public.team_category(t.id)) from public.competition_teams t
                    where t.competition_id = p_comp),
    'people_at_door', case when v_door >= v_min then v_door end,
    'tickets', case when v_tickets >= v_min then v_tickets end,
    'staff', (select count(*) from public.competition_judges j where j.competition_id = p_comp),
    'shift_hours', (select coalesce(round(sum(extract(epoch from s.ends_at - s.starts_at) / 3600), 1), 0)
                      from public.event_shift_people p
                      join public.event_shifts s on s.id = p.shift_id
                     where p.competition_id = p_comp),
    'sessions', (select count(*) from public.event_sessions s where s.competition_id = p_comp),
    'stands', (select count(*) from public.event_stands s where s.competition_id = p_comp),
    'awards', (select count(*) from public.competition_awards a
                where a.competition_id = p_comp and a.revoked_at is null
                  and (a.place is not null or a.award_kind is not null))
              + (select count(*) from public.competition_guest_awards a
                  where a.competition_id = p_comp and a.revoked_at is null
                    and (a.place is not null or a.award_kind is not null)),
    'feedback_answers', (select case when count(*) >= v_min then count(*) end
                           from public.event_feedback_responses r where r.competition_id = p_comp),
    'feedback_stars', (select case when count(*) >= v_min then round(avg(a.stars), 1) end
                         from public.event_feedback_answers a
                         join public.event_feedback_questions q on q.id = a.question_id
                        where q.competition_id = p_comp and a.stars is not null),
    'min_group', v_min);
end
$$;

/** The organiser's report: today's figures, the story, and what is published. */
create function public.event_impact(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_on boolean := public.event_module_on(p_comp, 'event_impact');
begin
  if not public.confirms_results(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'figures', case when v_on then public.event_impact_figures(p_comp) end,
    'story', c.impact_story,
    'published_at', c.impact_published_at,
    'published', c.impact_snapshot);
end
$$;

/** The published report for anyone who can see the event; null when there is none. */
create function public.event_impact_public(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when c.impact_published_at is not null
                   and public.event_module_on(c.id, 'event_impact')
                   and public.can_see_competition(c.id)
              then jsonb_build_object('id', c.id, 'name', c.name, 'story', c.impact_story,
                     'figures', c.impact_snapshot, 'published_at', c.impact_published_at) end
    from public.competitions c where c.id = p_comp
$$;

/** The events the caller can see with a published impact report (for the card's link). */
create function public.events_with_impact() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
    from public.competitions c
   where c.impact_published_at is not null
     and public.event_module_on(c.id, 'event_impact')
     and public.can_see_competition(c.id)
$$;

/** The organiser's story (blank clears it). While published, the public page shows the new one. */
create function public.save_impact_story(p_comp uuid, p_story text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_story text := nullif(btrim(coalesce(p_story, '')), '');
begin
  perform public.impact_guard(p_comp);
  if char_length(coalesce(v_story, '')) > 1000 then
    raise exception 'the story is at most 1,000 letters' using errcode = '22023';
  end if;
  if public.words_flagged(v_story) then
    raise exception 'the story has a word that isn''t allowed' using errcode = '22023';
  end if;
  update public.competitions c set impact_story = v_story where c.id = p_comp;
end
$$;

/** Publishes the report with today's figures (p_on), or takes it back. Audited. */
create function public.publish_event_impact(p_comp uuid, p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.impact_guard(p_comp);
  if p_on then
    update public.competitions c
       set impact_snapshot = public.event_impact_figures(p_comp), impact_published_at = now()
     where c.id = p_comp;
  else
    update public.competitions c set impact_snapshot = null, impact_published_at = null
     where c.id = p_comp;
  end if;
  perform public.write_audit('events.impact_report', 'competition:' || p_comp, null,
    jsonb_build_object('published', p_on), null);
end
$$;

revoke all on function public.impact_guard(uuid), public.event_impact_figures(uuid),
  public.event_impact(uuid), public.event_impact_public(uuid), public.events_with_impact(),
  public.save_impact_story(uuid, text), public.publish_event_impact(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.event_impact_public(uuid), public.events_with_impact()
  to anon, authenticated;
grant execute on function public.event_impact(uuid), public.save_impact_story(uuid, text),
  public.publish_event_impact(uuid, boolean)
  to authenticated;
