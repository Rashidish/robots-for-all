-- Event builder EV-k3a (docs/specs/event-builder.md EV-58): the exhibition block, with its own
-- module (EV-50) and price item (EV-47).
--
-- Stands: a team's (one of the event's teams) or an exhibitor's, with a place ("Stand 4") and a
--   short about. Only the organiser changes them; blocked words are refused.
-- Stand judging: the organiser's rubric (up to eight criteria, each 0 to its maximum of at most
--   20); every judge of the event scores each stand, criterion by criterion. A stand's mark is the
--   sum over criteria of the judges' average.
-- People's choice: one vote per pass checked in at the event (a ticket, a staff pass, or a team's
--   pass for the adult holding it), never for the pass's own team's stand; a vote can be changed
--   while voting is open. Only counts are kept with the stand; who voted is never shown.
-- Results (marks and votes) show to everyone once the organiser publishes them; before that, to
--   the organiser only. Opening voting and publishing are audited.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_exhibition', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_exhibition', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_exhibition');
insert into public.event_services (id, kind, module) values ('exhibition', 'block', 'event_exhibition');

alter table public.competitions
  add column peoples_choice_open boolean not null default false,
  add column stand_results_at timestamptz;

create table public.event_stands (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  place text check (char_length(place) <= 30),
  about text check (char_length(about) <= 300),
  team_id uuid references public.competition_teams (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index event_stands_name on public.event_stands (competition_id, lower(name));
create index event_stands_team on public.event_stands (team_id);
alter table public.event_stands enable row level security;
revoke all on public.event_stands from public, anon, authenticated;

create table public.event_stand_criteria (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  max_points integer not null check (max_points between 1 and 20),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index event_stand_criteria_competition on public.event_stand_criteria (competition_id);
alter table public.event_stand_criteria enable row level security;
revoke all on public.event_stand_criteria from public, anon, authenticated;

create table public.event_stand_scores (
  stand_id uuid not null references public.event_stands (id) on delete cascade,
  criterion_id uuid not null references public.event_stand_criteria (id) on delete cascade,
  judge uuid not null references auth.users (id) on delete cascade,
  points integer not null check (points between 0 and 20),
  updated_at timestamptz not null default now(),
  primary key (stand_id, criterion_id, judge)
);
alter table public.event_stand_scores enable row level security;
revoke all on public.event_stand_scores from public, anon, authenticated;

create table public.event_stand_votes (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  pass_id uuid not null references public.event_passes (id) on delete cascade,
  stand_id uuid not null references public.event_stands (id) on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (competition_id, pass_id)
);
create index event_stand_votes_stand on public.event_stand_votes (stand_id);
alter table public.event_stand_votes enable row level security;
revoke all on public.event_stand_votes from public, anon, authenticated;

/** Only the event's organiser changes the exhibition, and only while its module is on. */
create function public.exhibition_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its exhibition' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_exhibition') then
    raise exception 'event exhibition is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** The passes the signed-in adult may vote with here: their own, or their team's, checked in. */
create function public.my_voting_passes(p_comp uuid)
returns table (pass_id uuid, label text, team_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select e.id,
         coalesce((select y.name from public.tickets k
                     join public.ticket_orders o on o.id = k.order_id
                     join public.ticket_types y on y.id = o.ticket_type_id
                    where k.pass_id = e.id),
                  (select t.name from public.competition_teams t where t.id = e.team_id),
                  'staff'),
         e.team_id
    from public.event_passes e
   where e.competition_id = p_comp and e.cancelled_at is null
     and public.current_adult() is not null
     and ((e.kind in ('ticket', 'staff') and e.user_id = public.current_adult())
          or (e.kind = 'team' and public.holds_team_pass(e.team_id)))
     and exists (select 1 from public.event_pass_scans s
                  where s.pass_id = e.id and s.direction = 'in')
   order by e.kind, e.created_at, e.id
$$;

/** Each stand's judges' mark (sum over criteria of the judges' average) and votes. */
create function public.stand_results(p_comp uuid)
returns table (stand_id uuid, mark numeric, judges integer, votes integer)
language sql stable security definer
set search_path = ''
as $$
  select s.id,
         coalesce((select round(sum(a.avg_points), 2) from (
                     select avg(x.points) as avg_points from public.event_stand_scores x
                      where x.stand_id = s.id group by x.criterion_id) a), 0),
         (select count(distinct x.judge)::int from public.event_stand_scores x
           where x.stand_id = s.id),
         (select count(*)::int from public.event_stand_votes v where v.stand_id = s.id)
    from public.event_stands s
   where s.competition_id = p_comp
$$;

/**
 * The exhibition for anyone who can see the event: stands, the rubric, whether voting is open,
 * and results once published (to the organiser always). A judge also gets their own scores; the
 * organiser the event's teams to link stands to. Null when the event can't be seen.
 */
create function public.exhibition(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_edit boolean;
  v_judge boolean;
  v_shown boolean;
  c public.competitions;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  v_on := public.event_module_on(p_comp, 'event_exhibition');
  v_edit := public.confirms_results(p_comp);
  v_judge := public.current_adult() is not null and public.can_judge(p_comp);
  v_shown := v_edit or c.stand_results_at is not null;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'can_judge', v_judge,
    'voting_open', v_on and c.peoples_choice_open,
    'published', c.stand_results_at is not null,
    'criteria', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', k.id, 'name', k.name, 'max_points', k.max_points)
                  order by k.position, k.created_at), '[]')
                  from public.event_stand_criteria k where k.competition_id = p_comp)
                else '[]'::jsonb end,
    'stands', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'place', s.place, 'about', s.about,
                'team_id', s.team_id,
                'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                'mark', case when v_shown then r.mark end,
                'judges', case when v_shown then r.judges end,
                'votes', case when v_shown then r.votes end,
                'my_scores', case when v_judge then (select coalesce(jsonb_object_agg(
                               x.criterion_id, x.points), '{}')
                               from public.event_stand_scores x
                              where x.stand_id = s.id and x.judge = public.current_adult()) end)
                order by s.place nulls last, lower(s.name)), '[]')
                from public.event_stands s
                join public.stand_results(p_comp) r on r.stand_id = s.id
               where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'teams', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name) order by lower(t.name)), '[]')
               from public.competition_teams t where t.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;

