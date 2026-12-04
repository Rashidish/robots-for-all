-- Competitions CPT-4d part 2 (docs/specs/competitions.md §4.3c, CP-28): volunteer roles and
-- training.
--
-- Volunteers are the adults an organiser adds as judges (migration 0050). Each now holds one or
-- more roles: judge (scores runs and interviews), referee (scores matches), inspector (inspects
-- robots) and scorekeeper (checks teams in and enters timed runs). Before a volunteer's first
-- use of a role's screen they finish that role's short training on their phone (about ten
-- minutes: how to use the app, the rubric or rules, fairness and the child-safety rules) and
-- answer its questions; every answer must be right, and they can try again. Training holds for
-- two years, or until the training changes (its version).
--
-- The database refuses a volunteer's scores, results, inspections and check-ins for a role they
-- don't hold or haven't trained for. Organisers, and competition managers for official events,
-- run their own events and aren't asked to train (the owner may choose otherwise).

alter table public.competition_judges
  add column roles text[] not null default array['judge', 'referee', 'inspector', 'scorekeeper']
    check (roles <@ array['judge', 'referee', 'inspector', 'scorekeeper'] and cardinality(roles) >= 1);

create table public.volunteer_training (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('judge', 'referee', 'inspector', 'scorekeeper')),
  version smallint not null,
  passed_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.volunteer_training enable row level security;
revoke all on public.volunteer_training from public, anon, authenticated;

/** The training's version: raise it when a role's training changes, so volunteers take it again. */
create function public.volunteer_training_version() returns smallint
language sql immutable
as $$ select 1::smallint $$;

/** The right answers, in the order the training shows its questions (choices count from 0). */
create function public.volunteer_training_answers(p_role text) returns int[]
language sql immutable
as $$
  select case p_role
    when 'judge' then array[1, 0, 2, 1]
    when 'referee' then array[2, 1, 0, 1]
    when 'inspector' then array[0, 2, 1, 2]
    when 'scorekeeper' then array[1, 2, 0, 0]
  end
$$;

create function public.has_volunteer_training(p_user uuid, p_role text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.volunteer_training v
                  where v.user_id = p_user and v.role = p_role
                    and v.version = public.volunteer_training_version()
                    and v.passed_at > now() - interval '2 years')
$$;

/**
 * May the signed-in adult act in this role here? Organisers and competition managers (official
 * events) may; a volunteer needs the role and its training.
 */
