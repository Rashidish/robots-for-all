-- Nuggets NG-e3b (docs/specs/nuggets.md NG-16, NG-32, NG-35, NG-38): the weekly Nugget's best
-- times on class boards. Public class.
--   * nugget_week_times: a signed-in learner's best time this week on the weekly Nugget, sent
--     from the phone's timed mode (NG-16) only when the phone's own pick says the Nugget is this
--     week's. One row per learner, week and Nugget; the best (smallest) time is kept, so a resend
--     is harmless. Only a time from this week (Monday 00:00 South African time) is taken; the
--     learner's rows from earlier weeks are deleted when a new one comes (nothing else reads
--     them). A time is 1 second to 1 hour.
--   * The week's Nugget is checked on the board: every phone on the same build picks the same
--     Nugget, but a new build in the week can change the pick, so a board counts only the Nugget
--     that most of its people timed this week (ties: the first by id). Times for any other Nugget
--     never reach the board.
--   * A new way, 'fastest' (this week only), on nuggets_class_board_by: the smallest time wins;
--     every rule of the board stays (who sees it, the module, the parent's switch, wall names
--     only, top 10 and your own place, no ranks under 10 people).

create table public.nugget_week_times (
  learner_id uuid not null references public.learners (id) on delete cascade,
  week_start timestamptz not null,
  nugget_id text not null check (nugget_id ~ '^[a-z]+(-[a-z]+)*$' and length(nugget_id) <= 60),
  ms int not null check (ms between 1000 and 3600000),
  timed_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (learner_id, week_start, nugget_id)
);
create index nugget_week_times_week on public.nugget_week_times (week_start, nugget_id);
alter table public.nugget_week_times enable row level security;
revoke all on public.nugget_week_times from public, anon, authenticated;
grant select, insert, update, delete on public.nugget_week_times to service_role;

/**
 * Keeps a learner's time on this week's Nugget (NG-e3b): the best of what is stored and what is
 * sent. Refuses a time from before this week (the phone then drops it). Returns the time kept.
 */
create function public.record_nugget_week_time(p_nugget text, p_ms int, p_timed_at timestamptz)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_at timestamptz := least(coalesce(p_timed_at, now()), now());
  v_week timestamptz := public.nuggets_week_start();
  v_kept int;
begin
  if v_learner is null then
    raise exception 'only a signed-in learner records a Nugget time' using errcode = '42501';
  end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'no consent to keep records for this learner' using errcode = '42501';
  end if;
  if not public.module_on_for_learner('nuggets', v_learner) then
    raise exception 'Nuggets are switched off here' using errcode = '42501';
  end if;
  if p_nugget is null or p_nugget !~ '^[a-z]+(-[a-z]+)*$' or length(p_nugget) > 60 then
    raise exception 'no such Nugget' using errcode = '22023';
  end if;
  if p_ms is null or p_ms not between 1000 and 3600000 then
    raise exception 'a time is 1 second to 1 hour' using errcode = '22023';
  end if;
  if v_at < v_week then
    raise exception 'only this week''s times go on the board' using errcode = '22023';
  end if;
  delete from public.nugget_week_times w
   where w.learner_id = v_learner and w.week_start < v_week;
  insert into public.nugget_week_times (learner_id, week_start, nugget_id, ms, timed_at)
  values (v_learner, v_week, p_nugget, p_ms, v_at)
  on conflict (learner_id, week_start, nugget_id) do update
    set ms = least(public.nugget_week_times.ms, excluded.ms),
        timed_at = case when excluded.ms < public.nugget_week_times.ms
          then excluded.timed_at else public.nugget_week_times.timed_at end,
        received_at = now()
  returning ms into v_kept;
  return v_kept;
end
$$;
revoke all on function public.record_nugget_week_time(text, int, timestamptz) from public, anon;
grant execute on function public.record_nugget_week_time(text, int, timestamptz) to authenticated;

/**
 * This week's Nugget for a board whose people are p_pool: the Nugget most of them timed this
 * week (ties: the first by id); null when none did.
 */
create function public.nuggets_pool_week_nugget(p_pool uuid[]) returns text
language sql stable security definer
set search_path = ''
as $$
  select w.nugget_id from public.nugget_week_times w
   where w.week_start = public.nuggets_week_start() and w.learner_id = any (p_pool)
   group by w.nugget_id
   order by count(*) desc, w.nugget_id
   limit 1
$$;
revoke all on function public.nuggets_pool_week_nugget(uuid[]) from public, anon, authenticated;

/**
 * A learner's score on a way since a time (as migration 0565). 'fastest': the learner's best
 * time this week, in milliseconds, on the week's Nugget of the pool (0 when none).
 */
create or replace function public.nuggets_score(p_learner uuid, p_way text, p_since timestamptz,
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
    when 'fastest' then
      (select coalesce(min(w.ms), 0)::int from public.nugget_week_times w
        where w.learner_id = p_learner and w.week_start = public.nuggets_week_start()
          and w.nugget_id = public.nuggets_pool_week_nugget(p_pool))
  end
$$;
revoke all on function public.nuggets_score(uuid, text, timestamptz, uuid[])
  from public, anon, authenticated;

/**
 * A class's board on a way and a time view (as migration 0565), with 'fastest' (this week only):
 * the smallest time ranks first.
 */
create or replace function public.nuggets_class_board_by(p_class uuid, p_way text, p_view text)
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
  v_low boolean := p_way = 'fastest';
begin
  if p_way is null or p_way not in ('stars', 'shortest', 'improved', 'fastest') then
    raise exception 'a board is by stars, shortest, improved or fastest' using errcode = '22023';
  end if;
  if p_view is null or p_view not in ('all', 'week', 'term') then
    raise exception 'a board is for all time, this week or this term' using errcode = '22023';
  end if;
  if p_way = 'shortest' and p_view <> 'all' then
    raise exception 'shortest solutions are for all time only' using errcode = '22023';
  end if;
  if p_way = 'fastest' and p_view <> 'week' then
    raise exception 'fastest times are for this week only' using errcode = '22023';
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
     where s.learner_id <> v_learner
       and case when v_low then s.score < v_my_score else s.score > v_my_score end;
  end if;

  if v_count >= 10 then
    return query
      select r.place, r.adjective, r.animal, r.number, r.score, false, v_count
        from (select s.learner_id,
                     rank() over (order by case when v_low then s.score else -s.score end)::int
                       as place,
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
