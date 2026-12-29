-- Nuggets NG-e3b1 (docs/specs/nuggets.md NG-16, NG-32, NG-35, NG-38): the weekly Nugget's best
-- times reach the server, and a class board of the fastest this week. Public class.
--   * nugget_week_times: a signed-in learner's best time on a Nugget's timed mode (NG-16), per
--     week (Monday 00:00 South African time, nuggets_week_start, migration 0565). Only this
--     week's best is kept: a time from an earlier week is not stored, and the learner's rows from
--     before last week are deleted when a new time comes. One row per learner, Nugget and week;
--     no program, no tries, only the time in milliseconds and when it was made.
--   * record_nugget_time(nugget, ms, at): the same checks as record_nugget_stars (a signed-in
--     learner, the parent's record consent, Nuggets on for the learner); 1 second to 1 hour; the
--     time never later than now; the best (smallest) kept. Returns the best kept this week, or
--     null for a time from an earlier week (the phone then drops it).
--   * Which Nugget is this week's is worked out on the phone from the build's list (NG-16), so
--     the server can't know it (as NG-d3b notes). The phone sends any timed Nugget's time, and a
--     board asks for one Nugget: the page asks only for this week's. A time sent for another
--     Nugget lands on a board nobody is shown.
--   * nuggets_class_fastest(class, nugget): the top 10 by the smallest time this week on that
--     Nugget, and your own row, with every rule of nuggets_class_board_by (who sees it, the wall
--     of fame module, the parent's switch, wall names only, no ranks with fewer than 10 people).

create table public.nugget_week_times (
  learner_id uuid not null references public.learners (id) on delete cascade,
  nugget_id text not null check (nugget_id ~ '^[a-z]+(-[a-z]+)*$' and length(nugget_id) <= 60),
  week_start timestamptz not null,
  best_ms int not null check (best_ms between 1000 and 3600000),
  timed_at timestamptz not null,
  primary key (learner_id, nugget_id, week_start)
);
create index nugget_week_times_week on public.nugget_week_times (nugget_id, week_start);
alter table public.nugget_week_times enable row level security;
revoke all on public.nugget_week_times from public, anon, authenticated;
grant select, insert, update, delete on public.nugget_week_times to service_role;

/**
 * Keeps a learner's best time this week on a Nugget's timed mode (NG-16), made on their phone.
 * Returns the best kept this week, or null when the time is from an earlier week.
 */
create function public.record_nugget_time(p_nugget text, p_ms int, p_timed_at timestamptz)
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
    raise exception 'only a signed-in learner records Nugget times' using errcode = '42501';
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
  -- Only this week's times are kept (the weekly Nugget's turn); last week's rows go too.
  delete from public.nugget_week_times t
   where t.learner_id = v_learner and t.week_start < v_week - interval '7 days';
  if v_at < v_week then
    return null;
  end if;
  insert into public.nugget_week_times (learner_id, nugget_id, week_start, best_ms, timed_at)
  values (v_learner, p_nugget, v_week, p_ms, v_at)
  on conflict (learner_id, nugget_id, week_start) do update
    set best_ms = least(public.nugget_week_times.best_ms, excluded.best_ms),
        timed_at = case when excluded.best_ms < public.nugget_week_times.best_ms
          then excluded.timed_at else public.nugget_week_times.timed_at end
  returning best_ms into v_kept;
  return v_kept;
end
$$;
revoke all on function public.record_nugget_time(text, int, timestamptz) from public, anon;
grant execute on function public.record_nugget_time(text, int, timestamptz) to authenticated;

/** The people a class board may show (nuggets_board_people) with their best time this week. */
create function public.nuggets_board_times(p_class uuid, p_nugget text)
returns table (learner_id uuid, adjective text, animal text, number smallint, ms int)
language sql stable security definer
set search_path = ''
as $$
  select p.learner_id, p.adjective, p.animal, p.number, w.best_ms
    from public.nuggets_board_people(p_class) p
    join public.nugget_week_times w
      on w.learner_id = p.learner_id and w.nugget_id = p_nugget
     and w.week_start = public.nuggets_week_start()
$$;
revoke all on function public.nuggets_board_times(uuid, text) from public, anon, authenticated;

/**
 * A class's board of the fastest this week on one Nugget (NG-32, NG-35, NG-38): the top 10 by
 * the smallest time and your own row, with the rules of nuggets_class_board_by.
 */
create function public.nuggets_class_fastest(p_class uuid, p_nugget text)
returns table (place int, adjective text, animal text, number smallint, ms int, me boolean,
  taking_part int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_staff boolean := public.is_class_staff(p_class);
  v_class public.classes;
  v_mine boolean;
  v_count int;
  v_my_ms int;
  v_my_place int;
begin
  if p_nugget is null or p_nugget !~ '^[a-z]+(-[a-z]+)*$' or length(p_nugget) > 60 then
    raise exception 'no such Nugget' using errcode = '22023';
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

  select count(*)::int into v_count from public.nuggets_board_times(p_class, p_nugget) s;
  if v_mine then
    select w.best_ms into v_my_ms from public.nugget_week_times w
     where w.learner_id = v_learner and w.nugget_id = p_nugget
       and w.week_start = public.nuggets_week_start();
    if v_my_ms is not null then
      select 1 + count(*)::int into v_my_place
        from public.nuggets_board_times(p_class, p_nugget) s
       where s.learner_id <> v_learner and s.ms < v_my_ms;
    end if;
  end if;

  if v_count >= 10 then
    return query
      select r.place, r.adjective, r.animal, r.number, r.ms, false, v_count
        from (select s.learner_id, rank() over (order by s.ms)::int as place,
                     s.adjective, s.animal, s.number, s.ms
                from public.nuggets_board_times(p_class, p_nugget) s) r
       where r.place <= 10 and r.learner_id is distinct from v_learner
       order by r.place, r.adjective, r.animal, r.number;
  end if;
  if v_mine and v_my_ms is not null then
    return query
      select case when v_count >= 10 then v_my_place end, l.wall_adjective, l.wall_animal,
             l.wall_number, v_my_ms, true, v_count
        from public.learners l where l.id = v_learner;
  elsif v_count < 10 then
    -- Nobody's rows to show: one row that only says how many take part.
    return query select null::int, null::text, null::text, null::smallint, null::int, false,
      v_count;
  end if;
end
$$;
revoke all on function public.nuggets_class_fastest(uuid, text) from public, anon;
grant execute on function public.nuggets_class_fastest(uuid, text) to authenticated;