create function public.volunteer_may(p_id uuid, p_role text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_adult() is null
      or public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
      or exists (select 1 from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult()
                    and p_role = any (j.roles)
                    and public.has_volunteer_training(j.user_id, p_role))
$$;

/** A volunteer answers a role's training questions; all right passes. Returns whether it passed. */
create function public.pass_volunteer_training(p_role text, p_answers int[]) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.current_adult();
begin
  if v_user is null then
    raise exception 'sign in as an adult first' using errcode = '42501';
  end if;
  if public.volunteer_training_answers(p_role) is null then
    raise exception 'no such role' using errcode = '22023';
  end if;
  if p_answers is distinct from public.volunteer_training_answers(p_role) then
    return false;
  end if;
  insert into public.volunteer_training (user_id, role, version)
  values (v_user, p_role, public.volunteer_training_version())
  on conflict (user_id, role) do update set version = excluded.version, passed_at = now();
  return true;
end
$$;

/** The roles the signed-in adult has trained for (and when). */
create function public.my_volunteer_training()
returns table (role text, passed_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select v.role, v.passed_at from public.volunteer_training v
   where v.user_id = public.current_adult()
     and v.version = public.volunteer_training_version()
     and v.passed_at > now() - interval '2 years'
   order by v.role
$$;

/** What the signed-in adult may do at this competition: roles, and which need training first. */
create function public.my_volunteer_roles(p_id uuid)
returns table (role text, allowed boolean, trained boolean)
language sql stable security definer
set search_path = ''
as $$
  select r, public.volunteer_may(p_id, r), public.has_volunteer_training(public.current_adult(), r)
    from unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r
   where public.can_judge(p_id)
     and (public.volunteer_may(p_id, r)
          or exists (select 1 from public.competition_judges j
                      where j.competition_id = p_id and j.user_id = public.current_adult()
                        and r = any (j.roles)))
$$;

/** The organiser sets a volunteer's roles. Audited. */
create function public.set_volunteer_roles(p_id uuid, p_user uuid, p_roles text[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  update public.competition_judges
     set roles = array(select distinct unnest(p_roles) order by 1)
   where competition_id = p_id and user_id = p_user;
  if not found then
    raise exception 'make them a judge first' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.volunteer_roles', 'competition:' || p_id, null,
    jsonb_build_object('user', p_user, 'roles', p_roles), null);
end
$$;

/** The volunteers with their roles and which they have trained for (organisers). */
create function public.competition_volunteers(p_id uuid)
returns table (user_id uuid, display_name text, head boolean, roles text[], trained text[])
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  return query
    select j.user_id, coalesce(a.display_name, '—'), j.head, j.roles,
           array(select r from unnest(j.roles) r
                  where public.has_volunteer_training(j.user_id, r) order by r)
      from public.competition_judges j
      left join public.adults a on a.user_id = j.user_id
     where j.competition_id = p_id
     order by a.display_name;
end
$$;

-- --- The checks, where each role's work is saved -------------------------------------------------

create function public.volunteer_check() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_role text := tg_argv[0];
  v_comp uuid;
begin
  if tg_table_name = 'competition_teams' then
    v_comp := new.competition_id;
    if v_role = 'scorekeeper' and new.checked_in is not distinct from old.checked_in then
      return new;
    end if;
    if v_role = 'inspector' and new.inspection is not distinct from old.inspection
       and new.inspection_checks is not distinct from old.inspection_checks then
      return new;
    end if;
  elsif tg_table_name = 'competition_matches' then
    v_comp := new.competition_id;
    if new.scored_at is not distinct from old.scored_at then
      return new; -- the draw moving a winner on, not a referee's result
    end if;
  else
    v_comp := new.competition_id;
  end if;
  if tg_table_name = 'competition_scores' then
    -- A timed run may be entered by a judge or a scorekeeper; a showcase only by a judge.
    if public.volunteer_may(v_comp, 'judge')
       or (new.rubric is null and public.volunteer_may(v_comp, 'scorekeeper')) then
      return new;
    end if;
  elsif public.volunteer_may(v_comp, v_role) then
    return new;
  end if;
  raise exception 'finish the % training for this role first (or ask the organiser for the role)',
    v_role using errcode = '42501';
end
$$;

create trigger competition_scores_volunteer before insert or update on public.competition_scores
  for each row execute function public.volunteer_check('judge');
create trigger competition_judge_notes_volunteer before insert or update
  on public.competition_judge_notes
  for each row execute function public.volunteer_check('judge');
create trigger competition_matches_volunteer before update on public.competition_matches
  for each row execute function public.volunteer_check('referee');
create trigger competition_teams_check_in_volunteer before update of checked_in
  on public.competition_teams
  for each row execute function public.volunteer_check('scorekeeper');
create trigger competition_teams_inspect_volunteer before update of inspection, inspection_checks
  on public.competition_teams
  for each row execute function public.volunteer_check('inspector');

revoke all on function public.volunteer_training_version(), public.volunteer_training_answers(text),
  public.has_volunteer_training(uuid, text), public.volunteer_may(uuid, text),
  public.pass_volunteer_training(text, int[]), public.my_volunteer_training(),
  public.my_volunteer_roles(uuid), public.set_volunteer_roles(uuid, uuid, text[]),
  public.competition_volunteers(uuid), public.volunteer_check()
  from public, anon, authenticated;
grant execute on function public.pass_volunteer_training(text, int[]),
  public.my_volunteer_training(), public.my_volunteer_roles(uuid),
  public.set_volunteer_roles(uuid, uuid, text[]), public.competition_volunteers(uuid)
  to authenticated;
