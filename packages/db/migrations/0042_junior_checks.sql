-- Impact reporting IR-5b (spec §4.3): the Junior picture check. A Junior lesson can name 3–5
-- missions as its check (junior_check in the lesson's front matter). The teacher runs them with the
-- class before the lesson and again after it, from the printed or on-screen mission pictures (no
-- words to read), and records how many each learner got right, like the observations (0031). The
-- nightly job counts the change in learning_gain, next to the answer-sheet checks (0041).

create table public.junior_checks (
  -- Made on the teacher's phone (like observations, ADR-0014), so saving offline twice is harmless.
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  class_id uuid not null references public.classes (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  lesson_id text not null check (lesson_id ~ '^j-[a-z0-9]+(-[a-z0-9]+)*$'),
  moment text not null check (moment in ('before', 'after')),
  total smallint not null check (total between 3 and 5),
  score smallint not null,
  checked_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now(),
  constraint junior_checks_score check (score between 0 and total)
);
create index junior_checks_learner on public.junior_checks (learner_id, lesson_id, moment);
create index junior_checks_class on public.junior_checks (class_id, lesson_id);

alter table public.junior_checks enable row level security;
revoke all on public.junior_checks from anon, authenticated;
-- The same readers as observations: the class's teachers (with consents) and the child's guardians.
create policy who_may on public.junior_checks for select to authenticated
  using ((public.is_class_staff(class_id) and public.staff_sees_learner(learner_id))
    or public.is_guardian(learner_id));
grant select on public.junior_checks to authenticated;

/** A teacher records one learner's picture check score, before or after a Junior lesson. */
create function public.record_junior_check(
  p_id text,
  p_class uuid,
  p_learner uuid,
  p_lesson text,
  p_moment text,
  p_total int,
  p_score int,
  p_on date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher or coach can record a check' using errcode = '42501';
  end if;
  if not exists (select 1 from public.class_learners
                  where class_id = p_class and learner_id = p_learner) then
    raise exception 'that learner is not in this class' using errcode = '42501';
  end if;
  if not public.staff_sees_learner(p_learner) then
    raise exception 'the learner''s consents don''t allow records' using errcode = '42501';
  end if;
  if p_on > current_date or p_on < current_date - 366 then
    raise exception 'a check is from the last year, not the future' using errcode = '22023';
  end if;
  insert into public.junior_checks
    (id, class_id, learner_id, lesson_id, moment, total, score, checked_on, recorded_by)
  values (p_id, p_class, p_learner, p_lesson, p_moment, p_total, p_score, p_on, v_user)
  on conflict (id) do nothing;
end
$$;
revoke all on function public.record_junior_check(text, uuid, uuid, text, text, int, int, date)
  from public, anon;
grant execute on function public.record_junior_check(text, uuid, uuid, text, text, int, int, date)
  to authenticated;

/**
 * Junior picture checks into learning_gain (service role; called by build_stats): for each learner
 * and lesson, the latest "before" and the latest "after" of the same length; better, same or worse
 * on the day the "after" arrived, for the last 3 days like the other records. Added to the
 * answer-sheet rows build_check_stats has just written for those days.
 */
create function public.build_junior_check_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare v_n int;
begin
  with latest as (
    select distinct on (learner_id, lesson_id, moment)
           learner_id, lesson_id, moment, total, score, received_at
      from public.junior_checks
     order by learner_id, lesson_id, moment, received_at desc
  ), pairs as (
    select a.learner_id, a.lesson_id, a.received_at::date as day,
           case when a.score > b.score then 'better'
                when a.score = b.score then 'same' else 'worse' end as kind
      from latest a
      join latest b on b.learner_id = a.learner_id and b.lesson_id = a.lesson_id
                   and b.moment = 'before' and b.total = a.total
     where a.moment = 'after' and a.received_at::date >= current_date - 2
  )
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select p.day, 'learning_gain', p.lesson_id, p.kind, f.language, f.grade, f.province, f.quintile,
         f.area, f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from pairs p
    join public.stats_learner_facts f on f.learner_id = p.learner_id
   group by p.day, p.lesson_id, p.kind, f.language, f.grade, f.province, f.quintile, f.area,
            f.gender, f.age_band, f.user_type, f.organisation_id
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats()
$$;

revoke all on function public.build_junior_check_stats() from public, anon, authenticated;
grant execute on function public.build_junior_check_stats() to service_role;
