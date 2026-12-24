-- Event builder EV-SF, levels that feed the next one, first part (EV-SF-d1; docs/specs/
-- event-builder.md EV-86, EV-90): an event marked as a round of a series (school, district,
-- regional, provincial or national) and the projects chosen to go through to the next round,
-- a shopping-list block with its own module (EV-50) and price item (EV-47; free until the owner
-- sets a price, never priced on our own or class events, EV-48). It builds on the exhibition
-- (migration 0296), medal bands (0411) and the project rubric's final mark (0412).
--
-- EV-90: the organiser marks the event's round level and how projects go through: every project
--   in the chosen medal bands, or the top N by final mark (projects with equal marks both go).
--   The organiser may also put a project through or take it off by hand (for example a team that
--   can't travel); each choice is audited. Who goes through shows with the results once they are
--   published, and to the organiser before. Per category once categories come (EV-SF-e, EV-SF-g).
--   Inviting the chosen projects into the next round's event, which may be another
--   organisation's, and carrying each project's category, documents and team forward with the
--   families' consent is EV-SF-d2: nothing about a learner moves in this part.
-- Threat notes:
--   * Only the event's organiser (confirms_results) sets the round and the choices, and only while
--     the exhibition and rounds modules are on; the database checks every rule.
--   * No children's data: the choice belongs to a project (a stand), not to a learner.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_rounds', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_rounds', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_rounds');
insert into public.event_services (id, kind, module) values ('rounds', 'block', 'event_rounds');

alter table public.competitions
  add column round_level text check (round_level in ('school', 'district', 'regional',
    'provincial', 'national')),
  -- {"by": "band", "bands": [...]} or {"by": "top", "n": 1 to 100}; null: none chosen yet.
  add column go_through jsonb;

-- The organiser's own choice for a project, over the rule: true goes through, false doesn't.
create table public.event_stand_go_through (
  stand_id uuid primary key references public.event_stands (id) on delete cascade,
  goes boolean not null,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.event_stand_go_through enable row level security;
revoke all on public.event_stand_go_through from public, anon, authenticated;

/**
 * Each project of the event and whether it goes through to the next round: by the rule (its
 * band, or its place by final mark with ties kept together) unless the organiser chose by hand.
 * goes is null while the event has no rule.
 */
create function public.stand_goes_through(p_comp uuid)
returns table (stand_id uuid, goes boolean, by_rule boolean, set_by_hand boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
begin
  select c.go_through into v_rule from public.competitions c where c.id = p_comp;
  return query
  select r.stand_id,
         case when v_rule is null then null else coalesce(o.goes, r.by_rule) end,
         r.by_rule,
         o.stand_id is not null
    from (
      select f.stand_id,
             case
               when v_rule is null or f.final is null then false
               when v_rule ->> 'by' = 'band'
                 then coalesce(public.medal_band(p_comp, f.final)
                               in (select jsonb_array_elements_text(v_rule -> 'bands')), false)
               else rank() over (order by f.final desc nulls last) <= (v_rule ->> 'n')::int
             end as by_rule
        from public.stand_final(p_comp) f
    ) r
    left join public.event_stand_go_through o on o.stand_id = r.stand_id;
end
$$;

/**
 * Sets the event's round level (null for none) and how projects go through (p_rule as above, or
 * null for none yet). The organiser only.
 */
create function public.save_event_round(p_comp uuid, p_level text, p_rule jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_rule jsonb := nullif(p_rule, 'null'::jsonb);
  v_n numeric;
  v_bands text[];
begin
  perform public.exhibition_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_rounds') then
    raise exception 'event rounds is switched off for this event' using errcode = '42501';
  end if;
  if p_level is not null and p_level not in ('school', 'district', 'regional', 'provincial',
       'national') then
    raise exception 'a round is school, district, regional, provincial or national'
      using errcode = '22023';
  end if;
  if v_rule is not null then
    if jsonb_typeof(v_rule) <> 'object' or v_rule ->> 'by' not in ('band', 'top') then
      raise exception 'projects go through by band or by the top places' using errcode = '22023';
    end if;
    if v_rule ->> 'by' = 'band' then
      if jsonb_typeof(v_rule -> 'bands') <> 'array' then
        raise exception 'choose the bands that go through' using errcode = '22023';
      end if;
      select array_agg(distinct b) into v_bands
        from jsonb_array_elements_text(v_rule -> 'bands') b;
      if v_bands is null or cardinality(v_bands) <> jsonb_array_length(v_rule -> 'bands')
         or not v_bands <@ array['gold', 'silver', 'bronze', 'commended'] then
        raise exception 'choose the bands that go through' using errcode = '22023';
      end if;
      v_rule := jsonb_build_object('by', 'band', 'bands', (
        select jsonb_agg(k order by array_position(array['gold', 'silver', 'bronze', 'commended'], k))
          from unnest(v_bands) k));
    else
      if jsonb_typeof(v_rule -> 'n') <> 'number' then
        raise exception 'the top 1 to 100 projects go through' using errcode = '22023';
      end if;
      v_n := (v_rule ->> 'n')::numeric;
      if v_n <> trunc(v_n) or v_n not between 1 and 100 then
        raise exception 'the top 1 to 100 projects go through' using errcode = '22023';
      end if;
      v_rule := jsonb_build_object('by', 'top', 'n', v_n::int);
    end if;
  end if;
  update public.competitions c set round_level = p_level, go_through = v_rule
   where c.id = p_comp;
  perform public.write_audit('events.round', 'competition:' || p_comp, null,
    jsonb_build_object('level', p_level, 'rule', v_rule), null);
end
$$;

/**
 * The organiser puts a project through (true) or takes it off (false) by hand; null goes back to
 * the rule.
 */
create function public.set_stand_goes_through(p_stand uuid, p_goes boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
begin
  select s.competition_id into v_comp from public.event_stands s where s.id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  perform public.exhibition_guard(v_comp);
  if not public.event_module_on(v_comp, 'event_rounds') then
    raise exception 'event rounds is switched off for this event' using errcode = '42501';
  end if;
  if p_goes is null then
    delete from public.event_stand_go_through where stand_id = p_stand;
  else
    insert into public.event_stand_go_through (stand_id, goes, set_by)
    values (p_stand, p_goes, public.current_adult())
    on conflict (stand_id)
      do update set goes = excluded.goes, set_by = excluded.set_by, set_at = now();
  end if;
  perform public.write_audit('events.goes_through', 'stand:' || p_stand, null,
    jsonb_build_object('goes', p_goes), null);
end
$$;

/**
 * The exhibition (migrations 0296, 0411, 0412, 0421, 0425), now with the round (EV-SF-d1): the
 * event's round level and rule for everyone who may see it, and each project's going through
 * once results are published (to the organiser before), with whether the organiser chose by hand.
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
  v_round boolean;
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
  v_round := v_on and public.event_module_on(p_comp, 'event_rounds');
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
    'round_on', v_round,
    'round_level', case when v_round then c.round_level end,
    'go_through', case when v_round then c.go_through end,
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
                'goes', case when v_round and c.go_through is not null and v_shown
                          then g.goes end,
                'goes_set', case when v_round and v_edit then g.set_by_hand end,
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
                left join public.stand_goes_through(p_comp) g on g.stand_id = s.id
               where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'teams', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name) order by lower(t.name)), '[]')
               from public.competition_teams t where t.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;
revoke all on function public.stand_goes_through(uuid),
  public.save_event_round(uuid, text, jsonb), public.set_stand_goes_through(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.save_event_round(uuid, text, jsonb),
  public.set_stand_goes_through(uuid, boolean) to authenticated;
