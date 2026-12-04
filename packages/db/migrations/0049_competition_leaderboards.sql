-- Competitions CPT-3 (docs/specs/competitions.md §3, CP-1, CP-3): teams, leaderboards and
-- official competitions.
--
-- Teams (§2 "who enters"): a teacher or coach makes a team of 2–4 learners from one of their
-- classes for a competition whose team size allows it; the team's name goes through the word
-- filter (a flagged name waits for a moderator, and shows as "Team from <school>" until then);
-- the organiser or a moderator can rename it. Entries by any member count for the team, with the
-- team's attempts.
--
-- Leaderboards (§3): the best entry per entrant (team, learner or adult), placed within each
-- bracket. They show place, team name or nickname, school or club, province, bracket and the
-- run: never a full name, surname, photo or age. Family groups are never named (their name can
-- be a surname). A parent can hide their child's nickname on leaderboards everyone signed in or
-- the public can see: the row then reads "Learner from <school>". Adults show as "an adult from
-- <school>", never by name. Results are provisional until confirmed (CPT-5).
--
-- Who sees a leaderboard follows the competition's visibility; "entrants only" narrows to the
-- competition's organisers, those who entered, and the teachers of classes with an entrant.
--
-- Official competitions (CP-1): set up by a competition manager in the back office; always
-- public and open to every learner; every change audited.

alter table public.learners
  add column leaderboard_hidden boolean not null default false;
grant select (leaderboard_hidden) on public.learners to authenticated;

alter table public.competitions
  add column results_confirmed_at timestamptz;

create table public.competition_teams (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 30),
  needs_check boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index competition_teams_name on public.competition_teams
  (competition_id, lower(btrim(name)));

create table public.competition_team_members (
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  primary key (team_id, learner_id),
  -- One team per learner in a competition.
  unique (competition_id, learner_id)
);

alter table public.competition_entries
  add column team_id uuid references public.competition_teams (id) on delete cascade;
alter table public.competition_tickets
  add column team_id uuid references public.competition_teams (id) on delete cascade;
create index competition_entries_team on public.competition_entries (team_id);

alter table public.competition_teams enable row level security;
alter table public.competition_team_members enable row level security;
revoke all on public.competition_teams, public.competition_team_members
  from public, anon, authenticated;

