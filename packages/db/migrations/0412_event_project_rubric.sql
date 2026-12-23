-- Event builder EV-SF, second part (EV-SF-b1; docs/specs/event-builder.md EV-86, EV-88; owner
-- 2026-12-23): the project judging rubric, a shopping-list block with its own module (EV-50) and
-- price item (EV-47; free until the owner sets a price, never priced on our own or class events,
-- EV-48). It builds on the exhibition's stand judging (migration 0296) and the medal bands
-- (migration 0411).
--
-- EV-88: the organiser starts from the project rubric template (six criteria with weights, kept
--   in packages/events; the page sends the names in the organiser's language) or their own
--   criteria, and gives each criterion a weight. Several judges score each project, criterion by
--   criterion. A project's computed mark is, over the criteria, the judges' average as a share of
--   the criterion's points times its weight, added up and divided by the weights (a percentage);
--   with any criterion left without a weight, it is the plain mark of migration 0296 as a
--   percentage. The final mark is the computed mark (average), or, when the organiser chooses
--   moderated, the head judge's moderated mark where one is given. The head judge (an organiser,
--   or a judge marked head) moderates and locks: once locked, no judge scores and nobody
--   moderates until the head judge unlocks. Medal bands read the final mark.
-- Threat notes:
--   * Only the organiser changes the rubric, the weights and the way the final mark is worked
--     out; only a head judge moderates and locks; each while the module is on. Every change is
--     audited.
--   * The rubric can't be replaced once a judge has scored, so scores never move between
--     criteria. Locking is checked by the database in score_stand, not only by the page.
--   * Moderated and computed marks go to head judges and the organiser before results show;
--     to everyone else the final mark follows the exhibition's rules (published, bands only).
--   * No children's data: projects are stands, named as before.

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

alter table public.competitions
  add column rubric_mode text not null default 'average'
    check (rubric_mode in ('average', 'moderated')),
  add column rubric_locked_at timestamptz;

create table public.event_stand_moderation (
  stand_id uuid primary key references public.event_stands (id) on delete cascade,
  percent numeric(5, 2) not null check (percent between 0 and 100),
  moderated_by uuid references auth.users (id) on delete set null,
  moderated_at timestamptz not null default now()
);
alter table public.event_stand_moderation enable row level security;
revoke all on public.event_stand_moderation from public, anon, authenticated;

/** The organiser changes the rubric only while both the exhibition and the rubric are on. */
create function public.project_rubric_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_project_rubric') then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
  if (select c.rubric_locked_at from public.competitions c where c.id = p_comp) is not null then
    raise exception 'the results are locked: the head judge unlocks them first'
      using errcode = '22023';
  end if;
end
$$;

/**
 * Each stand's computed mark (a percentage, weighted when the rubric is on and every criterion
 * has a weight) and its final mark (the moderated mark when the event uses moderated marks and
 * one is given). Null for a stand no judge has scored.
 */
create function public.stand_final(p_comp uuid)
returns table (stand_id uuid, computed numeric, final numeric, moderated numeric)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rubric boolean := public.event_module_on(p_comp, 'event_project_rubric');
  v_weighted boolean;
  v_weights numeric;
  v_max numeric;
  v_mode text;
begin
  select c.rubric_mode into v_mode from public.competitions c where c.id = p_comp;
  select sum(k.weight), sum(k.max_points), bool_and(k.weight is not null) and count(*) > 0
    into v_weights, v_max, v_weighted
    from public.event_stand_criteria k where k.competition_id = p_comp;
  v_weighted := v_rubric and coalesce(v_weighted, false);
  return query
  select r.stand_id,
         r.computed,
         case when v_rubric and v_mode = 'moderated' and m.percent is not null then m.percent
              else r.computed end,
         case when v_rubric then m.percent end
    from (
      select s.id as stand_id,
             case
               when not exists (select 1 from public.event_stand_scores x where x.stand_id = s.id)
                 then null
               when v_weighted then round(coalesce((
                 select sum(a.avg_points / k.max_points * k.weight)
                   from public.event_stand_criteria k
                   join (select x.criterion_id, avg(x.points) as avg_points
                           from public.event_stand_scores x
                          where x.stand_id = s.id group by x.criterion_id) a
                     on a.criterion_id = k.id), 0) * 100 / v_weights, 2)
               when coalesce(v_max, 0) > 0 then round(coalesce((
                 select sum(a.avg_points) from (
                   select avg(x.points) as avg_points from public.event_stand_scores x
                    where x.stand_id = s.id group by x.criterion_id) a), 0) * 100 / v_max, 2)
             end as computed
        from public.event_stands s
       where s.competition_id = p_comp
    ) r
    left join public.event_stand_moderation m on m.stand_id = r.stand_id;
