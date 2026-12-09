-- Community project library PL-e1 (docs/specs/project-library.md §4a, PL-13 to PL-15): maker
-- levels, points and titles.
--
-- * Levels from published projects (3, 7, 11, 16, 21: Tinkerer, Builder, Maker, Engineer,
--   Inventor), each with bonus points. A project counts once published, and keeps counting if its
--   maker withdraws it; not once a moderator removed it. Remixes count as projects.
-- * Reaction points at the weights (👍 1, ❤️ 2, 💡 3, 🤩 4, 🛠️ 5), and 8 points for each published
--   remix by someone else. A reaction gives points only when it was made by an account at least
--   7 days old that hadn't already given points with 20 reactions in the 24 hours before; makers
--   can't react to their own projects (0148). Changing a reaction moves its points.
-- * Maker points = level bonus + reaction points + remix points; the title comes from the points
--   (Spark, Trailblazer 100, Pioneer 400, Visionary 1 000, Legend 2 500). Nothing is stored: the
--   card is worked out when it is read, so changing a setting changes it for everyone at once.
-- Weights, remix points, levels, bonuses and title thresholds are owners' settings (audited).
-- Team projects (counting for every member) wait for teams in the library.

-- Accounts made before this migration count as old enough to give points.
alter table public.adults add column created_at timestamptz;
update public.adults set created_at = now() - interval '7 days';
alter table public.adults alter column created_at set default now(),
  alter column created_at set not null;

-- Whether a reaction gives its maker points (decided when it is made; fairness rules above).
alter table public.library_reactions add column points boolean not null default true;
create index library_reactions_points on public.library_reactions (reactor, reacted_at)
  where points;

create table public.library_reward_settings (
  id int primary key default 1 check (id = 1),
  -- like, love, idea, wow, built
  weights int[] not null default '{1,2,3,4,5}'
    check (cardinality(weights) = 5 and 0 <= all (weights) and 50 >= all (weights)),
  remix_points int not null default 8 check (remix_points between 0 and 100),
  -- Published projects for Tinkerer, Builder, Maker, Engineer and Inventor, rising.
  levels int[] not null default '{3,7,11,16,21}'
    check (cardinality(levels) = 5 and 1 <= all (levels) and 500 >= all (levels)),
  level_bonus int[] not null default '{50,100,150,250,400}'
    check (cardinality(level_bonus) = 5 and 0 <= all (level_bonus) and 5000 >= all (level_bonus)),
  -- Points for Trailblazer, Pioneer, Visionary and Legend (Spark from 0), rising.
  titles int[] not null default '{100,400,1000,2500}'
    check (cardinality(titles) = 4 and 1 <= all (titles) and 1000000 >= all (titles)),
  min_account_days int not null default 7 check (min_account_days between 0 and 60),
  daily_point_reactions int not null default 20 check (daily_point_reactions between 1 and 200),
  updated_at timestamptz not null default now()
);
insert into public.library_reward_settings (id) values (1);
alter table public.library_reward_settings enable row level security;
revoke all on public.library_reward_settings from public, anon, authenticated;

/** True when every value is above the one before it. */
create function public.library_rising(v int[]) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(bool_and(v[i] > v[i - 1]), true) from generate_subscripts(v, 1) i where i > 1
$$;
alter table public.library_reward_settings
  add constraint library_reward_levels_rising check (public.library_rising(levels)),
  add constraint library_reward_titles_rising check (public.library_rising(titles));

/** Whether the signed-in account may give points with a new reaction now (fairness rules). */
create function public.library_reaction_gives_points(p_reactor text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select (case when public.current_learner() is not null
                 then (select l.created_at from public.learners l
                        where l.id = public.current_learner())
                 else (select a.created_at from public.adults a
                        where a.user_id = public.current_adult())
            end) <= now() - make_interval(days => s.min_account_days)
       and (select count(*) from public.library_reactions r
             where r.reactor = p_reactor and r.points
               and r.reacted_at > now() - interval '24 hours') < s.daily_point_reactions
      from public.library_reward_settings s where s.id = 1), false)
$$;
revoke all on function public.library_reaction_gives_points(text) from public, anon,
  authenticated;