/** The signed-in learner's team in this competition, if any. */
create function public.my_competition_team(p_id uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select m.team_id from public.competition_team_members m
   where m.competition_id = p_id and m.learner_id = public.current_learner()
$$;

-- Attempts count for the team when the learner is in one.
create or replace function public.competition_attempts(p_id uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.competition_entries e
   where e.competition_id = p_id
     and case
       when public.my_competition_team(p_id) is not null
         then e.team_id = public.my_competition_team(p_id)
       when public.current_learner() is not null
         then e.learner_id = public.current_learner() and e.team_id is null
       else e.user_id = public.current_adult()
     end
$$;

create or replace function public.start_competition_entry(p_id uuid, p_saved_at timestamptz)
returns table (ticket uuid, format public.competition_format, world_id text, maze_number int,
  maze_size smallint)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.competitions;
  v_ticket uuid;
  v_team uuid;
begin
  if not public.can_enter_competition(p_id) then
    raise exception 'you can''t enter this competition' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  v_team := public.my_competition_team(p_id);
  if c.team_min > 1 and v_team is null then
    raise exception 'this competition is for teams: ask your teacher to put you in one' using errcode = '22023';
  end if;
  if p_saved_at is null or p_saved_at < c.opens_at or p_saved_at > c.closes_at then
    raise exception 'this entry was saved outside the competition''s dates' using errcode = '22023';
  end if;
  if p_saved_at > now() + interval '2 minutes' then
    raise exception 'this entry''s time is in the future: check the phone''s clock' using errcode = '22023';
  end if;
  if now() > c.closes_at + public.competition_grace() then
    raise exception 'this competition closed more than 7 days ago' using errcode = '22023';
  end if;
  if public.competition_attempts(p_id) >= c.max_attempts then
    raise exception 'no attempts left' using errcode = '22023';
  end if;
  delete from public.competition_tickets where expires_at < now();
  insert into public.competition_tickets (competition_id, learner_id, user_id, team_id, saved_at)
  values (p_id, public.current_learner(),
          case when public.current_learner() is null then public.current_adult() end, v_team,
          p_saved_at)
  returning id into v_ticket;
  return query select v_ticket, c.format, c.world_id, c.maze_number, c.maze_size;
end
$$;

create or replace function public.record_competition_entry(
  p_ticket uuid, p_world text, p_program_hash text, p_program text, p_status text,
  p_time_ms int, p_score int, p_bumps int, p_distance numeric, p_report jsonb
) returns table (entry uuid, attempts int, best uuid)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  k public.competition_tickets;
  v_max smallint;
  v_used int;
  v_entry uuid;
  v_best uuid;
begin
  delete from public.competition_tickets t where t.id = p_ticket and t.expires_at >= now()
  returning * into k;
  if not found then
    raise exception 'this entry''s ticket has run out: send it again' using errcode = '22023';
  end if;
  select c.max_attempts into v_max from public.competitions c where c.id = k.competition_id
     for update;
  select count(*)::int into v_used from public.competition_entries e
   where e.competition_id = k.competition_id
     and case when k.team_id is not null then e.team_id = k.team_id
              else e.team_id is null and e.learner_id is not distinct from k.learner_id
                   and e.user_id is not distinct from k.user_id end;
  if v_used >= v_max then
    raise exception 'no attempts left' using errcode = '22023';
  end if;
  insert into public.competition_entries
    (competition_id, learner_id, user_id, team_id, world_id, saved_at, program_hash, program,
     status, time_ms, score, bumps, distance, report)
  values
    (k.competition_id, k.learner_id, k.user_id, k.team_id, p_world, k.saved_at, p_program_hash,
     p_program, p_status, p_time_ms, p_score, coalesce(p_bumps, 0), coalesce(p_distance, 0),
     p_report)
  returning id into v_entry;
  select e.id into v_best from public.competition_entries e
   where e.competition_id = k.competition_id
     and case when k.team_id is not null then e.team_id = k.team_id
              else e.team_id is null and e.learner_id is not distinct from k.learner_id
                   and e.user_id is not distinct from k.user_id end
   order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
   limit 1;
  return query select v_entry, v_used + 1, v_best;
end
$$;

create or replace function public.my_competition_entries(p_id uuid)
returns table (id uuid, world_id text, saved_at timestamptz, received_at timestamptz,
  status text, time_ms int, score int, best boolean)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select e.*, row_number() over (
             order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
           ) as place
      from public.competition_entries e
     where e.competition_id = p_id
       and case
         when public.my_competition_team(p_id) is not null
           then e.team_id = public.my_competition_team(p_id)
         when public.current_learner() is not null
           then e.learner_id = public.current_learner() and e.team_id is null
         else e.user_id = public.current_adult()
       end
  )
  select m.id, m.world_id, m.saved_at, m.received_at, m.status, m.time_ms, m.score, m.place = 1
    from mine m
   order by m.place
$$;

-- --- Teams ------------------------------------------------------------------------------------

/** May this class enter this competition (its own group, an accepted group, or open)? */
create function public.class_may_enter(p_id uuid, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
      join public.classes k on k.id = p_class
     where c.id = p_id
       and (c.entry = 'open'
            or c.class_id = p_class
            or (c.class_id is null and c.organisation_id = k.organisation_id)
            or (c.entry = 'invited' and exists (
                  select 1 from public.competition_groups g
                   where g.competition_id = p_id
                     and (g.class_id = p_class
                          or (g.class_id is null and g.organisation_id = k.organisation_id)))))
  )
$$;

/**
 * A teacher or coach makes (p_team null) or changes a team from one of their classes: a name and
 * its members (as many as the competition's team size allows). Until the window closes.
 */
create function public.save_competition_team(
  p_team uuid, p_competition uuid, p_class uuid, p_name text, p_members uuid[]
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_name text := btrim(coalesce(p_name, ''));
  v_team uuid := p_team;
  v_count int := coalesce(cardinality(p_members), 0);
begin
  select * into c from public.competitions where id = p_competition;
  if not found or c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at then
    raise exception 'teams can be made only while the competition is open' using errcode = '22023';
  end if;
  if not public.is_class_staff(p_class) then
    raise exception 'you don''t teach this class' using errcode = '42501';
  end if;
  if not public.class_may_enter(p_competition, p_class) then
    raise exception 'this class can''t enter this competition' using errcode = '42501';
  end if;
  if c.team_max < 2 then
    raise exception 'this competition is for one learner at a time' using errcode = '22023';
  end if;
  if v_count < greatest(c.team_min, 2) or v_count > c.team_max then
    raise exception 'a team here has % to % learners', greatest(c.team_min, 2), c.team_max
      using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_members) m
              where not exists (select 1 from public.class_learners l
                                 where l.class_id = p_class and l.learner_id = m)) then
    raise exception 'every member must be in the class' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 30 then
    raise exception 'a team name has 2 to 30 letters' using errcode = '22023';
  end if;
  if v_team is null then
    insert into public.competition_teams (competition_id, class_id, name, needs_check, created_by)
    values (p_competition, p_class, v_name, public.words_flagged(v_name), public.current_adult())
    returning id into v_team;
  else
    if exists (select 1 from public.competition_entries e where e.team_id = v_team) then
      raise exception 'this team has entered: its members can''t change' using errcode = '22023';
    end if;
    update public.competition_teams t
       set name = v_name, needs_check = t.needs_check or public.words_flagged(v_name)
     where t.id = v_team and t.competition_id = p_competition and t.class_id = p_class;
    if not found then
      raise exception 'no such team' using errcode = 'P0002';
    end if;
    delete from public.competition_team_members where team_id = v_team;
  end if;
  begin
    insert into public.competition_team_members (team_id, competition_id, learner_id)
    select v_team, p_competition, m from unnest(p_members) m;
  exception when unique_violation then
    raise exception 'a learner can be in only one team in a competition' using errcode = '22023';
  end;
  return v_team;
