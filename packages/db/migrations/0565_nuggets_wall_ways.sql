-- Nuggets NG-e3a (docs/specs/nuggets.md NG-32, NG-33, NG-35, NG-38): more ways onto a class
-- board, and its time views. Public class.
--   * nugget_star_gains: every time a learner's stars for a Nugget go up, record_nugget_stars
--     now notes from how many to how many, and when (the time the phone sent, never later than
--     now). Only the board functions read it. Gains start with this migration: stars kept before
--     it count for "all time" only.
--   * Ways (NG-33): 'stars' (most stars), 'shortest' (how many Nuggets the learner solved with
--     the smallest working program of the board's people, ties shared) and 'improved' (stars
--     gained on Nuggets the learner had already solved, by going back and doing better).
--   * Time views (NG-32): 'all' (all time), 'week' (since Monday 00:00 South African time,
--     UTC+2, the turn of the weekly Nugget, NG-16) and 'term' (since the latest term start on or
--     before today, from the term dates of migration 0563: the school's or club's own, else the
--     platform's). With no term dates set, the term view is refused with words that say so.
--     'shortest' is all time only: a program's size has no date.
--   * nuggets_class_board_by(class, way, view) keeps every rule of nuggets_class_board: who
--     sees it, the module, the parent's switch, wall names only, top 10 and your own place, no
--     ranks with fewer than 10 people, a score of 0 is not on the board. nuggets_class_board
--     (most stars, all time) is now this with 'stars' and 'all'.
-- Still to come (NG-e3b, NG-e3c): the weekly Nugget's best times, the best community level and
-- the team board.

-- --- Gains ---------------------------------------------------------------------------------

create table public.nugget_star_gains (
  learner_id uuid not null references public.learners (id) on delete cascade,
  nugget_id text not null check (nugget_id ~ '^[a-z]+(-[a-z]+)*$' and length(nugget_id) <= 60),
  from_stars smallint not null check (from_stars between 0 and 2),
  to_stars smallint not null check (to_stars between 1 and 3),
  gained_at timestamptz not null,
  check (to_stars > from_stars)
);
create index nugget_star_gains_learner on public.nugget_star_gains (learner_id, gained_at);
alter table public.nugget_star_gains enable row level security;
revoke all on public.nugget_star_gains from public, anon, authenticated;
grant select, insert, delete on public.nugget_star_gains to service_role;

/**
 * Keeps a learner's stars for a Nugget, earned on their phone: the best of what is stored and
 * what is sent, and the smallest working size; a rise is noted in nugget_star_gains (NG-e3a).
 * Returns the stars now kept.
 */
create or replace function public.record_nugget_stars(p_nugget text, p_stars int, p_size int,
  p_solved_at timestamptz) returns smallint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_before smallint;
  v_kept smallint;
  v_at timestamptz := least(coalesce(p_solved_at, now()), now());
begin
  if v_learner is null then
    raise exception 'only a signed-in learner records Nugget stars' using errcode = '42501';
  end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'no consent to keep records for this learner' using errcode = '42501';
  end if;
  if not public.module_on_for_learner('nuggets', v_learner) then
    raise exception 'Nuggets are switched off here' using errcode = '42501';
  end if;
  if p_stars is null or p_stars not between 1 and 3 then
    raise exception 'stars must be 1, 2 or 3' using errcode = '22023';
  end if;
  if p_size is not null and p_size not between 1 and 999 then
    raise exception 'a program''s size is 1 to 999 blocks or lines' using errcode = '22023';
  end if;
  select s.stars into v_before from public.nugget_stars s
   where s.learner_id = v_learner and s.nugget_id = p_nugget
   for update;
  insert into public.nugget_stars (learner_id, nugget_id, stars, size, solved_at)
  values (v_learner, p_nugget, p_stars, p_size, v_at)
  on conflict (learner_id, nugget_id) do update
    set stars = greatest(public.nugget_stars.stars, excluded.stars),
        size = case
          when public.nugget_stars.size is null then excluded.size
          when excluded.size is null then public.nugget_stars.size
          else least(public.nugget_stars.size, excluded.size) end,
        solved_at = case when excluded.stars > public.nugget_stars.stars
          then excluded.solved_at else public.nugget_stars.solved_at end,
        received_at = now()
  returning stars into v_kept;
  if v_kept > coalesce(v_before, 0) then
    insert into public.nugget_star_gains (learner_id, nugget_id, from_stars, to_stars, gained_at)
    values (v_learner, p_nugget, coalesce(v_before, 0), v_kept, v_at);
  end if;
  return v_kept;
end
$$;
revoke all on function public.record_nugget_stars(text, int, int, timestamptz) from public, anon;
grant execute on function public.record_nugget_stars(text, int, int, timestamptz) to authenticated;

-- --- Time views ----------------------------------------------------------------------------

/** Monday 00:00 South African time (UTC+2) of this week: the weekly Nugget's turn (NG-16). */
create function public.nuggets_week_start(p_now timestamptz default now()) returns timestamptz
language sql stable
set search_path = ''
as $$
  select (date_trunc('week', (p_now at time zone 'UTC') + interval '2 hours')
          - interval '2 hours') at time zone 'UTC'
$$;
revoke all on function public.nuggets_week_start(timestamptz) from public, anon;
grant execute on function public.nuggets_week_start(timestamptz) to authenticated;

/**
 * The start of this term for an organisation (00:00 South African time): the latest term start
 * on or before today from its own term dates, else the platform's (migration 0563); null with
 * none set.
 */
create function public.nuggets_term_start(p_org uuid, p_now timestamptz default now())
returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  with t as (
    select a.starts from public.allowance_terms a
     where (a.level = 'organisation' and a.organisation_id = p_org)
        or (a.level = 'platform' and not exists (
              select 1 from public.allowance_terms o
               where o.level = 'organisation' and o.organisation_id = p_org))
     order by (a.level = 'organisation') desc
     limit 1
  )
  select (max(s)::timestamp - interval '2 hours') at time zone 'UTC'
    from t, unnest(t.starts) s
   where s <= ((p_now at time zone 'UTC') + interval '2 hours')::date
$$;
revoke all on function public.nuggets_term_start(uuid, timestamptz) from public, anon;
grant execute on function public.nuggets_term_start(uuid, timestamptz) to authenticated;

-- --- Scores --------------------------------------------------------------------------------

/**
 * A learner's score on a way since a time (null: all time), for a board whose people are
 * p_pool (for 'shortest': a Nugget counts when the learner's working size is no bigger than
 * the smallest of the others in the pool).
 */
create function public.nuggets_score(p_learner uuid, p_way text, p_since timestamptz,
  p_pool uuid[]) returns int
language sql stable security definer
set search_path = ''
as $$
  select case p_way
    when 'stars' then
      case when p_since is null then
        (select coalesce(sum(s.stars), 0)::int from public.nugget_stars s
          where s.learner_id = p_learner)
      else
        (select coalesce(sum(g.to_stars - g.from_stars), 0)::int from public.nugget_star_gains g
          where g.learner_id = p_learner and g.gained_at >= p_since)
      end
    when 'improved' then
      (select coalesce(sum(g.to_stars - g.from_stars), 0)::int from public.nugget_star_gains g
        where g.learner_id = p_learner and g.from_stars > 0
          and (p_since is null or g.gained_at >= p_since))
    when 'shortest' then
      (select count(*)::int from public.nugget_stars s
        where s.learner_id = p_learner and s.size is not null
          and s.size <= coalesce((select min(o.size) from public.nugget_stars o
                                   where o.nugget_id = s.nugget_id and o.size is not null
                                     and o.learner_id = any (p_pool)
                                     and o.learner_id <> p_learner), s.size))
  end
$$;
revoke all on function public.nuggets_score(uuid, text, timestamptz, uuid[])
  from public, anon, authenticated;

/** The people a class board may show (as nuggets_board_people), each with their score. */
create function public.nuggets_board_scores(p_class uuid, p_way text, p_since timestamptz)
returns table (learner_id uuid, adjective text, animal text, number smallint, score int)
language sql stable security definer
set search_path = ''
as $$
  with pool as (select array_agg(p.learner_id) as ids from public.nuggets_board_people(p_class) p)
  select r.learner_id, r.adjective, r.animal, r.number, r.score
    from (select p.learner_id, p.adjective, p.animal, p.number,
                 public.nuggets_score(p.learner_id, p_way, p_since, pool.ids) as score
            from public.nuggets_board_people(p_class) p, pool) r
   where r.score > 0
$$;
revoke all on function public.nuggets_board_scores(uuid, text, timestamptz)
  from public, anon, authenticated;

-- --- Boards --------------------------------------------------------------------------------

/**
 * A class's board on a way and a time view (NG-31 to NG-33, NG-35, NG-38): the top 10 and your
 * own row, with the rules of nuggets_class_board. Ways: stars, shortest, improved. Views: all,
 * week, term ('shortest' is all time only).
 */
create function public.nuggets_class_board_by(p_class uuid, p_way text, p_view text)
returns table (place int, adjective text, animal text, number smallint, score int, me boolean,
  taking_part int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_staff boolean := public.is_class_staff(p_class);
  v_class public.classes;
  v_since timestamptz;
  v_mine boolean;
  v_pool uuid[];
  v_count int;
  v_my_score int;
  v_my_place int;
begin
  if p_way is null or p_way not in ('stars', 'shortest', 'improved') then
    raise exception 'a board is by stars, shortest or improved' using errcode = '22023';
  end if;
  if p_view is null or p_view not in ('all', 'week', 'term') then
    raise exception 'a board is for all time, this week or this term' using errcode = '22023';
  end if;
  if p_way = 'shortest' and p_view <> 'all' then
    raise exception 'shortest solutions are for all time only' using errcode = '22023';
  end if;
  select * into v_class from public.classes c where c.id = p_class;
  if not found then
    raise exception 'no such class' using errcode = '42501';
  end if;
  v_mine := v_learner is not null and exists (
    select 1 from public.class_learners cl where cl.class_id = p_class and cl.learner_id = v_learner);
  if not (v_staff or (v_mine and v_class.nuggets_board = 'class')) then
    raise exception 'this board is for the class''s teachers' using errcode = '42501';
  end if;
  if not public.module_on_at('nuggets_wall', v_class.organisation_id, p_class) then
    raise exception 'the wall of fame is switched off here' using errcode = '42501';
  end if;
  if p_view = 'week' then
    v_since := public.nuggets_week_start();
  elsif p_view = 'term' then
    v_since := public.nuggets_term_start(v_class.organisation_id);
    if v_since is null then
      raise exception 'no term dates are set for this class' using errcode = '22023';
    end if;
  end if;

  select coalesce(array_agg(p.learner_id), '{}') into v_pool
    from public.nuggets_board_people(p_class) p;
  select count(*)::int into v_count from public.nuggets_board_scores(p_class, p_way, v_since) s;
  if v_mine then
    v_my_score := public.nuggets_score(v_learner, p_way, v_since, v_pool);
    select 1 + count(*)::int into v_my_place
      from public.nuggets_board_scores(p_class, p_way, v_since) s
     where s.learner_id <> v_learner and s.score > v_my_score;
  end if;

  if v_count >= 10 then
    return query
      select r.place, r.adjective, r.animal, r.number, r.score, false, v_count
        from (select s.learner_id, rank() over (order by s.score desc)::int as place,
                     s.adjective, s.animal, s.number, s.score
                from public.nuggets_board_scores(p_class, p_way, v_since) s) r
       where r.place <= 10 and r.learner_id is distinct from v_learner
       order by r.place, r.adjective, r.animal, r.number;
  end if;
  if v_mine and v_my_score > 0 then
    return query
      select case when v_count >= 10 then v_my_place end, l.wall_adjective, l.wall_animal,
             l.wall_number, v_my_score, true, v_count
        from public.learners l where l.id = v_learner;
  elsif v_count < 10 then
    -- Nobody's rows to show: one row that only says how many take part.
    return query select null::int, null::text, null::text, null::smallint, null::int, false,
      v_count;
  end if;
end
$$;
revoke all on function public.nuggets_class_board_by(uuid, text, text) from public, anon;
grant execute on function public.nuggets_class_board_by(uuid, text, text) to authenticated;

/** A class's board by most stars, all time (NG-e1): nuggets_class_board_by with stars and all. */
create or replace function public.nuggets_class_board(p_class uuid)
returns table (place int, adjective text, animal text, number smallint, stars int, me boolean,
  taking_part int)
language sql stable security definer
set search_path = ''
as $$
  select b.place, b.adjective, b.animal, b.number, b.score, b.me, b.taking_part
    from public.nuggets_class_board_by(p_class, 'stars', 'all') b
$$;
revoke all on function public.nuggets_class_board(uuid) from public, anon;
grant execute on function public.nuggets_class_board(uuid) to authenticated;
