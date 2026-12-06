-- Moderation by people at school (assessment ASM-6c1; FR-Q2 without AI, FR-Q4; §4.5 H-1, H-2).
-- A DH or the principal who doesn't teach the class moderates a task's marks: they choose a
-- sample of marked learners, see each one's evidence and the teacher's mark, and record their own
-- mark in the moderation layer (never in the teacher's marks: only the teacher changes those).
-- They sign a report with developmental feedback (recent sign-in, name typed as on the account,
-- Staff ID) and an outcome: accept (the marks stand), adjust (the teacher changes the marks the
-- report names) or re-mark (the teacher marks the task again). Sign-off waits while a moderation
-- is open, or until the teacher confirms the changes asked for.

create table public.moderations (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references public.task_allocations (id) on delete restrict,
  layer text not null default 'school' check (layer in ('school', 'cluster', 'district', 'province')),
  sample uuid[] not null check (cardinality(sample) between 1 and 200),
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  outcome text check (outcome in ('accept', 'adjust', 'remark')),
  report text check (length(btrim(report)) between 10 and 3000),
  signed_by uuid references auth.users (id) on delete set null,
  staff_code text,
  signed_at timestamptz,
  teacher_done_at timestamptz,
  teacher_done_staff text,
  check ((signed_at is null) = (outcome is null)),
  check ((signed_at is null) = (report is null))
);
create unique index moderations_one_open on public.moderations (allocation_id, layer)
  where signed_at is null;
alter table public.moderations enable row level security;
revoke all on public.moderations from public, anon, authenticated;

/** The moderator's own mark for a learner in the sample: a layer, never the teacher's mark. */
create table public.moderation_marks (
  moderation_id uuid not null references public.moderations (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  percent numeric(7, 4) not null check (percent between 0 and 100),
  note text check (length(note) <= 500),
  saved_at timestamptz not null default now(),
  primary key (moderation_id, learner_id)
);
alter table public.moderation_marks enable row level security;
revoke all on public.moderation_marks from public, anon, authenticated;

/** The school of an allocation's class. */
create function public.allocation_org(p_allocation uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select c.organisation_id from public.task_allocations a
    join public.classes c on c.id = a.class_id where a.id = p_allocation
$$;
revoke all on function public.allocation_org(uuid) from public, anon, authenticated;

/** May the signed-in adult moderate this allocation: the school's SMT, not the class's staff. */
create function public.may_moderate(p_allocation uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_smt(public.allocation_org(p_allocation))
    and not exists (select 1 from public.task_allocations a
      join public.class_staff s on s.class_id = a.class_id
     where a.id = p_allocation and s.user_id = public.current_adult())
$$;
revoke all on function public.may_moderate(uuid) from public, anon, authenticated;

-- The moderator sees the sampled learners' evidence (H-2): a submission handed in for a task
-- they are moderating, for a learner in the sample. Otherwise as before (migration 0072).
create or replace function public.sees_submission(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
    where s.id = p_submission
      and (l.id = public.current_learner() or public.is_guardian(l.id)
        or public.staff_sees_learner(l.id)))
  or exists (select 1 from public.task_marks tm
      join public.moderations m on m.allocation_id = tm.allocation_id
     where tm.submission_id = p_submission and tm.learner_id = any (m.sample)
       and public.is_smt(public.allocation_org(m.allocation_id)))
$$;

/** For the school's SMT: the marked learners a moderator chooses the sample from. */
create function public.moderation_candidates(p_allocation uuid)
returns table (learner_id uuid, nickname text, learner_code text, status public.mark_status,
  percent double precision)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.may_moderate(p_allocation) then
    raise exception 'a DH or the principal who doesn''t teach the class moderates it'
      using errcode = '42501';
  end if;
  return query
    select l.id, l.nickname, l.learner_code, m.status, m.percent::double precision
      from public.task_marks m
      join public.learners l on l.id = m.learner_id
     where m.allocation_id = p_allocation and m.status is not null
     order by l.learner_code;
end;
$$;
revoke all on function public.moderation_candidates(uuid) from public, anon;
grant execute on function public.moderation_candidates(uuid) to authenticated;

/** The moderator starts a school moderation with the sample they chose (FR-Q2). */
create function public.start_moderation(p_allocation uuid, p_sample uuid[]) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_sample uuid[] := (select array_agg(distinct x) from unnest(p_sample) x);
begin
  if not public.may_moderate(p_allocation) then
    raise exception 'a DH or the principal who doesn''t teach the class moderates it'
      using errcode = '42501';
  end if;
  if exists (select 1 from public.task_signoffs s where s.allocation_id = p_allocation) then
    raise exception 'already signed off' using errcode = '22023';
  end if;
  if coalesce(cardinality(v_sample), 0) = 0 or exists (select 1 from unnest(v_sample) x
      where not exists (select 1 from public.task_marks m
        where m.allocation_id = p_allocation and m.learner_id = x and m.status is not null)) then
    raise exception 'choose marked learners for the sample' using errcode = '22023';
  end if;
  insert into public.moderations (allocation_id, sample, started_by)
    values (p_allocation, v_sample, public.current_adult())
    returning id into v_id;
  perform public.write_audit('moderation.start', v_id::text, null,
    jsonb_build_object('allocation', p_allocation, 'sample', cardinality(v_sample)), null);
  return v_id;
exception when unique_violation then
  raise exception 'a moderation of this task is already open' using errcode = '22023';
end;
$$;
revoke all on function public.start_moderation(uuid, uuid[]) from public, anon;
grant execute on function public.start_moderation(uuid, uuid[]) to authenticated;

/** The moderator records their own mark for a learner in the sample. */
create function public.save_moderation_mark(p_moderation uuid, p_learner uuid,
  p_percent double precision, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.moderations;
begin
  select * into m from public.moderations where id = p_moderation;
  if m.id is null or not public.may_moderate(m.allocation_id) then
    raise exception 'a DH or the principal who doesn''t teach the class moderates it'
      using errcode = '42501';
  end if;
  if m.signed_at is not null then raise exception 'already signed' using errcode = '22023'; end if;
  if not (p_learner = any (m.sample)) then
    raise exception 'not in the sample' using errcode = '22023';
  end if;
  insert into public.moderation_marks (moderation_id, learner_id, percent, note)
    values (p_moderation, p_learner, p_percent, nullif(btrim(coalesce(p_note, '')), ''))
    on conflict (moderation_id, learner_id) do update
      set percent = excluded.percent, note = excluded.note, saved_at = now();
end;
$$;
revoke all on function public.save_moderation_mark(uuid, uuid, double precision, text)
  from public, anon;
grant execute on function public.save_moderation_mark(uuid, uuid, double precision, text)
  to authenticated;

/** The moderator signs the report: outcome and developmental feedback (FR-Q4). */
create function public.sign_moderation(p_moderation uuid, p_outcome text, p_report text,
  p_typed_name text) returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.moderations;
  v_staff text := public.my_staff_code();
  v_name text;
  v_at timestamptz;
begin
  select * into m from public.moderations where id = p_moderation for update;
  if m.id is null or not public.may_moderate(m.allocation_id) then
    raise exception 'a DH or the principal who doesn''t teach the class moderates it'
      using errcode = '42501';
  end if;
  if m.signed_at is not null then raise exception 'already signed' using errcode = '22023'; end if;
  if not public.signed_in_within(43200) then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to sign' using errcode = '42501'; end if;
  select display_name into v_name from public.adults where user_id = public.current_adult();
  if lower(btrim(coalesce(p_typed_name, ''))) <> lower(btrim(coalesce(v_name, ''))) then
    raise exception 'type your name as it is on your account' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('accept', 'adjust', 'remark') then
    raise exception 'accept, adjust or re-mark' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_report, ''))) not between 10 and 3000 then
    raise exception 'write the report (10 to 3000 characters)' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(m.sample) x where not exists (select 1
      from public.moderation_marks mm where mm.moderation_id = m.id and mm.learner_id = x)) then
    raise exception 'moderate every learner in the sample first' using errcode = '22023';
  end if;
  update public.moderations
     set outcome = p_outcome, report = btrim(p_report), signed_by = public.current_adult(),
         staff_code = v_staff, signed_at = now()
   where id = m.id
   returning signed_at into v_at;
  perform public.write_audit('moderation.sign', m.id::text, null,
    jsonb_build_object('outcome', p_outcome, 'staff', v_staff), null);
  return v_at;
end;
$$;
revoke all on function public.sign_moderation(uuid, text, text, text) from public, anon;
grant execute on function public.sign_moderation(uuid, text, text, text) to authenticated;

/** The class's teacher confirms they made the changes the report asked for. */
create function public.moderation_done(p_moderation uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.moderations;
  v_staff text := public.my_staff_code();
begin
  select * into m from public.moderations where id = p_moderation for update;
  if m.id is null or not exists (select 1 from public.task_allocations a
      where a.id = m.allocation_id and public.is_class_staff(a.class_id)) then
    raise exception 'only the class''s teacher confirms the changes' using errcode = '42501';
  end if;
  if m.outcome is null or m.outcome = 'accept' or m.teacher_done_at is not null then
    raise exception 'nothing to confirm' using errcode = '22023';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed' using errcode = '42501'; end if;
  update public.moderations set teacher_done_at = now(), teacher_done_staff = v_staff
   where id = m.id;
  perform public.write_audit('moderation.done', m.id::text, null,
    jsonb_build_object('staff', v_staff), null);
end;
$$;
revoke all on function public.moderation_done(uuid) from public, anon;
grant execute on function public.moderation_done(uuid) to authenticated;

/**
 * A task's school moderations, for the class's staff and the school's SMT: the report and, per
 * learner in the sample, the teacher's mark, the moderator's mark and note, and the hand-in.
 */
create function public.task_moderations(p_allocation uuid)
returns table (id uuid, started_at timestamptz, outcome text, report text, staff_code text,
  signed_at timestamptz, teacher_done_at timestamptz, mine boolean, sample jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.is_smt(public.allocation_org(p_allocation)) or exists (select 1
      from public.task_allocations a where a.id = p_allocation and public.is_class_staff(a.class_id))) then
    raise exception 'only the class''s teacher or the school''s SMT sees this' using errcode = '42501';
  end if;
  return query
    select m.id, m.started_at, m.outcome, m.report, m.staff_code, m.signed_at, m.teacher_done_at,
        m.started_by = public.current_adult(),
        coalesce((select jsonb_agg(jsonb_build_object(
            'learner_id', l.id, 'nickname', l.nickname, 'learner_code', l.learner_code,
            'status', tm.status, 'percent', tm.percent, 'feedback', tm.feedback,
            'hand_in_id', tm.submission_id,
            'moderated', mm.percent, 'note', mm.note) order by l.learner_code)
          from unnest(m.sample) x
          join public.learners l on l.id = x
          left join public.task_marks tm on tm.allocation_id = m.allocation_id and tm.learner_id = x
          left join public.moderation_marks mm on mm.moderation_id = m.id and mm.learner_id = x),
          '[]'::jsonb)
      from public.moderations m
     where m.allocation_id = p_allocation and m.layer = 'school'
     order by m.started_at desc;
end;
$$;
revoke all on function public.task_moderations(uuid) from public, anon;
grant execute on function public.task_moderations(uuid) to authenticated;

-- Sign-off waits for moderation (FR-Q2): refused while a moderation is open, or while the latest
-- signed one asked for changes the teacher hasn't confirmed.
create function public.moderation_blocks_signoff() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_last public.moderations;
begin
  if exists (select 1 from public.moderations m
      where m.allocation_id = new.allocation_id and m.signed_at is null) then
    raise exception 'a moderation of this task is open: sign it first' using errcode = '22023';
  end if;
  select * into v_last from public.moderations m
   where m.allocation_id = new.allocation_id and m.layer = 'school'
   order by m.signed_at desc limit 1;
  if v_last.id is not null and v_last.outcome <> 'accept' and v_last.teacher_done_at is null then
    raise exception 'the teacher hasn''t yet made the changes the moderation asked for'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger task_signoffs_after_moderation before insert on public.task_signoffs
  for each row execute function public.moderation_blocks_signoff();

-- What school_signoffs shows gains the moderation state (migration 0090).
drop function public.school_signoffs(uuid);
create function public.school_signoffs(p_org uuid)
returns table (allocation_id uuid, class_name text, title text, given int, marked int,
  signed_at timestamptz, signed_staff text, moderation text, may_moderate boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal sees this' using errcode = '42501';
  end if;
  return query
    select a.id, k.name, public.task_approved(a.task_id)->>'title',
        (select count(*)::int from public.class_learners cl
          where cl.class_id = a.class_id and public.allocation_has(a, cl.learner_id)),
        (select count(*)::int from public.task_marks m
           join public.class_learners cl on cl.learner_id = m.learner_id and cl.class_id = a.class_id
          where m.allocation_id = a.id and public.allocation_has(a, m.learner_id)),
        s.signed_at, s.staff_code,
        (select case when m.signed_at is null then 'open'
                     when m.outcome = 'accept' or m.teacher_done_at is not null then 'done'
                     else 'waiting' end
           from public.moderations m where m.allocation_id = a.id and m.layer = 'school'
          order by m.started_at desc limit 1),
        public.may_moderate(a.id)
      from public.task_allocations a
      join public.classes k on k.id = a.class_id
      left join public.task_signoffs s on s.allocation_id = a.id
     where k.organisation_id = p_org
     order by s.signed_at nulls first, k.name, 3;
end;
$$;
revoke all on function public.school_signoffs(uuid) from public, anon;
grant execute on function public.school_signoffs(uuid) to authenticated;