/** React to a project (as in 0148), now recording whether the reaction gives points. */
create or replace function public.library_react(p_project text, p_kind text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reactor text := public.library_reactor();
  p public.library_projects;
  v_was text;
begin
  if v_reactor is null then
    raise exception 'sign in to react' using errcode = '42501';
  end if;
  if public.current_learner() is not null
     and not public.legal_switch_on('community_projects_children') then
    raise exception 'reactions are not open to learners yet' using errcode = '42501';
  end if;
  if p_kind is not null and p_kind not in ('like', 'love', 'idea', 'wow', 'built') then
    raise exception 'not a reaction' using errcode = '22023';
  end if;
  select * into p from public.library_projects where id = p_project;
  if p.id is null or not public.library_is_public(p) then
    raise exception 'no such project' using errcode = 'P0002';
  end if;
  if (p.owner_learner is not null and p.owner_learner = public.current_learner())
     or (p.owner_adult is not null and p.owner_adult = public.current_adult()) then
    raise exception 'you cannot react to your own project' using errcode = '42501';
  end if;
  delete from public.library_reaction_taps where tapped_at < now() - interval '1 hour';
  if (select count(*) from public.library_reaction_taps t where t.reactor = v_reactor) >= 100 then
    raise exception 'too many reactions: try again later' using errcode = '54000';
  end if;
  insert into public.library_reaction_taps (reactor) values (v_reactor);

  select kind into v_was from public.library_reactions
   where project = p.id and reactor = v_reactor;
  if p_kind is null or p_kind = v_was then
    delete from public.library_reactions where project = p.id and reactor = v_reactor;
  elsif v_was is not null then
    -- Changing a reaction moves its points (or its lack of them).
    update public.library_reactions set kind = p_kind, reacted_at = now()
     where project = p.id and reactor = v_reactor;
  else
    insert into public.library_reactions (project, reactor, kind, points)
    values (p.id, v_reactor, p_kind, public.library_reaction_gives_points(v_reactor));
  end if;
  return public.library_reactions_of(p.id);
end
$$;

/**
 * A maker's card: published projects, level (0 to 5), points and title (0 Spark to 4 Legend),
 * and how far the next level and title are. For one maker: a learner or an adult.
 */
create function public.library_maker_card(p_learner uuid, p_adult uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with s as (select * from public.library_reward_settings where id = 1),
  mine as (
    select p.id from public.library_projects p
     where p.published_at is not null and p.status <> 'removed'
       and ((p_learner is not null and p.owner_learner = p_learner)
            or (p_adult is not null and p.owner_adult = p_adult))
  ), counts as (
    select (select count(*)::int from mine) as published,
           coalesce((select sum(s.weights[array_position(
                       array['like', 'love', 'idea', 'wow', 'built'], r.kind)])
                       from public.library_reactions r, s
                      where r.project in (select id from mine) and r.points), 0)::int
             as reaction_points,
           (select count(*)::int from public.library_projects x
             where x.remix_of in (select id from mine)
               and x.published_at is not null and x.status <> 'removed') as remixes
  ), level as (
    select c.*, (select count(*)::int from unnest(s.levels) n where c.published >= n) as level
      from counts c, s
  ), points as (
    select l.*,
           coalesce((select sum(b)::int from unnest(s.level_bonus[1:l.level]) b), 0) as bonus,
           l.remixes * s.remix_points as remix_points
      from level l, s
  ), total as (
    select p.*, p.bonus + p.reaction_points + p.remix_points as points from points p
  )
  select jsonb_build_object(
           'published', t.published, 'level', t.level,
           'next_level_at', s.levels[t.level + 1],
           'bonus', t.bonus, 'reaction_points', t.reaction_points, 'remixes', t.remixes,
           'remix_points', t.remix_points, 'points', t.points,
           'title', (select count(*)::int from unnest(s.titles) n where t.points >= n),
           'next_title_at', (select min(n) from unnest(s.titles) n where n > t.points))
    from total t, s
$$;
revoke all on function public.library_maker_card(uuid, uuid) from public, anon, authenticated;

/** The signed-in maker's own card (My projects). */
create function public.my_maker_card() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.current_learner() is null and public.current_adult() is null then null
              else public.library_maker_card(public.current_learner(), public.current_adult())
         end
$$;
revoke all on function public.my_maker_card() from public, anon;
grant execute on function public.my_maker_card() to authenticated;

/** The level badges the caller earned, besides Featured Maker (as in 0152), newest first. */
create or replace function public.my_library_badges()
returns table (badge text, project_id text, title text, month date)
language sql stable security definer
set search_path = ''
as $$
  select b.badge, b.project_id, b.title, b.month from (
    select ('{level-inventor,level-engineer,level-maker,level-builder,level-tinkerer}'::text[])
             [6 - n] as badge, null::text as project_id, null::text as title, null::date as month,
           0 as sort, n
      from generate_series(1, 5) n
     where (public.current_learner() is not null or public.current_adult() is not null)
       and n <= (public.library_maker_card(public.current_learner(),
                                           public.current_adult()) ->> 'level')::int
    union all
    select 'featured-maker', p.id, p.title, f.month, 1, 0
      from public.library_featured f
      join public.library_projects p on p.id = f.project_id
     where (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
       and p.status <> 'removed'
       and f.month <= now()::date
  ) b
  order by b.sort, b.n desc, b.month desc, b.project_id
$$;

/** One published project for its page (as in 0151), with its maker's level and title. */
create or replace function public.library_public_project(p_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'description', p.description,
           'difficulty', p.difficulty, 'phase', p.phase, 'grades', to_jsonb(p.grades),
           'machines', to_jsonb(p.machines), 'electronics', to_jsonb(p.electronics),
           'parts', p.parts, 'safety_notes', to_jsonb(p.safety_notes),
           'adult_help', p.adult_help, 'photos', to_jsonb(p.photo_items),
           'program', p.code_item, 'credit_name', p.credit_name,
           'credit_org', public.library_credit_org(p), 'published_at', p.published_at,
           'version', p.version,
           'steps', coalesce((select jsonb_agg(jsonb_build_object('body', s.body,
                      'photo', s.photo_item) order by s.position)
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb),
           'remix_of', (select public.library_credit_of(o) from public.library_projects o
                         where o.id = p.remix_of and public.library_is_public(o)),
           'remixes', coalesce((select jsonb_agg(public.library_credit_of(r)
                         order by r.published_at desc)
                         from public.library_projects r
                        where r.remix_of = p.id and public.library_is_public(r)), '[]'::jsonb),
           'featured', (select max(f.month) from public.library_featured f
                         where f.project_id = p.id and f.month <= now()::date),
           'maker', (select jsonb_build_object('level', c -> 'level', 'title', c -> 'title')
                       from public.library_maker_card(p.owner_learner, p.owner_adult) c))
    from public.library_projects p
   where p.id = p_id and public.library_is_public(p)
$$;

/** The reward settings (owners, audited). */
create function public.library_reward_settings_set(p_weights int[], p_remix_points int,
  p_levels int[], p_level_bonus int[], p_titles int[], p_min_account_days int,
  p_daily_point_reactions int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets the rewards' using errcode = '42501';
  end if;
  update public.library_reward_settings
     set weights = p_weights, remix_points = p_remix_points, levels = p_levels,
         level_bonus = p_level_bonus, titles = p_titles, min_account_days = p_min_account_days,
         daily_point_reactions = p_daily_point_reactions, updated_at = now()
   where id = 1;
  perform public.write_audit('library.reward_settings', 'library_reward_settings', null,
    jsonb_build_object('weights', p_weights, 'remix_points', p_remix_points, 'levels', p_levels,
      'level_bonus', p_level_bonus, 'titles', p_titles, 'min_account_days', p_min_account_days,
      'daily_point_reactions', p_daily_point_reactions), null);
end
$$;
revoke all on function public.library_reward_settings_set(int[], int, int[], int[], int[], int,
  int) from public, anon;
grant execute on function public.library_reward_settings_set(int[], int, int[], int[], int[], int,
  int) to authenticated;

/** The reward settings for the back office (staff only). */
create function public.library_reward_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return (select to_jsonb(s) - 'id' from public.library_reward_settings s where s.id = 1);
end
$$;
revoke all on function public.library_reward_settings_read() from public, anon;
grant execute on function public.library_reward_settings_read() to authenticated;