/** The events the caller can see that have stands (for the Exhibition link on their cards). */
create function public.events_with_exhibition() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.competition_id), '{}')
    from public.event_stands s
   where public.can_see_competition(s.competition_id)
     and public.event_module_on(s.competition_id, 'event_exhibition')
$$;

/** Adds (p_id null) or changes a stand. Returns its id. */
create function public.save_event_stand(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_place text := nullif(btrim(coalesce(p ->> 'place', '')), '');
  v_about text := nullif(btrim(coalesce(p ->> 'about', '')), '');
  v_team uuid := nullif(p ->> 'team', '')::uuid;
begin
  perform public.exhibition_guard(p_comp);
  if char_length(v_name) not between 2 and 80 then
    raise exception 'a stand''s name is 2 to 80 letters' using errcode = '22023';
  end if;
  if public.words_flagged(v_name) or public.words_flagged(v_place) or public.words_flagged(v_about)
  then
    raise exception 'the stand has a word that isn''t allowed' using errcode = '22023';
  end if;
  if v_team is not null and not exists (select 1 from public.competition_teams t
                                         where t.id = v_team and t.competition_id = p_comp) then
    raise exception 'no such team in this event' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_stands s
              where s.competition_id = p_comp and lower(s.name) = lower(v_name)
                and s.id is distinct from p_id) then
    raise exception 'there is a stand with that name already' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_stands s where s.competition_id = p_comp) >= 200 then
      raise exception 'at most 200 stands per event' using errcode = '22023';
    end if;
    insert into public.event_stands (competition_id, name, place, about, team_id)
    values (p_comp, v_name, v_place, v_about, v_team) returning id into v_id;
  else
    update public.event_stands s set name = v_name, place = v_place, about = v_about,
      team_id = v_team
     where s.id = p_id and s.competition_id = p_comp returning s.id into v_id;
    if v_id is null then raise exception 'no such stand' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

create function public.delete_event_stand(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  delete from public.event_stands s where s.id = p_id and s.competition_id = p_comp;
end
$$;

/** Adds (p_id null) or changes a rubric criterion. Returns its id. */
create function public.save_stand_criterion(p_comp uuid, p_id uuid, p_name text,
  p_max integer) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.exhibition_guard(p_comp);
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 60 then
    raise exception 'a criterion''s name is 2 to 60 letters' using errcode = '22023';
  end if;
  if public.words_flagged(p_name) then
    raise exception 'the criterion has a word that isn''t allowed' using errcode = '22023';
  end if;
  if p_max is null or p_max not between 1 and 20 then
    raise exception 'a criterion is worth 1 to 20 points' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_stand_criteria k where k.competition_id = p_comp) >= 8
    then
      raise exception 'at most eight criteria' using errcode = '22023';
    end if;
    insert into public.event_stand_criteria (competition_id, name, max_points, position)
    values (p_comp, btrim(p_name), p_max,
            (select coalesce(max(k.position), 0) + 1 from public.event_stand_criteria k
              where k.competition_id = p_comp))
    returning id into v_id;
  else
    if exists (select 1 from public.event_stand_scores x
                where x.criterion_id = p_id and x.points > p_max) then
      raise exception 'a judge has given more points than that already' using errcode = '22023';
    end if;
    update public.event_stand_criteria k set name = btrim(p_name), max_points = p_max
     where k.id = p_id and k.competition_id = p_comp returning k.id into v_id;
    if v_id is null then raise exception 'no such criterion' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

