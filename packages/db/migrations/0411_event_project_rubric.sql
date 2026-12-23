-- Event builder EV-SF, second part (EV-SF-b1; docs/specs/event-builder.md EV-86, EV-88; owner
-- 2026-12-23): the project judging rubric, a shopping-list block with its own module (EV-50) and
-- price item (EV-47; free until the owner sets a price, never priced on our own or class events,
-- EV-48).
--
-- EV-88: the exhibition's rubric (migration 0296) gets weights and a chief judge.
--   * Weights: each criterion has a weight (1 to 100); left unset, its weight is its points, so an
--     event without weights keeps the mark it had. A stand's average is, over the criteria, the
--     judges' average as a share of the criterion's points, times its weight, over all weights, as
--     a percentage.
--   * The reviewed template (packages/events PROJECT_RUBRIC: introduction, method, results and
--     discussion, limitations and conclusion, originality and creativity, communication with the
--     interview) is put in place by the organiser before any scores, in the page's language; the
--     organiser can still change each name, points and weight.
--   * Several judges score each project, as before. The chief judge (a head judge, migration 0050,
--     or the organiser) may give a project a moderated mark; the final mark is the moderated mark
--     where there is one, else the average. The chief judge locks the results: then no scores,
--     criteria or moderated marks change until they unlock. Moderating and locking are audited.
--   * Medal bands (migration 0410) read the final mark.
-- Threat notes:
--   * Only the organiser changes the rubric and weights; only a head judge or the organiser
--     moderates and locks; the database checks every mark (0 to 100) and the lock (triggers, so
--     every path to the scores is covered).
--   * Before publishing, the averages and moderated marks go only to the organiser and the head
--     judges; bands only (migration 0410) still keeps the marks from everyone but the organiser.
--   * No children's data.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_project_rubric', 'competitions', 'addon', null, '{competitions}', null, null, false,
   null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_project_rubric', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_project_rubric');
insert into public.event_services (id, kind, module)
values ('project_rubric', 'block', 'event_project_rubric');

alter table public.event_stand_criteria
  add column weight integer check (weight between 1 and 100);
alter table public.competitions add column rubric_locked_at timestamptz;

create table public.event_stand_moderation (
  stand_id uuid primary key references public.event_stands (id) on delete cascade,
  percent numeric(5, 1) not null check (percent between 0 and 100),
  moderated_by uuid references auth.users (id) on delete set null,
  moderated_at timestamptz not null default now()
);
alter table public.event_stand_moderation enable row level security;
revoke all on public.event_stand_moderation from public, anon, authenticated;

