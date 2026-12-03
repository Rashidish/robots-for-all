-- Teacher courses TPD-1 (docs/specs/teacher-pd.md PD-1, PD-4 to PD-6, PD-12): an adult's progress in
-- a course, sent from the phone (each step made there with its own id, so sending twice is
-- harmless). Every module pass is a row of its own and is never replaced (the training record,
-- PD-12). Final check scores, and feedback (four 1–5 ratings and an optional comment). Teachers
-- read only their own rows; reports (TPD-5) count them without names.

create table public.course_module_passes (
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  module_id text not null check (module_id ~ '^[a-z]+(-[a-z]+)*$'),
  passed_on date not null,
  received_at timestamptz not null default now()
);
create index course_module_passes_user on public.course_module_passes (user_id, course_id);

create table public.course_final_checks (
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  score smallint not null,
  total smallint not null check (total between 3 and 30),
  -- 70% to pass (PD-4), in whole questions.
  passed boolean generated always as (score * 100 >= total * 70) stored,
  taken_on date not null,
  received_at timestamptz not null default now(),
  constraint course_final_checks_score check (score between 0 and total)
);
create index course_final_checks_user on public.course_final_checks (user_id, course_id);

create table public.course_feedback (
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  -- null: the end-of-course form.
  module_id text check (module_id ~ '^[a-z]+(-[a-z]+)*$'),
  content smallint not null check (content between 1 and 5),
  method smallint not null check (method between 1 and 5),
  pace smallint not null check (pace between 1 and 5),
  usefulness smallint not null check (usefulness between 1 and 5),
  comment text check (char_length(comment) between 1 and 500),
  given_on date not null,
  received_at timestamptz not null default now()
);
create index course_feedback_course on public.course_feedback (course_id, module_id);

alter table public.course_module_passes enable row level security;
alter table public.course_final_checks enable row level security;
alter table public.course_feedback enable row level security;
revoke all on public.course_module_passes, public.course_final_checks, public.course_feedback
  from anon, authenticated;
create policy own on public.course_module_passes for select to authenticated
  using (user_id = auth.uid());
create policy own on public.course_final_checks for select to authenticated
  using (user_id = auth.uid());
create policy own on public.course_feedback for select to authenticated
  using (user_id = auth.uid());
grant select on public.course_module_passes, public.course_final_checks, public.course_feedback
  to authenticated;

/** A day from the last year, not the future. */
create function public.course_day_ok(p_on date) returns boolean
language sql stable
set search_path = ''
as $$ select p_on <= current_date + 1 and p_on >= current_date - 366 $$;

create function public.record_module_pass(p_id text, p_course text, p_module text, p_on date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.course_day_ok(p_on) then
    raise exception 'a pass is from the last year, not the future' using errcode = '22023';
  end if;
  insert into public.course_module_passes (id, user_id, course_id, module_id, passed_on)
  values (p_id, v_user, p_course, p_module, p_on)
  on conflict (id) do nothing;
end
$$;

create function public.record_final_check(
  p_id text, p_course text, p_score int, p_total int, p_on date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.course_day_ok(p_on) then
    raise exception 'a check is from the last year, not the future' using errcode = '22023';
  end if;
  insert into public.course_final_checks (id, user_id, course_id, score, total, taken_on)
  values (p_id, v_user, p_course, p_score, p_total, p_on)
  on conflict (id) do nothing;
end
$$;

create function public.give_course_feedback(
  p_id text, p_course text, p_module text,
  p_content int, p_method int, p_pace int, p_usefulness int,
  p_comment text, p_on date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.course_day_ok(p_on) then
    raise exception 'feedback is from the last year, not the future' using errcode = '22023';
  end if;
  insert into public.course_feedback
    (id, user_id, course_id, module_id, content, method, pace, usefulness, comment, given_on)
  values (p_id, v_user, p_course, p_module, p_content, p_method, p_pace, p_usefulness,
          nullif(btrim(p_comment), ''), p_on)
  on conflict (id) do nothing;
end
$$;

revoke all on function public.course_day_ok(date),
  public.record_module_pass(text, text, text, date),
  public.record_final_check(text, text, int, int, date),
  public.give_course_feedback(text, text, text, int, int, int, int, text, date)
  from public, anon;
grant execute on function public.record_module_pass(text, text, text, date),
  public.record_final_check(text, text, int, int, date),
  public.give_course_feedback(text, text, text, int, int, int, int, text, date)
  to authenticated;