end
$$;

/**
 * Replaces the rubric with p_criteria ([{name, max_points, weight}], 1 to 8), while no judge has
 * scored. The page sends the template's criteria in the organiser's language, or their own.
 */
create function public.save_project_rubric(p_comp uuid, p_criteria jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  k jsonb;
  v_pos integer := 0;
  v_name text;
  v_max integer;
  v_weight integer;
  v_names text[] := '{}';
begin
  perform public.project_rubric_guard(p_comp);
  if jsonb_typeof(p_criteria) is distinct from 'array'
     or jsonb_array_length(p_criteria) not between 1 and 8 then
    raise exception 'a rubric has one to eight criteria' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_stand_scores x
               join public.event_stands s on s.id = x.stand_id
              where s.competition_id = p_comp) then
    raise exception 'judges have scored already: change the weights instead'
      using errcode = '22023';
  end if;
  for k in select value from jsonb_array_elements(p_criteria) loop
    v_name := btrim(coalesce(k ->> 'name', ''));
    if char_length(v_name) not between 2 and 60 then
      raise exception 'a criterion''s name is 2 to 60 letters' using errcode = '22023';
    end if;
    if public.words_flagged(v_name) then
      raise exception 'the criterion has a word that isn''t allowed' using errcode = '22023';
    end if;
    if lower(v_name) = any (v_names) then
      raise exception 'each criterion once' using errcode = '22023';
    end if;
    v_names := v_names || lower(v_name);
    if jsonb_typeof(k -> 'max_points') <> 'number' or jsonb_typeof(k -> 'weight') <> 'number' then
      raise exception 'a criterion is worth 1 to 20 points, weighted 1 to 100'
        using errcode = '22023';
    end if;
    v_max := (k ->> 'max_points')::numeric;
    v_weight := (k ->> 'weight')::numeric;
    if (k ->> 'max_points')::numeric <> v_max or v_max not between 1 and 20
       or (k ->> 'weight')::numeric <> v_weight or v_weight not between 1 and 100 then
      raise exception 'a criterion is worth 1 to 20 points, weighted 1 to 100'
        using errcode = '22023';
    end if;
  end loop;
  delete from public.event_stand_criteria c where c.competition_id = p_comp;
  for k in select value from jsonb_array_elements(p_criteria) loop
    v_pos := v_pos + 1;
    insert into public.event_stand_criteria (competition_id, name, max_points, weight, position)
    values (p_comp, btrim(k ->> 'name'), (k ->> 'max_points')::int, (k ->> 'weight')::int, v_pos);
  end loop;
  perform public.write_audit('events.project_rubric', 'competition:' || p_comp, null,
    jsonb_build_object('criteria', jsonb_array_length(p_criteria)), null);
end
$$;

/** A criterion's weight, 1 to 100, or null for none (then marks aren't weighted). */
create function public.save_criterion_weight(p_comp uuid, p_id uuid, p_weight integer)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.project_rubric_guard(p_comp);
  if p_weight is not null and p_weight not between 1 and 100 then
    raise exception 'a weight is 1 to 100' using errcode = '22023';
  end if;
  update public.event_stand_criteria k set weight = p_weight
   where k.id = p_id and k.competition_id = p_comp returning k.id into v_id;
  if v_id is null then raise exception 'no such criterion' using errcode = '22023'; end if;
  perform public.write_audit('events.criterion_weight', 'competition:' || p_comp, null,
    jsonb_build_object('criterion', p_id, 'weight', p_weight), null);
end
$$;

