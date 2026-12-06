-- Sign-off and changes after sign-off (assessment ASM-6a; FR-M5, FR-Q2's DH sign-off, FR-R2,
-- FR-Q4's signature). A DH or the principal signs off a task's marks for a class once every
-- learner it is given to is marked, excused or missing: with a recent sign-in, their name typed
-- as on their account, and their Staff ID. After that a mark is changed only with a reason and
-- the approval of a DH or the principal who didn't ask for it; both values are kept. The typed
-- name is checked, not stored.

/** True when the signed-in adult signed in (entered a code) within the last p_seconds. */
create function public.signed_in_within(p_seconds int) returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((
    select max((a->>'timestamp')::double precision)
      from jsonb_array_elements(
        coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->'amr',
          '[]'::jsonb)) a
     where jsonb_typeof(a->'timestamp') = 'number'), 0) >= extract(epoch from now()) - p_seconds
$$;
revoke all on function public.signed_in_within(int) from public, anon, authenticated;

create table public.task_signoffs (
  allocation_id uuid primary key references public.task_allocations (id) on delete restrict,
  signed_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  signed_at timestamptz not null default now()
);
alter table public.task_signoffs enable row level security;

create type public.change_decision as enum ('approved', 'declined');

/** A change to a signed-off mark: the old and new values, why, who asked and who decided. */
create table public.mark_changes (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references public.task_allocations (id) on delete restrict,
  learner_id uuid not null references public.learners (id) on delete cascade,
  base int not null,
  old_status public.mark_status not null,
  old_percent numeric(7, 4),
  status public.mark_status not null,
  scores jsonb,
  percent numeric(7, 4) check (percent between 0 and 100),
  reason public.reopen_reason,
  feedback text check (length(feedback) <= 1000),
  why text not null check (length(btrim(why)) between 10 and 300),
  requested_by uuid references auth.users (id) on delete set null,
  requested_staff text not null,
  requested_at timestamptz not null default now(),
  decision public.change_decision,
  decided_by uuid references auth.users (id) on delete set null,
  decided_staff text,
  decided_at timestamptz,
  check ((decision is null) = (decided_at is null))
);
create unique index mark_changes_one_waiting on public.mark_changes (allocation_id, learner_id)
  where decision is null;
alter table public.mark_changes enable row level security;

/** Once a task is signed off, its marks change only through an approved change. */
create function public.keep_signed_marks() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.task_signoffs s where s.allocation_id = new.allocation_id)
     and coalesce(current_setting('rfa.approved_change', true), '') <> 'on'
     and (tg_op = 'INSERT' or new.status is distinct from old.status
       or new.scores is distinct from old.scores or new.percent is distinct from old.percent
       or new.reason is distinct from old.reason or new.feedback is distinct from old.feedback) then
    raise exception 'signed off: a change needs a reason and a DH''s approval'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger task_marks_keep_signed before insert or update on public.task_marks
  for each row execute function public.keep_signed_marks();

/** The DH or principal signs off a task's marks for a class. */
create function public.sign_off_marks(p_allocation uuid, p_typed_name text) returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
  v_staff text := public.my_staff_code();
  v_name text;
  v_left int;
  v_at timestamptz;
begin
  select * into a from public.task_allocations where id = p_allocation;
  select c.organisation_id into v_org from public.classes c where c.id = a.class_id;
  if a.id is null or not public.is_smt(v_org) then
    raise exception 'only a DH or the principal signs off marks' using errcode = '42501';
  end if;
  if not public.signed_in_within(43200) then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to sign' using errcode = '42501'; end if;
  select display_name into v_name from public.adults where user_id = public.current_adult();
  if lower(btrim(coalesce(p_typed_name, ''))) <> lower(btrim(coalesce(v_name, ''))) then
    raise exception 'type your name as it is on your account' using errcode = '22023';
  end if;
  if exists (select 1 from public.task_signoffs s where s.allocation_id = a.id) then
    raise exception 'already signed off' using errcode = '22023';
  end if;
  select count(*) into v_left
    from public.class_learners cl
    left join public.task_marks m on m.allocation_id = a.id and m.learner_id = cl.learner_id
   where cl.class_id = a.class_id and public.allocation_has(a, cl.learner_id) and m.status is null;
  if v_left > 0 then
    raise exception 'not marked: % learner(s) still to mark', v_left using errcode = '22023';
  end if;
  insert into public.task_signoffs (allocation_id, signed_by, staff_code)
    values (a.id, public.current_adult(), v_staff) returning signed_at into v_at;
  perform public.write_audit('mark.signoff', a.id::text, null,
    jsonb_build_object('staff', v_staff), null);
  return v_at;