/** Is the project judging rubric on for this event? */
create function public.project_rubric_on(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_module_on(p_comp, 'event_project_rubric')
$$;

/** Are this event's results locked by the chief judge (with the rubric on)? */
create function public.rubric_locked(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.project_rubric_on(p_comp)
     and (select c.rubric_locked_at is not null from public.competitions c where c.id = p_comp)
$$;

/** Locked results refuse new or changed scores, criteria and moderated marks. */
create function public.refuse_when_rubric_locked() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  -- A cascade (a stand or the event being deleted) is never refused.
  if pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'event_stand_criteria' then
    v_comp := coalesce(new.competition_id, old.competition_id);
  else
    select s.competition_id into v_comp from public.event_stands s
     where s.id = coalesce(new.stand_id, old.stand_id);
  end if;
  if v_comp is not null and public.rubric_locked(v_comp) then
    raise exception 'the chief judge has locked the results' using errcode = '22023';
  end if;
  return coalesce(new, old);
end
$$;
create trigger event_stand_scores_locked before insert or update or delete
  on public.event_stand_scores for each row execute function public.refuse_when_rubric_locked();
create trigger event_stand_criteria_locked before insert or update or delete
  on public.event_stand_criteria for each row execute function public.refuse_when_rubric_locked();
create trigger event_stand_moderation_locked before insert or update or delete
  on public.event_stand_moderation for each row
  execute function public.refuse_when_rubric_locked();

/**
 * Each stand's average (weighted with the rubric on; each criterion's weight its points
 * otherwise), its moderated mark (with the rubric on) and its final mark, all as percentages, and
 * how many judges scored it. A stand nobody scored and nobody moderated has no final mark.
 */
create function public.stand_final_marks(p_comp uuid)
returns table (stand_id uuid, average numeric, moderated numeric, final numeric, judges integer)
language sql stable security definer
set search_path = ''
as $$
  with w as (
    select k.id, k.max_points,
           case when public.project_rubric_on(p_comp) then coalesce(k.weight, k.max_points)
                else k.max_points end as weight
      from public.event_stand_criteria k where k.competition_id = p_comp),
  total as (select sum(w.weight) as weight from w),
  a as (
    select s.id,
           (select count(distinct x.judge)::int from public.event_stand_scores x
             where x.stand_id = s.id) as judges,
           (select round(100 * sum(coalesce(g.avg_points, 0) / w.max_points * w.weight)
                     / nullif((select total.weight from total), 0), 1)
              from w left join (select x.criterion_id, avg(x.points) as avg_points
                                  from public.event_stand_scores x
                                 where x.stand_id = s.id group by x.criterion_id) g
                on g.criterion_id = w.id) as average,
           case when public.project_rubric_on(p_comp)
                then (select m.percent from public.event_stand_moderation m
                       where m.stand_id = s.id) end as moderated
      from public.event_stands s where s.competition_id = p_comp)
  select a.id,
         case when a.judges > 0 then a.average end,
         a.moderated,
         coalesce(a.moderated, case when a.judges > 0 then a.average end),
         a.judges
    from a
$$;

/** The organiser sets a criterion's weight (1 to 100, or null for its points). */
create function public.set_criterion_weight(p_comp uuid, p_id uuid, p_weight integer)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  if not public.project_rubric_on(p_comp) then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
  if p_weight is not null and p_weight not between 1 and 100 then
    raise exception 'a weight is 1 to 100' using errcode = '22023';
  end if;
  update public.event_stand_criteria k set weight = p_weight
   where k.id = p_id and k.competition_id = p_comp;
  if not found then raise exception 'no such criterion' using errcode = '22023'; end if;
end
$$;

/**
 * Puts the project rubric in place (p_criteria: [{name, max_points, weight}], the reviewed
 * template in the page's language), replacing the event's criteria; only before any scores.
 */
create function public.apply_project_rubric(p_comp uuid, p_criteria jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_pos integer := 0;
  v_name text;
  v_max integer;
  v_weight integer;
begin
  perform public.exhibition_guard(p_comp);
  if not public.project_rubric_on(p_comp) then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
  if exists (select 1 from public.event_stand_scores x
               join public.event_stands s on s.id = x.stand_id
              where s.competition_id = p_comp) then
    raise exception 'judges have scored already: change the criteria one by one'
      using errcode = '22023';
  end if;
  if jsonb_typeof(p_criteria) <> 'array' or jsonb_array_length(p_criteria) not between 1 and 8
  then
    raise exception 'a rubric has one to eight criteria' using errcode = '22023';
  end if;
  delete from public.event_stand_criteria k where k.competition_id = p_comp;
  for r in select value from jsonb_array_elements(p_criteria) loop
    v_name := btrim(coalesce(r ->> 'name', ''));
    v_max := case when jsonb_typeof(r -> 'max_points') = 'number'
                  then (r ->> 'max_points')::numeric::integer end;
    v_weight := case when jsonb_typeof(r -> 'weight') = 'number'
                     then (r ->> 'weight')::numeric::integer end;
    if char_length(v_name) not between 2 and 60 or public.words_flagged(v_name) then
      raise exception 'each criterion has a name of 2 to 60 letters' using errcode = '22023';
    end if;
    if v_max is null or v_max not between 1 and 20 then
      raise exception 'a criterion is worth 1 to 20 points' using errcode = '22023';
    end if;
    if v_weight is not null and v_weight not between 1 and 100 then
      raise exception 'a weight is 1 to 100' using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
    insert into public.event_stand_criteria (competition_id, name, max_points, weight, position)
    values (p_comp, v_name, v_max, v_weight, v_pos);
  end loop;
  perform public.write_audit('events.project_rubric', 'competition:' || p_comp, null,
    jsonb_build_object('criteria', v_pos), null);
end
$$;

/** The chief judge's moderated mark for a project (0 to 100, one decimal), or null to clear it. */
create function public.moderate_stand(p_stand uuid, p_percent numeric) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  perform public.require_adult();
  select s.competition_id into v_comp from public.event_stands s where s.id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  if not public.is_head_judge(v_comp) then
    raise exception 'only the chief judge moderates marks' using errcode = '42501';
  end if;
  if not public.project_rubric_on(v_comp) then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
  if (select c.stand_results_at from public.competitions c where c.id = v_comp) is not null then
    raise exception 'the results are published: the organiser unpublishes them to change marks'
      using errcode = '22023';
  end if;
  if p_percent is null then
    delete from public.event_stand_moderation m where m.stand_id = p_stand;
  else
    if p_percent not between 0 and 100 or p_percent <> round(p_percent, 1) then
      raise exception 'a moderated mark is 0 to 100, with at most one decimal'
        using errcode = '22023';
    end if;
    insert into public.event_stand_moderation (stand_id, percent, moderated_by)
    values (p_stand, p_percent, public.current_adult())
    on conflict (stand_id) do update
      set percent = excluded.percent, moderated_by = excluded.moderated_by, moderated_at = now();
  end if;
  perform public.write_audit('events.moderate_stand', 'stand:' || p_stand, null,
    jsonb_build_object('percent', p_percent), null);
end
$$;

/** The chief judge locks (or unlocks) the results. */
create function public.lock_rubric_results(p_comp uuid, p_lock boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not public.is_head_judge(p_comp) then
    raise exception 'only the chief judge locks the results' using errcode = '42501';
  end if;
  if not public.project_rubric_on(p_comp) then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
  update public.competitions c
     set rubric_locked_at = case when coalesce(p_lock, false) then now() end
   where c.id = p_comp;
  perform public.write_audit('events.rubric_lock', 'competition:' || p_comp, null,
    jsonb_build_object('locked', coalesce(p_lock, false)), null);
end
$$;

/**
 * The exhibition (migrations 0296, 0410), now with the project rubric: each criterion's weight,
 * whether the results are locked and whether the caller is the chief judge, and each stand's
 * final mark as a percentage (the moderated mark, else the average), with its average and
 * moderated mark for the organiser and chief judge. Medal bands read the final mark.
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
  v_rubric boolean;
  v_shown boolean;
  v_bands_on boolean;
  v_marks boolean;
  c public.competitions;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  v_on := public.event_module_on(p_comp, 'event_exhibition');
  v_edit := public.confirms_results(p_comp);
  v_judge := public.current_adult() is not null and public.can_judge(p_comp);
  v_rubric := public.project_rubric_on(p_comp);
  v_head := v_rubric and public.current_adult() is not null and public.is_head_judge(p_comp);
  v_shown := v_edit or v_head or c.stand_results_at is not null;
  v_bands_on := public.event_module_on(p_comp, 'event_medal_bands') and c.medal_bands is not null;
  v_marks := v_shown and (v_edit or not (v_bands_on and c.bands_only));
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'can_judge', v_judge,
    'voting_open', v_on and c.peoples_choice_open,
    'published', c.stand_results_at is not null,
    'bands_on', public.event_module_on(p_comp, 'event_medal_bands'),
    'bands', case when v_bands_on then c.medal_bands else '[]'::jsonb end,
    'bands_only', v_bands_on and c.bands_only,
    'rubric_on', v_rubric,
    'locked', v_rubric and c.rubric_locked_at is not null,
    'can_moderate', v_head,
    'criteria', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', k.id, 'name', k.name, 'max_points', k.max_points,
                  'weight', case when v_rubric then coalesce(k.weight, k.max_points) end)
                  order by k.position, k.created_at), '[]')
                  from public.event_stand_criteria k where k.competition_id = p_comp)
                else '[]'::jsonb end,
    'stands', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'place', s.place, 'about', s.about,
                'team_id', s.team_id,
                'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                'mark', case when v_marks then r.mark end,
                'percent', case when v_marks then f.final end,
                'average', case when v_edit or v_head then f.average end,
                'moderated', case when v_edit or v_head then f.moderated end,
                'judges', case when v_shown then r.judges end,
                'votes', case when v_shown then r.votes end,
                'band', case when v_shown and v_bands_on
                             then public.medal_band(p_comp, f.final) end,
                'my_scores', case when v_judge then (select coalesce(jsonb_object_agg(
                               x.criterion_id, x.points), '{}')
                               from public.event_stand_scores x
                              where x.stand_id = s.id and x.judge = public.current_adult()) end)
                order by s.place nulls last, lower(s.name)), '[]')
                from public.event_stands s
                join public.stand_results(p_comp) r on r.stand_id = s.id
                join public.stand_final_marks(p_comp) f on f.stand_id = s.id
               where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'teams', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name) order by lower(t.name)), '[]')
               from public.competition_teams t where t.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;

revoke all on function public.project_rubric_on(uuid), public.rubric_locked(uuid),
  public.refuse_when_rubric_locked(), public.stand_final_marks(uuid),
  public.set_criterion_weight(uuid, uuid, integer), public.apply_project_rubric(uuid, jsonb),
  public.moderate_stand(uuid, numeric), public.lock_rubric_results(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.set_criterion_weight(uuid, uuid, integer),
  public.apply_project_rubric(uuid, jsonb), public.moderate_stand(uuid, numeric),
  public.lock_rubric_results(uuid, boolean)
  to authenticated;