/** How the final mark is worked out: 'average' (the judges' marks) or 'moderated'. */
create function public.set_rubric_mode(p_comp uuid, p_mode text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.project_rubric_guard(p_comp);
  if p_mode is null or p_mode not in ('average', 'moderated') then
    raise exception 'the final mark is the average or the moderated mark' using errcode = '22023';
  end if;
  update public.competitions c set rubric_mode = p_mode where c.id = p_comp;
  perform public.write_audit('events.rubric_mode', 'competition:' || p_comp, null,
    jsonb_build_object('mode', p_mode), null);
end
$$;

/** The head judge's checks: a head judge here, with the exhibition and the rubric on. */
create function public.head_judge_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.current_adult() is null or not public.is_head_judge(p_comp) then
    raise exception 'only the head judge moderates and locks results' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_exhibition')
     or not public.event_module_on(p_comp, 'event_project_rubric') then
    raise exception 'event project rubric is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** The head judge's moderated mark for a project, a percentage (null takes it away). */
create function public.moderate_stand(p_stand uuid, p_percent numeric) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  c public.competitions;
begin
  select s.competition_id into v_comp from public.event_stands s where s.id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  perform public.head_judge_guard(v_comp);
  select * into c from public.competitions where id = v_comp;
  if c.rubric_locked_at is not null then
    raise exception 'the results are locked: the head judge unlocks them first'
      using errcode = '22023';
  end if;
  if c.rubric_mode <> 'moderated' then
    raise exception 'this event uses the judges'' average: the organiser chooses moderated marks'
      using errcode = '22023';
  end if;
  if p_percent is null then
    delete from public.event_stand_moderation m where m.stand_id = p_stand;
  else
    if p_percent not between 0 and 100 or p_percent <> round(p_percent, 2) then
      raise exception 'a moderated mark is 0 to 100%%' using errcode = '22023';
    end if;
    if not exists (select 1 from public.event_stand_scores x where x.stand_id = p_stand) then
      raise exception 'no judge has scored this project yet' using errcode = '22023';
    end if;
    insert into public.event_stand_moderation (stand_id, percent, moderated_by)
    values (p_stand, p_percent, public.current_adult())
    on conflict (stand_id) do update
      set percent = excluded.percent, moderated_by = excluded.moderated_by,
          moderated_at = now();
  end if;
  perform public.write_audit('events.moderate_stand', 'competition:' || v_comp, null,
    jsonb_build_object('stand', p_stand, 'percent', p_percent), null);
end
$$;

/** The head judge locks (or unlocks) the results: no scoring or moderating while locked. */
create function public.lock_stand_results(p_comp uuid, p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.head_judge_guard(p_comp);
  update public.competitions c
     set rubric_locked_at = case when coalesce(p_on, false) then now() end
   where c.id = p_comp;
  perform public.write_audit('events.lock_stand_results', 'competition:' || p_comp, null,
    jsonb_build_object('locked', coalesce(p_on, false)), null);
end
$$;

/** A judge's scores (migration 0296), now refused while the head judge has locked the results. */
create or replace function public.score_stand(p_stand uuid, p_scores jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_judge uuid := public.require_adult();
  r record;
begin
  select competition_id into v_comp from public.event_stands where id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  if not public.can_judge(v_comp) then
    raise exception 'only the event''s judges score stands' using errcode = '42501';
  end if;
  if not public.event_module_on(v_comp, 'event_exhibition') then
    raise exception 'event exhibition is switched off for this event' using errcode = '42501';
  end if;
  if (select c.stand_results_at from public.competitions c where c.id = v_comp) is not null then
    raise exception 'the results are published: the organiser unpublishes them to change scores'
      using errcode = '22023';
  end if;
  if (select c.rubric_locked_at from public.competitions c where c.id = v_comp) is not null then
    raise exception 'the results are locked: the head judge unlocks them first'
      using errcode = '22023';
  end if;
  for r in select key, value from jsonb_each_text(coalesce(p_scores, '{}'::jsonb)) loop
    if not exists (select 1 from public.event_stand_criteria k
                    where k.id = r.key::uuid and k.competition_id = v_comp
                      and r.value::int between 0 and k.max_points) then
      raise exception 'each score is 0 to its criterion''s points' using errcode = '22023';
    end if;
    insert into public.event_stand_scores (stand_id, criterion_id, judge, points)
    values (p_stand, r.key::uuid, v_judge, r.value::int)
    on conflict (stand_id, criterion_id, judge)
      do update set points = excluded.points, updated_at = now();
  end loop;
end
$$;

/**
 * The exhibition (migrations 0296, 0411), now with the project rubric: each criterion's weight,
 * how the final mark is worked out, whether results are locked, and each stand's final mark (a
 * percentage) under the same rules as its mark. Head judges and the organiser also get the
 * computed and moderated marks; medal bands read the final mark.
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

revoke all on function public.project_rubric_guard(uuid), public.stand_final(uuid),
  public.save_project_rubric(uuid, jsonb), public.save_criterion_weight(uuid, uuid, integer),
  public.set_rubric_mode(uuid, text), public.head_judge_guard(uuid),
  public.moderate_stand(uuid, numeric), public.lock_stand_results(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.save_project_rubric(uuid, jsonb),
  public.save_criterion_weight(uuid, uuid, integer), public.set_rubric_mode(uuid, text),
  public.moderate_stand(uuid, numeric), public.lock_stand_results(uuid, boolean)
  to authenticated;