end;
$$;
revoke all on function public.sign_off_marks(uuid, text) from public, anon;
grant execute on function public.sign_off_marks(uuid, text) to authenticated;

/** The class's teacher asks for a change to a signed-off mark, with why (FR-M5). */
create function public.request_mark_change(p_allocation uuid, p_learner uuid, p_base int,
  p_status public.mark_status, p_scores jsonb, p_reason public.reopen_reason, p_feedback text,
  p_why text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_old public.task_marks;
  v_percent numeric;
  v_staff text := public.my_staff_code();
  v_id uuid;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher changes its marks' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to mark' using errcode = '42501'; end if;
  if not exists (select 1 from public.task_signoffs s where s.allocation_id = a.id) then
    raise exception 'not signed off: save the mark as usual' using errcode = '22023';
  end if;
  select * into v_old from public.task_marks m
   where m.allocation_id = a.id and m.learner_id = p_learner;
  if v_old.version is null or v_old.version <> coalesce(p_base, 0) then
    raise exception 'changed: someone saved a newer mark for this learner' using errcode = '40001';
  end if;
  if length(btrim(coalesce(p_why, ''))) not between 10 and 300 then
    raise exception 'say why the mark changes (10 to 300 characters)' using errcode = '22023';
  end if;
  if p_status = 'marked' then
    v_percent := round(public.score_percent(public.task_approved(a.task_id), p_scores), 4);
  elsif p_scores is not null then
    raise exception 'marks: only a marked task has scores' using errcode = '22023';
  end if;
  if (p_status = 'excused') <> (p_reason is not null) then
    raise exception 'an excused task, and only an excused task, has a reason type'
      using errcode = '22023';
  end if;
  delete from public.mark_changes c
   where c.allocation_id = a.id and c.learner_id = p_learner and c.decision is null;
  insert into public.mark_changes (allocation_id, learner_id, base, old_status, old_percent,
      status, scores, percent, reason, feedback, why, requested_by, requested_staff)
    values (a.id, p_learner, v_old.version, v_old.status, v_old.percent, p_status,
      case when p_status = 'marked' then p_scores end, v_percent, p_reason,
      nullif(btrim(coalesce(p_feedback, '')), ''), btrim(p_why), public.current_adult(), v_staff)
    returning id into v_id;
  perform public.write_audit('mark.change_asked', a.id::text, null,
    jsonb_build_object('staff', v_staff, 'base', v_old.version), null);
  return v_id;
end;
$$;
revoke all on function public.request_mark_change(uuid, uuid, int, public.mark_status, jsonb,
  public.reopen_reason, text, text) from public, anon;
grant execute on function public.request_mark_change(uuid, uuid, int, public.mark_status, jsonb,
  public.reopen_reason, text, text) to authenticated;

/** A DH or the principal (not the one who asked) approves or declines a change. */
create function public.decide_mark_change(p_change uuid, p_approve boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.mark_changes;
  a public.task_allocations;
  v_org uuid;
  v_old public.task_marks;
  v_staff text := public.my_staff_code();
begin
  select * into c from public.mark_changes where id = p_change for update;
  select * into a from public.task_allocations where id = c.allocation_id;
  select k.organisation_id into v_org from public.classes k where k.id = a.class_id;
  if c.id is null or not public.is_smt(v_org) then
    raise exception 'only a DH or the principal approves a change' using errcode = '42501';
  end if;
  if c.decision is not null then raise exception 'already decided' using errcode = '22023'; end if;
  if c.requested_by = public.current_adult() then
    raise exception 'someone else approves a change you asked for' using errcode = '42501';
  end if;
  if not public.signed_in_within(43200) then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to sign' using errcode = '42501'; end if;
  if p_approve then
    select * into v_old from public.task_marks m
     where m.allocation_id = c.allocation_id and m.learner_id = c.learner_id for update;
    if v_old.version <> c.base then
      raise exception 'changed: the mark changed since this was asked' using errcode = '40001';
    end if;
    insert into public.task_mark_history (allocation_id, learner_id, version, status, scores,
        percent, reason, feedback, submission_id, staff_code, marked_at)
      values (v_old.allocation_id, v_old.learner_id, v_old.version, v_old.status, v_old.scores,
        v_old.percent, v_old.reason, v_old.feedback, v_old.submission_id, v_old.staff_code,
        v_old.marked_at);
    perform set_config('rfa.approved_change', 'on', true);
    update public.task_marks m
       set status = c.status, scores = c.scores, percent = c.percent, reason = c.reason,
           feedback = coalesce(c.feedback, m.feedback), version = m.version + 1,
           marked_by = c.requested_by, staff_code = c.requested_staff, marked_at = now()
     where m.allocation_id = c.allocation_id and m.learner_id = c.learner_id;
    perform set_config('rfa.approved_change', '', true);
  end if;
  update public.mark_changes
     set decision = case when p_approve then 'approved' else 'declined' end::public.change_decision,
         decided_by = public.current_adult(), decided_staff = v_staff, decided_at = now()
   where id = c.id;
  perform public.write_audit('mark.change_decided', c.allocation_id::text, null,
    jsonb_build_object('staff', v_staff, 'approved', p_approve), null);
end;
$$;
revoke all on function public.decide_mark_change(uuid, boolean) from public, anon;
grant execute on function public.decide_mark_change(uuid, boolean) to authenticated;

/** For the class's teacher: whether a task is signed off, and the changes waiting. */
create function public.task_signoff_state(p_allocation uuid)
returns table (signed_at timestamptz, waiting uuid[])
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query select (select s.signed_at from public.task_signoffs s where s.allocation_id = a.id),
    coalesce((select array_agg(c.learner_id) from public.mark_changes c
       where c.allocation_id = a.id and c.decision is null), '{}');
end;
$$;
revoke all on function public.task_signoff_state(uuid) from public, anon;
grant execute on function public.task_signoff_state(uuid) to authenticated;

/** For the school's DH or principal: every task given to a class, how far its marking is. */
create function public.school_signoffs(p_org uuid)
returns table (allocation_id uuid, class_name text, title text, given int, marked int,
  signed_at timestamptz, signed_staff text)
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
        s.signed_at, s.staff_code
      from public.task_allocations a
      join public.classes k on k.id = a.class_id
      left join public.task_signoffs s on s.allocation_id = a.id
     where k.organisation_id = p_org
     order by s.signed_at nulls first, k.name, 3;
end;
$$;
revoke all on function public.school_signoffs(uuid) from public, anon;
grant execute on function public.school_signoffs(uuid) to authenticated;

/** For the school's DH or principal: changes to signed-off marks waiting for a decision. */
create function public.school_mark_changes(p_org uuid)
returns table (id uuid, class_name text, title text, nickname text, old_status public.mark_status,
  old_percent double precision, status public.mark_status, percent double precision,
  why text, requested_staff text, requested_at timestamptz, mine boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal sees this' using errcode = '42501';
  end if;
  return query
    select c.id, k.name, public.task_approved(a.task_id)->>'title', l.nickname, c.old_status,
        c.old_percent::double precision, c.status, c.percent::double precision, c.why,
        c.requested_staff, c.requested_at, c.requested_by = public.current_adult()
      from public.mark_changes c
      join public.task_allocations a on a.id = c.allocation_id
      join public.classes k on k.id = a.class_id
      join public.learners l on l.id = c.learner_id
     where k.organisation_id = p_org and c.decision is null
     order by c.requested_at;
end;
$$;
revoke all on function public.school_mark_changes(uuid) from public, anon;
grant execute on function public.school_mark_changes(uuid) to authenticated;
