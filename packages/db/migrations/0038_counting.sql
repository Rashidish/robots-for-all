-- Impact reporting IR-2 (docs/specs/impact-reporting.md §4.2, §8, §9): two counters so reports
-- don't undercount paper use.
--  * Prints: every Print and Download of a handbook, slides, answer sheet, template or Junior
--    mission sheet adds one anonymous event. No account id, no cookie, no IP (the /db/ proxy sends
--    none) and no time of day: only the day. The browser calls it signed out, always; the only hint
--    of who printed is "learner" or "adult" when someone is signed in on that device. Raw events
--    are rolled into daily counts and deleted by IR-3 (kept at most 2 days).
--  * "I taught this to N learners": a signed-in teacher or coach records it as their own (no class
--    gender counts: their learners answered at enrolment); a signed-out teacher records an
--    anonymous count, with grade, province and the class's girls and boys if they like (§5.3).
--    Anonymous counts are reported separately (§9).
-- Both go through insert-only functions with a shared per-minute limit; nobody can read the rows
-- except the server (IR-3 aggregates them).

create type public.print_kind as enum ('handbook', 'slides', 'answer_sheet', 'template', 'mission_sheet');

create table public.print_events (
  id bigint generated always as identity primary key,
  day date not null default current_date,
  item text not null check (item ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  kind public.print_kind not null,
  language text not null check (language ~ '^[a-z]{2,3}$'),
  grades smallint[] not null default '{}'
    check (cardinality(grades) <= 13 and grades <@ '{0,1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[]),
  who text check (who in ('learner', 'adult'))
);
create index print_events_day on public.print_events (day);

create table public.taught_counts (
  id bigint generated always as identity primary key,
  lesson_id text not null check (lesson_id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  taught_on date not null,
  learners smallint not null check (learners between 1 and 500),
  grade smallint check (grade between 0 and 12),
  province text check (province is null or length(province) <= 40),
  girls smallint check (girls between 0 and 500),
  boys smallint check (boys between 0 and 500),
  -- The signed-in teacher or coach (their own record); null for an anonymous count.
  adult_id uuid references auth.users (id) on delete set null,
  signed_in boolean not null,
  recorded_on date not null default current_date,
  check (coalesce(girls, 0) + coalesce(boys, 0) <= learners),
  check (not signed_in or (girls is null and boys is null))
);
create index taught_counts_adult on public.taught_counts (adult_id) where adult_id is not null;

-- One row per minute: how many counter calls arrived (no people in it). Old minutes are cleared
-- as new ones come in.
create table public.counter_minutes (
  minute timestamptz primary key,
  calls int not null default 0
);

alter table public.print_events enable row level security;
alter table public.taught_counts enable row level security;
alter table public.counter_minutes enable row level security;
revoke all on public.print_events, public.taught_counts, public.counter_minutes
  from public, anon, authenticated;

/** True while the counters are under their shared limit this minute (spam on the counters, §9). */
create function public.counter_room(p_limit int default 600) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_minute timestamptz := date_trunc('minute', now());
  v_calls int;
begin
  delete from public.counter_minutes where minute < v_minute - interval '10 minutes';
  insert into public.counter_minutes as m (minute, calls) values (v_minute, 1)
  on conflict (minute) do update set calls = m.calls + 1
  returning calls into v_calls;
  return v_calls <= p_limit;
end
$$;

/**
 * Adds print events (at most 20 a call, so an offline queue goes in a few calls). Each event:
 * {item, kind, language, grades, day?}; a queued event keeps the day it was printed (up to 2 days
 * back). Unknown fields are ignored; a bad event is skipped, not an error. Returns how many were kept.
 */
create function public.count_prints(p_events jsonb, p_who text default null)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_day date;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 prints at a time' using errcode = '22023';
  end if;
  if p_who is not null and p_who not in ('learner', 'adult') then p_who := null; end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      v_day := coalesce((v_event ->> 'day')::date, current_date);
      if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      insert into public.print_events (day, item, kind, language, grades, who)
      values (
        v_day,
        v_event ->> 'item',
        (v_event ->> 'kind')::public.print_kind,
        v_event ->> 'language',
        coalesce(
          (select array_agg(g::smallint) from jsonb_array_elements_text(
             case when jsonb_typeof(v_event -> 'grades') = 'array' then v_event -> 'grades' else '[]' end
           ) as g),
          '{}'),
        p_who);
      v_kept := v_kept + 1;
    exception when others then
      -- A bad event (wrong kind, id or grade) is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

/**
 * "I taught this to N learners" (§4.2). Signed in: only a teacher or coach of a class, recorded as
 * their own, without girls and boys. Signed out: an anonymous count, with grade, province, girls
 * and boys if given. The date defaults to today and can't be in the future or over a year back.
 */
create function public.record_taught(
  p_lesson text,
  p_learners int,
  p_on date default null,
  p_grade int default null,
  p_province text default null,
  p_girls int default null,
  p_boys int default null
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_adult uuid := public.current_adult();
  v_on date := coalesce(p_on, current_date);
begin
  if public.current_learner() is not null then
    raise exception 'only teachers and coaches record lessons taught' using errcode = '42501';
  end if;
  if v_on > current_date or v_on < current_date - 366 then
    raise exception 'choose a day in the last year' using errcode = '22023';
  end if;
  if v_adult is not null and not exists (
    select 1 from public.class_staff cs where cs.user_id = v_adult
  ) then
    raise exception 'only teachers and coaches record lessons taught' using errcode = '42501';
  end if;
  if v_adult is null and auth.uid() is not null then
    raise exception 'only teachers and coaches record lessons taught' using errcode = '42501';
  end if;
  if not public.counter_room() then return false; end if;
  insert into public.taught_counts
    (lesson_id, taught_on, learners, grade, province, girls, boys, adult_id, signed_in)
  values (
    p_lesson, v_on, p_learners, p_grade, nullif(p_province, ''),
    case when v_adult is null then p_girls end,
    case when v_adult is null then p_boys end,
    v_adult, v_adult is not null);
  return true;
end
$$;

/** A teacher's or coach's own "I taught this" records for a lesson (newest first). */
create function public.my_taught(p_lesson text)
returns table (taught_on date, learners smallint)
language sql stable security definer
set search_path = ''
as $$
  select t.taught_on, t.learners from public.taught_counts t
   where t.adult_id = public.current_adult() and t.lesson_id = p_lesson
   order by t.taught_on desc, t.id desc
   limit 20
$$;

revoke all on function public.counter_room(int), public.count_prints(jsonb, text),
  public.record_taught(text, int, date, int, text, int, int), public.my_taught(text)
from public, anon, authenticated;
grant execute on function public.count_prints(jsonb, text),
  public.record_taught(text, int, date, int, text, int, int) to anon, authenticated;
grant execute on function public.my_taught(text) to authenticated;