end
$$;

/** Removes a team that hasn't entered yet. */
create function public.remove_competition_team(p_team uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_class uuid;
begin
  select class_id into v_class from public.competition_teams where id = p_team;
  if v_class is null or not public.is_class_staff(v_class) then
    raise exception 'you can''t remove this team' using errcode = '42501';
  end if;
  if exists (select 1 from public.competition_entries e where e.team_id = p_team) then
    raise exception 'this team has entered' using errcode = '22023';
  end if;
  delete from public.competition_teams where id = p_team;
end
$$;

/** The competition's organiser or a moderator renames a team (§3: team names are checked). */
create function public.rename_competition_team(p_team uuid, p_name text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_old text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  select competition_id, name into v_comp, v_old from public.competition_teams where id = p_team;
  if v_comp is null then
    raise exception 'no such team' using errcode = 'P0002';
  end if;
  if not (public.organises_competition(v_comp) or public.has_role('moderator')) then
    raise exception 'only the organiser or a moderator can rename a team' using errcode = '42501';
  end if;
  if char_length(v_name) not between 2 and 30 then
    raise exception 'a team name has 2 to 30 letters' using errcode = '22023';
  end if;
  update public.competition_teams
     set name = v_name,
         -- A moderator's name is cleared; an organiser's goes through the filter.
         needs_check = case when public.has_role('moderator') then false
                            else public.words_flagged(v_name) end
   where id = p_team;
  perform public.write_audit('competitions.team_renamed', 'competition_team:' || p_team,
    jsonb_build_object('name', v_old), jsonb_build_object('name', v_name), null);
end
$$;

/**
 * The teams the caller can see in a competition: the ones from their classes, or every team
 * for its organisers and moderators. Members by nickname.
 */
create function public.competition_teams_list(p_id uuid)
returns table (id uuid, class_id uuid, class_name text, name text, needs_check boolean,
  members uuid[], nicknames text[], entered boolean)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.class_id, k.name, t.name, t.needs_check,
         array_agg(m.learner_id order by l.nickname), array_agg(l.nickname order by l.nickname),
         exists (select 1 from public.competition_entries e where e.team_id = t.id)
    from public.competition_teams t
    join public.classes k on k.id = t.class_id
    join public.competition_team_members m on m.team_id = t.id
    join public.learners l on l.id = m.learner_id
   where t.competition_id = p_id
     and (public.is_class_staff(t.class_id) or public.organises_competition(p_id)
          or public.has_role('moderator') or public.has_role('competition_manager'))
   group by t.id, k.name
   order by k.name, t.name
$$;

/** Competitions the caller's classes may enter in teams, for the teams screen. */
create function public.team_competitions()
returns table (id uuid, name text, team_min smallint, team_max smallint, closes_at timestamptz,
  class_id uuid, class_name text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.team_min, c.team_max, c.closes_at, k.id, k.name
    from public.competitions c
    cross join public.classes k
   where c.status = 'open' and c.hidden_at is null and not c.needs_check and c.team_max > 1
     and c.closes_at > now()
     and c.format in ('sim_challenge', 'season_run', 'maze_day')
     and public.is_class_staff(k.id)
     and public.class_may_enter(c.id, k.id)
     and public.can_see_competition(c.id)
   order by c.closes_at, k.name
   limit 100
$$;

/** Team names waiting for a moderator (flagged by the word filter). */
create function public.teams_to_moderate()
returns table (id uuid, name text, competition text, organisation text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can see this' using errcode = '42501';
  end if;
  return query
    select t.id, t.name, c.name, o.name
      from public.competition_teams t
      join public.competitions c on c.id = t.competition_id
      join public.classes k on k.id = t.class_id
      join public.organisations o on o.id = k.organisation_id
     where t.needs_check
     order by t.created_at;
end
$$;

/** A moderator keeps a flagged team name. */
create function public.clear_competition_team(p_team uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can do this' using errcode = '42501';
  end if;
  update public.competition_teams set needs_check = false where id = p_team;
  if not found then
    raise exception 'no such team' using errcode = 'P0002';
  end if;
  perform public.write_audit('competitions.team_cleared', 'competition_team:' || p_team, null,
    null, null);
end
$$;

-- --- Parents hide a nickname -------------------------------------------------------------------

/** A parent or guardian hides (or shows) their child's nickname on wide leaderboards (§3). */
create function public.set_leaderboard_hidden(p_learner uuid, p_hidden boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can change this' using errcode = '42501';
  end if;
  update public.learners set leaderboard_hidden = coalesce(p_hidden, false) where id = p_learner;
end
$$;

-- --- Leaderboards -------------------------------------------------------------------------------

/** The school or club a learner enters from: a class of theirs at a school or club (never a family). */
create function public.learner_school(p_learner uuid)
returns table (organisation_id uuid, name text, province text, quintile int)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.province, o.quintile
    from public.class_learners l
    join public.classes k on k.id = l.class_id
    join public.organisations o on o.id = k.organisation_id
   where l.learner_id = p_learner and o.kind in ('school', 'club')
   order by k.created_at
   limit 1
$$;

/** The bracket of a grade (Grade R is 0); the brackets stop at 7–9, so Grades 10–12 race there. */
create function public.grade_bracket(p_grade int) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_grade <= 3 then 'R-3' when p_grade <= 6 then '4-6' else '7-9' end
$$;

/** May the caller see this competition's leaderboard (§3)? */
create function public.can_see_leaderboard(p_id uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  if not public.can_see_competition(p_id) then return false; end if;
  select * into c from public.competitions where id = p_id;
  if c.visibility <> 'entrants' or c.official then return true; end if;
  if public.organises_competition(p_id) or public.has_role('moderator')
     or public.has_role('competition_manager') then
    return true;
  end if;
  -- Entrants only: those who entered (or their team), and teachers of a class with an entrant.
  return exists (
    select 1 from public.competition_entries e
     where e.competition_id = p_id
       and (e.learner_id = public.current_learner()
            or e.team_id = public.my_competition_team(p_id)
            or e.user_id = public.current_adult()
            or exists (select 1 from public.class_learners l
                        where l.learner_id = e.learner_id and public.is_class_staff(l.class_id))
            or exists (select 1 from public.competition_teams t
                        where t.id = e.team_id and public.is_class_staff(t.class_id))));
end
$$;

/**
 * A competition's leaderboard: the best entry per entrant, placed within its bracket. Names:
 * a team's name (or null while it waits for a moderator), a learner's nickname (or null when a
 * parent hid it and the leaderboard is wide), never an adult's. `kind` says which, so the page
 * can write "Learner from <school>" or "an adult from <school>".
 */
create function public.competition_leaderboard(p_id uuid)
returns table (bracket text, no_fee boolean, place int, kind text, name text, organisation text,
  province text, status text, score int, time_ms int, mine boolean, provisional boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.competitions;
  v_wide boolean;
begin
  if not public.can_see_leaderboard(p_id) then
    raise exception 'this leaderboard isn''t shown to you' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  v_wide := c.official or c.visibility in ('users', 'public');
  return query
  with ranked as (
    select e.*,
           coalesce(e.team_id::text, e.learner_id::text, e.user_id::text) as who,
           row_number() over (
             partition by coalesce(e.team_id::text, e.learner_id::text, e.user_id::text)
             order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
           ) as n
      from public.competition_entries e
     where e.competition_id = p_id
  ), best as (
    select r.*,
           case when r.team_id is not null then 'team'
                when r.learner_id is not null then 'learner' else 'adult' end as kind,
           coalesce(
             (select s.name from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.name from public.learner_school(r.learner_id) s),
             (select o.name from public.organisation_staff st
                join public.organisations o on o.id = st.organisation_id
               where st.user_id = r.user_id and o.kind in ('school', 'club') limit 1)
           ) as org_name,
           coalesce(
             (select s.province from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.province from public.learner_school(r.learner_id) s)
           ) as org_province,
           coalesce(
             (select s.quintile from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.quintile from public.learner_school(r.learner_id) s)
           ) as org_quintile,
           case
             when r.team_id is not null then
               (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
                  join public.learners l on l.id = m.learner_id where m.team_id = r.team_id)
             when r.learner_id is not null then
               (select public.grade_bracket(l.grade) from public.learners l where l.id = r.learner_id)
             when exists (select 1 from public.organisation_staff st where st.user_id = r.user_id)
               then 'teachers'
             else 'adults'
           end as bracket,
           case
             when r.team_id is not null then
               (select case when t.needs_check then null else t.name end
                  from public.competition_teams t where t.id = r.team_id)
             when r.learner_id is not null then
               (select case when v_wide and l.leaderboard_hidden then null else l.nickname end
                  from public.learners l where l.id = r.learner_id)
             else null
           end as shown_name,
           (r.learner_id = public.current_learner()
            or r.team_id = public.my_competition_team(p_id)
            or (public.current_learner() is null and r.user_id = public.current_adult()))
             as is_mine
      from ranked r
     where r.n = 1
  )
  select b.bracket, coalesce(b.org_quintile <= 3, false),
         (row_number() over (
            partition by b.bracket
            order by (b.status = 'done') desc, b.score desc nulls last, b.time_ms, b.saved_at
          ))::int,
         b.kind, b.shown_name, b.org_name, b.org_province, b.status, b.score, b.time_ms,
         coalesce(b.is_mine, false), c.results_confirmed_at is null
    from best b
   order by b.bracket, 3
   limit 500;
end
$$;

-- --- Official competitions (CP-1) --------------------------------------------------------------

/**
 * A competition manager creates (p_id null) or changes an official competition: always public,
 * open to every learner. Changes only while it is a draft. Audited.
 */
create function public.save_official_competition(
  p_id uuid, p_name text, p_description text, p_format public.competition_format,
  p_world text, p_brackets text[], p_opens timestamptz, p_closes timestamptz,
  p_team_min int, p_team_max int, p_max_attempts int
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text;
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  if p_max_attempts is null or p_max_attempts not between 1 and 20 then
    raise exception 'between 1 and 20 attempts' using errcode = '22023';
  end if;
  if p_id is null then
    loop
      v_code := public.new_invite_code();
      exit when not exists (select 1 from public.competitions where invite_code = v_code);
    end loop;
    insert into public.competitions
      (official, created_by, name, description, format, world_id, brackets, opens_at, closes_at,
       team_min, team_max, entry, visibility, invite_code, max_attempts)
    values
      (true, auth.uid(), v_name, v_desc, p_format, p_world, p_brackets, p_opens, p_closes,
       p_team_min, p_team_max, 'open', 'public', v_code, p_max_attempts)
    returning id into v_id;
  else
    update public.competitions
       set name = v_name, description = v_desc, format = p_format, world_id = p_world,
           brackets = p_brackets, opens_at = p_opens, closes_at = p_closes,
           team_min = p_team_min, team_max = p_team_max, max_attempts = p_max_attempts
     where id = p_id and official and status = 'draft'
     returning id into v_id;
    if v_id is null then
      raise exception 'only a draft official competition can be changed' using errcode = '22023';
    end if;
  end if;
  perform public.write_audit('competitions.official_saved', 'competition:' || v_id, null,
    jsonb_build_object('name', v_name, 'format', p_format, 'opens', p_opens, 'closes', p_closes),
    null);
  return v_id;
end
$$;

/** Opens, cancels or takes back to draft an official competition. Audited. */
create function public.set_official_competition_status(p_id uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  if p_status not in ('draft', 'open', 'cancelled') then
    raise exception 'draft, open or cancelled' using errcode = '22023';
  end if;
  update public.competitions set status = p_status where id = p_id and official;
  if not found then
    raise exception 'no such official competition' using errcode = 'P0002';
  end if;
  perform public.write_audit('competitions.official_' || p_status, 'competition:' || p_id, null,
    null, null);
end
$$;

/** Official competitions for the back office, with their entry counts. */
create function public.official_competitions()
returns table (id uuid, name text, description text, format public.competition_format,
  world_id text, brackets text[], opens_at timestamptz, closes_at timestamptz, team_min smallint,
  team_max smallint, max_attempts smallint, maze_number int, status text, entrants int,
  entries int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can see this' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.description, c.format, c.world_id, c.brackets, c.opens_at, c.closes_at,
           c.team_min, c.team_max, c.max_attempts, c.maze_number, c.status,
           (select count(distinct coalesce(e.team_id, e.learner_id, e.user_id))::int
              from public.competition_entries e where e.competition_id = c.id),
           (select count(*)::int from public.competition_entries e where e.competition_id = c.id)
      from public.competitions c
     where c.official
     order by c.opens_at desc;
end
$$;

revoke all on function public.my_competition_team(uuid), public.class_may_enter(uuid, uuid),
  public.save_competition_team(uuid, uuid, uuid, text, uuid[]),
  public.remove_competition_team(uuid), public.rename_competition_team(uuid, text),
  public.competition_teams_list(uuid), public.team_competitions(), public.teams_to_moderate(),
  public.clear_competition_team(uuid), public.set_leaderboard_hidden(uuid, boolean),
  public.learner_school(uuid), public.grade_bracket(int), public.can_see_leaderboard(uuid),
  public.competition_leaderboard(uuid),
  public.save_official_competition(uuid, text, text, public.competition_format, text, text[],
    timestamptz, timestamptz, int, int, int),
  public.set_official_competition_status(uuid, text), public.official_competitions()
  from public, anon;
grant execute on function public.competition_leaderboard(uuid) to anon, authenticated;
grant execute on function
  public.save_competition_team(uuid, uuid, uuid, text, uuid[]),
  public.remove_competition_team(uuid), public.rename_competition_team(uuid, text),
  public.competition_teams_list(uuid), public.team_competitions(), public.teams_to_moderate(),
  public.clear_competition_team(uuid), public.set_leaderboard_hidden(uuid, boolean),
  public.save_official_competition(uuid, text, text, public.competition_format, text, text[],
    timestamptz, timestamptz, int, int, int),
  public.set_official_competition_status(uuid, text), public.official_competitions()
  to authenticated;
