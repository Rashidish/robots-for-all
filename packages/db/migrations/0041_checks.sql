-- Impact reporting IR-5 (docs/specs/impact-reporting.md §4.3, §4.4): before-and-after checks and
-- the teacher confidence check.
--  * A key lesson's check is done on the learner's phone at the start (Predict) and again at the
--    end (Make). The two scores travel on the learner's existing answer sheet record, nothing more.
--  * Reports show only the change, counted: how many learners did better, the same or worse.
--  * Teachers and coaches answer two questions (1 to 5) at the start and end of each term
--    (a calendar quarter, as in the report builder). Never more than twice a term: one answer,
--    or one "not now", per moment.

-- --- Check scores on the answer sheet record -----------------------------------------------------

alter table public.sheet_records
  add column check_total smallint,
  add column check_before smallint,
  add column check_after smallint,
  add constraint sheet_records_check_scores check (
    (check_total is null and check_before is null and check_after is null)
    or (check_total is not null and check_total between 3 and 5
        and (check_before is not null or check_after is not null)
        and coalesce(check_before, 0) between 0 and check_total
        and coalesce(check_after, 0) between 0 and check_total));

grant insert (check_total, check_before, check_after) on public.sheet_records to authenticated;
grant update (check_total, check_before, check_after) on public.sheet_records to authenticated;

-- --- Teacher confidence -------------------------------------------------------------------------

create table public.teacher_confidence (
  user_id uuid not null references auth.users (id) on delete cascade,
  term text not null check (term ~ '^[0-9]{4}-T[1-4]$'),
  moment text not null check (moment in ('start', 'end')),
  -- Both null: "not now" (not asked again for this moment).
  teaching smallint check (teaching between 1 and 5),
  caps smallint check (caps between 1 and 5),
  answered_on date not null default current_date,
  primary key (user_id, term, moment),
  check ((teaching is null) = (caps is null))
);
alter table public.teacher_confidence enable row level security;
revoke all on public.teacher_confidence from public, anon, authenticated;
grant select, insert, update, delete on public.teacher_confidence to service_role;

/** The term a day is in: its calendar quarter, e.g. 2026-T4. */
create function public.term_of(p_day date) returns text
language sql immutable
set search_path = ''
as $$ select to_char(p_day, 'YYYY') || '-T' || extract(quarter from p_day)::text $$;

/**
 * Which check a teacher or coach is due on a day: 'start' in the term's first six weeks, 'end'
 * from its ninth week, once each; null otherwise, and for anyone who teaches no school or club class.
 */
create function public.confidence_due_on(p_user uuid, p_day date) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_start date := date_trunc('quarter', p_day)::date;
  v_moment text;
begin
  if p_user is null or not exists (
    select 1 from public.class_staff cs
      join public.classes c on c.id = cs.class_id
      join public.organisations o on o.id = c.organisation_id
     where cs.user_id = p_user and o.kind::text in ('school', 'club')) then
    return null;
  end if;
  v_moment := case when p_day < v_start + 42 then 'start'
                   when p_day >= v_start + 56 then 'end' end;
  if v_moment is null or exists (
    select 1 from public.teacher_confidence t
     where t.user_id = p_user and t.term = public.term_of(p_day) and t.moment = v_moment) then
    return null;
  end if;
  return v_moment;
end
$$;

create function public.confidence_due() returns text
language sql stable security definer
set search_path = ''
as $$ select public.confidence_due_on(public.current_adult(), current_date) $$;

/** Answer the check that is due (both null for "not now"). */
create function public.answer_confidence(p_moment text, p_teaching int, p_caps int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if p_moment is distinct from public.confidence_due_on(v_user, current_date) then
    raise exception 'no confidence check is due' using errcode = '22023';
  end if;
  if (p_teaching is null) <> (p_caps is null)
     or p_teaching not between 1 and 5 or p_caps not between 1 and 5 then
    raise exception 'answers are 1 to 5' using errcode = '22023';
  end if;
  insert into public.teacher_confidence (user_id, term, moment, teaching, caps)
  values (v_user, public.term_of(current_date), p_moment, p_teaching, p_caps);
end
$$;

-- --- Counting ------------------------------------------------------------------------------------

/**
 * Learning gain and teacher confidence into stats_daily (service role; called by build_stats).
 * learning_gain: learners whose record has both scores, by lesson (item) and better, same or
 * worse (kind), on the day the record arrived; the last 3 days, like the other records.
 * teacher_confidence: answers by start or end (item) and question_low, _mid or _high (kind:
 * 1–2, 3, 4–5), rebuilt in full.
 */
create function public.build_check_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily where measure = 'learning_gain' and day >= v_from;
  insert into public.stats_daily
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select r.received_at::date, 'learning_gain', r.lesson_id,
         case when r.check_after > r.check_before then 'better'
              when r.check_after = r.check_before then 'same' else 'worse' end,
         f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type,
         f.organisation_id, count(*)
    from public.sheet_records r
    join public.stats_learner_facts f on f.learner_id = r.learner_id
   where r.revoked_at is null and r.received_at::date >= v_from
     and r.check_before is not null and r.check_after is not null
   group by 1, 3, 4, f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band,
            f.user_type, f.organisation_id;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  delete from public.stats_daily where measure = 'teacher_confidence';
  insert into public.stats_daily as s
    (day, measure, item, kind, province, gender, age_band, user_type, value)
  select t.answered_on, 'teacher_confidence', t.moment,
         q.question || case when q.answer <= 2 then '_low' when q.answer = 3 then '_mid'
                            else '_high' end,
         a.province, a.gender::text, a.age_band,
         case when exists (select 1 from public.adult_kinds k
                            where k.user_id = t.user_id and k.kind = 'teacher') then 'teacher'
              else 'coach' end,
         count(*)
    from public.teacher_confidence t
    join public.adults a on a.user_id = t.user_id,
         lateral (values ('teaching', t.teaching), ('caps', t.caps)) q(question, answer)
   where t.teaching is not null
   group by 1, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

alter function public.build_stats() rename to build_record_stats;

create function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$ select public.build_record_stats() + public.build_check_stats() $$;

-- --- Who may call what ---------------------------------------------------------------------------

revoke all on function public.term_of(date), public.confidence_due_on(uuid, date),
  public.confidence_due(), public.answer_confidence(text, int, int),
  public.build_check_stats(), public.build_stats()
from public, anon, authenticated;
revoke all on function public.build_record_stats() from public, anon, authenticated;
grant execute on function public.confidence_due(), public.answer_confidence(text, int, int)
  to authenticated;
grant execute on function public.build_stats(), public.build_check_stats(),
  public.build_record_stats() to service_role;
