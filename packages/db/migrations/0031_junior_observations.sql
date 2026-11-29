-- Junior step 7b (docs/specs/junior.md FR-15): Grade R learners, an R–2 class band, and teachers'
-- observations recorded against CAPS codes. Observations are the teacher's own judgement: "seen"
-- or "not yet", and optionally a 1–7 level the teacher chooses. Nothing is worked out from stars,
-- and there is no free text, so nothing personal can be written about a child here.

-- Grade R (stored as 0) for learners and enrolments; classes can be Grade R–2.
alter table public.learners drop constraint if exists learners_grade_check;
alter table public.learners add constraint learners_grade_check check (grade between 0 and 12);
alter table public.pending_enrolments drop constraint if exists pending_enrolments_grade_check;
alter table public.pending_enrolments
  add constraint pending_enrolments_grade_check check (grade between 0 and 12);
alter table public.classes drop constraint if exists classes_grade_band_check;
alter table public.classes
  add constraint classes_grade_band_check
  check (grade_band in ('R-2', '3-4', '5-6', '7-9', '10-12', 'mixed'));

create table public.junior_observations (
  -- Made on the teacher's phone (like sheet records, ADR-0014), so saving offline twice is harmless.
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  class_id uuid not null references public.classes (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  code text not null check (code ~ '^(C\.[1-7]|R\.[1-7]|D\.([1-9]|10))$'),
  seen boolean not null,
  level smallint check (level between 1 and 7),
  observed_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now()
);
create index junior_observations_learner on public.junior_observations (learner_id, code);
create index junior_observations_class on public.junior_observations (class_id, code);

alter table public.junior_observations enable row level security;
revoke all on public.junior_observations from anon, authenticated;
-- The class's teachers (with the record and class consents) and the child's guardians read them.
create policy who_may on public.junior_observations for select to authenticated
  using ((public.is_class_staff(class_id) and public.staff_sees_learner(learner_id))
    or public.is_guardian(learner_id));
grant select on public.junior_observations to authenticated;

/** A teacher records what they saw, for a learner in their own class, from the last year. */
create function public.record_observation(
  p_id text,
  p_class uuid,
  p_learner uuid,
  p_code text,
  p_seen boolean,
  p_level int,
  p_on date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher or coach can record observations' using errcode = '42501';
  end if;
  if not exists (select 1 from public.class_learners
                  where class_id = p_class and learner_id = p_learner) then
    raise exception 'that learner is not in this class' using errcode = '42501';
  end if;
  if not public.staff_sees_learner(p_learner) then
    raise exception 'the learner''s consents don''t allow records' using errcode = '42501';
  end if;
  if p_on > current_date or p_on < current_date - 366 then
    raise exception 'an observation is from the last year, not the future' using errcode = '22023';
  end if;
  if p_level is not null and (p_level < 1 or p_level > 7 or not p_seen) then
    raise exception 'a level is 1 to 7, and only for something seen' using errcode = '22023';
  end if;
  insert into public.junior_observations
    (id, class_id, learner_id, code, seen, level, observed_on, recorded_by)
  values (p_id, p_class, p_learner, p_code, p_seen, p_level, p_on, v_user)
  on conflict (id) do nothing;
end
$$;
revoke all on function public.record_observation(text, uuid, uuid, text, boolean, int, date)
  from public, anon;
grant execute on function public.record_observation(text, uuid, uuid, text, boolean, int, date)
  to authenticated;
