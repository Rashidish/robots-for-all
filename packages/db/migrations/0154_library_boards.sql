-- Community project library PL-e2 (docs/specs/project-library.md §4a, PL-16): top makers boards.
--
-- * The 10 makers with the most points in a season, per grade band (R–3, 4–6, 7–9, 10–12 and
--   adults), plus a board for no-fee schools (quintiles 1 to 3, from the maker's newest public
--   project), so young learners and township schools aren't compared with adults or
--   well-resourced schools.
-- * Season points are the points earned between the season's first and last day: reactions that
--   give points (0153) made in the season, remixes by others published in the season, and the
--   bonus of each level reached in the season. Boards reset each season by being worked out for
--   the season's dates; levels, titles and lifetime points never reset.
-- * Seasons are content (content/seasons), so the page passes the season's dates; a window is at
--   most 400 days.
-- * A maker shows with the nickname and school or club of their newest public project (the
--   credit line, 0147), their lifetime level and title. Only makers with a public project; learners
--   only while children's projects are public (legal switch community_projects_children).
-- * A parent or guardian can hide their child from the boards; the child's projects and card are
--   not affected.

create table public.library_board_hidden (
  learner_id uuid primary key references public.learners (id) on delete cascade,
  hidden_by uuid not null,
  hidden_at timestamptz not null default now()
);
alter table public.library_board_hidden enable row level security;
revoke all on public.library_board_hidden from public, anon, authenticated;

/** One maker's points earned from p_from up to and including p_to. */
create function public.library_season_points(p_learner uuid, p_adult uuid, p_from date,
  p_to date) returns int
language sql stable security definer
set search_path = ''
as $$
  with s as (select * from public.library_reward_settings where id = 1),
  mine as (
    select p.id, p.published_at from public.library_projects p
     where p.published_at is not null and p.status <> 'removed'
       and ((p_learner is not null and p.owner_learner = p_learner)
            or (p_adult is not null and p.owner_adult = p_adult))
  ), win as (
    select p_from::timestamptz as a, (p_to + 1)::timestamptz as b
  ), ranked as (
    select m.published_at, row_number() over (order by m.published_at, m.id) as n from mine m
  )
  select (
    coalesce((select sum(s.weights[array_position(
                array['like', 'love', 'idea', 'wow', 'built'], r.kind)])
                from public.library_reactions r, s, win
               where r.project in (select id from mine) and r.points
                 and r.reacted_at >= win.a and r.reacted_at < win.b), 0)
    + (select count(*) from public.library_projects x, win
        where x.remix_of in (select id from mine) and x.status <> 'removed'
          and x.published_at >= win.a and x.published_at < win.b)
      * (select remix_points from s)
    + coalesce((select sum(s.level_bonus[i])
                  from s, win, ranked k, generate_subscripts(s.levels, 1) i
                 where k.n = s.levels[i]
                   and k.published_at >= win.a and k.published_at < win.b), 0)
  )::int
$$;
revoke all on function public.library_season_points(uuid, uuid, date, date) from public, anon,
  authenticated;

/**
 * The boards for a season (anyone, also signed out): { "R-3": [...], "4-6", "7-9", "10-12",
 * "adults", "no_fee" }, each the top 10 as { name, org, points, level, title }, most points first.
 */
create function public.library_boards(p_from date, p_to date) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'a season is up to 400 days' using errcode = '22023';
  end if;
  with newest as (
    -- Each maker's newest public project gives the name and school shown.
    select distinct on (p.owner_learner, p.owner_adult)
           p.owner_learner, p.owner_adult, p.credit_name,
           public.library_credit_org(p) as org, public.library_no_fee(p) as no_fee
      from public.library_projects p
     where public.library_is_public(p)
     order by p.owner_learner, p.owner_adult, p.published_at desc
  ), makers as (
    select n.*,
           case when n.owner_learner is null then 'adults'
                when l.grade <= 3 then 'R-3' when l.grade <= 6 then '4-6'
                when l.grade <= 9 then '7-9' else '10-12' end as band,
           public.library_season_points(n.owner_learner, n.owner_adult, p_from, p_to) as points
      from newest n
      left join public.learners l on l.id = n.owner_learner
     where n.owner_learner is null
        or not exists (select 1 from public.library_board_hidden h
                        where h.learner_id = n.owner_learner)
  ), entries as (
    select m.*, b.board from makers m
     cross join lateral (select m.band as board union all
                         select 'no_fee' where m.no_fee) b
     where m.points > 0
  ), top as (
    select e.*, row_number() over (partition by e.board
                                   order by e.points desc, e.credit_name) as place
      from entries e
  ), cards as (
    select t.board, t.place, t.credit_name, t.org, t.points,
           public.library_maker_card(t.owner_learner, t.owner_adult) as card
      from top t where t.place <= 10
  )
  select coalesce(jsonb_object_agg(b.board, b.rows), '{}'::jsonb) into v
    from (select c.board,
                 jsonb_agg(jsonb_build_object('name', c.credit_name, 'org', c.org,
                                              'points', c.points,
                                              'level', (c.card ->> 'level')::int,
                                              'title', (c.card ->> 'title')::int)
                           order by c.place) as rows
            from cards c group by c.board) b;
  return v;
end
$$;
revoke all on function public.library_boards(date, date) from public;
grant execute on function public.library_boards(date, date) to anon, authenticated;

/**
 * The signed-in parent's children and whether each is hidden from the boards. Empty while
 * children's projects aren't public (nothing to hide from).
 */
create function public.my_children_boards() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'learner', l.id, 'nickname', l.nickname,
           'hidden', exists (select 1 from public.library_board_hidden h
                              where h.learner_id = l.id))
           order by l.nickname), '[]'::jsonb)
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
   where g.user_id = public.current_adult()
     and public.legal_switch_on('community_projects_children')
$$;
revoke all on function public.my_children_boards() from public, anon;
grant execute on function public.my_children_boards() to authenticated;

/** A parent or guardian hides their child from the boards, or shows them again. */
create function public.library_board_hide(p_learner uuid, p_hidden boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_learner is null or not public.is_guardian(p_learner) then
    raise exception 'only a parent or guardian can do this' using errcode = '42501';
  end if;
  if coalesce(p_hidden, true) then
    insert into public.library_board_hidden (learner_id, hidden_by)
    values (p_learner, public.current_adult())
    on conflict (learner_id) do update
      set hidden_by = excluded.hidden_by, hidden_at = now();
  else
    delete from public.library_board_hidden where learner_id = p_learner;
  end if;
end
$$;
revoke all on function public.library_board_hide(uuid, boolean) from public, anon;
grant execute on function public.library_board_hide(uuid, boolean) to authenticated;