create function public.delete_stand_criterion(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  delete from public.event_stand_criteria k where k.id = p_id and k.competition_id = p_comp;
end
$$;

/** A judge's scores for a stand, {criterion id: points}; a criterion left out keeps its score. */
create function public.score_stand(p_stand uuid, p_scores jsonb) returns void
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

/** Opens or closes the people's choice vote. */
create function public.set_peoples_choice(p_comp uuid, p_open boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  update public.competitions c set peoples_choice_open = coalesce(p_open, false)
   where c.id = p_comp;
  perform public.write_audit('events.peoples_choice', 'competition:' || p_comp, null,
    jsonb_build_object('open', coalesce(p_open, false)), null);
end
$$;

/** Publishes (or takes back) the stand marks and votes for everyone. */
create function public.publish_stand_results(p_comp uuid, p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  update public.competitions c
     set stand_results_at = case when coalesce(p_on, false) then now() end,
         peoples_choice_open = case when coalesce(p_on, false) then false
                                    else c.peoples_choice_open end
   where c.id = p_comp;
  perform public.write_audit('events.stand_results', 'competition:' || p_comp, null,
    jsonb_build_object('published', coalesce(p_on, false)), null);
end
$$;

/** The caller's passes that may vote here, and the stand each voted for. */
create function public.my_stand_votes(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('pass', m.pass_id, 'label', m.label,
           'team_id', m.team_id,
           'stand', (select v.stand_id from public.event_stand_votes v
                      where v.competition_id = p_comp and v.pass_id = m.pass_id))), '[]')
    from public.my_voting_passes(p_comp) m
$$;

/** A people's choice vote, one per pass; voting again moves it. */
create function public.vote_stand(p_stand uuid, p_pass uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s public.event_stands;
  v_team uuid;
begin
  perform public.require_adult();
  select * into s from public.event_stands where id = p_stand;
  if s.id is null then raise exception 'no such stand' using errcode = '22023'; end if;
  if not public.event_module_on(s.competition_id, 'event_exhibition')
     or not (select c.peoples_choice_open from public.competitions c where c.id = s.competition_id)
  then
    raise exception 'people''s choice voting isn''t open' using errcode = '22023';
  end if;
  select m.team_id into v_team from public.my_voting_passes(s.competition_id) m
   where m.pass_id = p_pass;
  if not found then
    raise exception 'vote with a pass of your own that was checked in at the event'
      using errcode = '42501';
  end if;
  if v_team is not null and v_team = s.team_id then
    raise exception 'a team can''t vote for its own stand' using errcode = '22023';
  end if;
  insert into public.event_stand_votes (competition_id, pass_id, stand_id)
  values (s.competition_id, p_pass, s.id)
  on conflict (competition_id, pass_id)
    do update set stand_id = excluded.stand_id, voted_at = now();
end
$$;

revoke all on function public.exhibition_guard(uuid), public.my_voting_passes(uuid),
  public.stand_results(uuid), public.exhibition(uuid), public.events_with_exhibition(),
  public.save_event_stand(uuid, uuid, jsonb), public.delete_event_stand(uuid, uuid),
  public.save_stand_criterion(uuid, uuid, text, integer), public.delete_stand_criterion(uuid, uuid),
  public.score_stand(uuid, jsonb), public.set_peoples_choice(uuid, boolean),
  public.publish_stand_results(uuid, boolean), public.my_stand_votes(uuid),
  public.vote_stand(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.exhibition(uuid), public.events_with_exhibition()
  to anon, authenticated;
grant execute on function public.save_event_stand(uuid, uuid, jsonb),
  public.delete_event_stand(uuid, uuid), public.save_stand_criterion(uuid, uuid, text, integer),
  public.delete_stand_criterion(uuid, uuid), public.score_stand(uuid, jsonb),
  public.set_peoples_choice(uuid, boolean), public.publish_stand_results(uuid, boolean),
  public.my_stand_votes(uuid), public.vote_stand(uuid, uuid)
  to authenticated;
