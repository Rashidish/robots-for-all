-- The irregularity log (assessment ASM-6e1; FR-I1, §5.9): a structured log for the school's SMT
-- (the principal and Departmental Heads, who sit as the irregularity committee until a province
-- names another). A class's teacher, or the SMT, records a possible irregularity on one learner's
-- formal task: what happened, as facts. While it is open the learner's mark is **held**: not shown
-- to the learner, and the task can't be signed off. Someone in the SMT other than whoever recorded
-- it decides: cleared (the mark stands and is released as usual) or confirmed (the decision says
-- what follows; any change to the mark goes through the usual marking or change-after-sign-off
-- routes, H-1). Only people record or decide; AI may later flag, never record (§6). The SMT alone
-- reads the log; the account and decision never reach the audit log.

create type public.irregularity_kind as enum (
  'copying', 'shared_evidence', 'impersonation', 'unauthorised_help', 'other');
create type public.irregularity_state as enum ('open', 'cleared', 'confirmed');

create table public.irregularities (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references public.task_allocations (id) on delete restrict,
  learner_id uuid not null references public.learners (id) on delete cascade,
  kind public.irregularity_kind not null,
  account text not null check (length(btrim(account)) between 10 and 1000),
  reported_by uuid references auth.users (id) on delete set null,
  reported_staff text not null,
  reported_at timestamptz not null default now(),
  state public.irregularity_state not null default 'open',
  decision text check (decision is null or length(btrim(decision)) between 10 and 1000),
  decided_by uuid references auth.users (id) on delete set null,
  decided_staff text,
  decided_at timestamptz,
  check ((state = 'open') = (decided_at is null)),
  check ((state = 'open') = (decision is null))
);
-- One open irregularity per learner and task.
create unique index irregularities_one_open on public.irregularities (allocation_id, learner_id)
  where state = 'open';
alter table public.irregularities enable row level security;
revoke all on public.irregularities from anon, authenticated;

/** Is this learner's mark for this task held by an open irregularity? */
create function public.mark_held(p_allocation uuid, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.irregularities i
    where i.allocation_id = p_allocation and i.learner_id = p_learner and i.state = 'open')
$$;
revoke all on function public.mark_held(uuid, uuid) from public, anon, authenticated;

create function public.record_irregularity(p_allocation uuid, p_learner uuid,
  p_kind public.irregularity_kind, p_account text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
  v_code text;
  v_id uuid;
begin
  select * into a from public.task_allocations where id = p_allocation;
  v_org := public.allocation_org(p_allocation);
  if a.id is null or not (public.is_class_staff(a.class_id) or public.is_smt(v_org)) then
    raise exception 'only the class''s teacher or the school''s SMT records this'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.class_learners cl
      where cl.class_id = a.class_id and cl.learner_id = p_learner
        and (a.learners is null or p_learner = any (a.learners)
          or a.groups is not null)) then
    raise exception 'that learner doesn''t have this task' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_account, ''))) not between 10 and 1000 then
    raise exception 'say what happened, as facts (10 to 1000 characters)' using errcode = '22023';
  end if;
  if public.mark_held(p_allocation, p_learner) then
    raise exception 'an irregularity for this learner and task is already open'
      using errcode = '22023';
  end if;
  select ad.staff_code into v_code from public.adults ad where ad.user_id = public.current_adult();
  insert into public.irregularities (allocation_id, learner_id, kind, account, reported_by,
      reported_staff)
    values (p_allocation, p_learner, p_kind, btrim(p_account), public.current_adult(), v_code)
    returning id into v_id;
  perform public.write_audit('assessment.irregularity_record', v_id::text, null,
    jsonb_build_object('allocation', p_allocation, 'kind', p_kind), null);
  return v_id;
end
$$;
revoke all on function public.record_irregularity(uuid, uuid, public.irregularity_kind, text)
  from public, anon;
grant execute on function public.record_irregularity(uuid, uuid, public.irregularity_kind, text)
  to authenticated;

/** The SMT decides, not whoever recorded it, with a recent sign-in. */
create function public.decide_irregularity(p_id uuid, p_state public.irregularity_state,
  p_decision text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.irregularities;
  v_code text;
begin
  select * into i from public.irregularities where id = p_id;
  if i.id is null or not public.is_smt(public.allocation_org(i.allocation_id)) then
    raise exception 'only the school''s SMT decides' using errcode = '42501';
  end if;
  if i.state <> 'open' then
    raise exception 'this irregularity has been decided' using errcode = '22023';
  end if;
  if i.reported_by = public.current_adult() then
    raise exception 'someone other than whoever recorded it decides' using errcode = '42501';
  end if;
  if p_state not in ('cleared', 'confirmed') then
    raise exception 'clear or confirm it' using errcode = '22023';
  end if;
  if not public.signed_in_within(43200) then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_decision, ''))) not between 10 and 1000 then
    raise exception 'write the decision and what follows (10 to 1000 characters)'
      using errcode = '22023';
  end if;
  select ad.staff_code into v_code from public.adults ad where ad.user_id = public.current_adult();
  update public.irregularities
     set state = p_state, decision = btrim(p_decision), decided_by = public.current_adult(),
         decided_staff = v_code, decided_at = now()
   where id = p_id;
  perform public.write_audit('assessment.irregularity_decide', p_id::text, null,
    jsonb_build_object('state', p_state), null);
end
$$;
revoke all on function public.decide_irregularity(uuid, public.irregularity_state, text)
  from public, anon;
grant execute on function public.decide_irregularity(uuid, public.irregularity_state, text)
  to authenticated;

/** The school's log, newest first: the SMT only. */
create function public.school_irregularities(p_org uuid)
returns table (id uuid, class_name text, title text, learner_code text, nickname text,
  kind public.irregularity_kind, account text, reported_staff text, reported_at timestamptz,
  state public.irregularity_state, decision text, decided_staff text, decided_at timestamptz,
  i_reported boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only the school''s SMT sees the irregularity log' using errcode = '42501';
  end if;
  return query
    select i.id, c.name, public.task_approved(a.task_id)->>'title', l.learner_code, l.nickname,
        i.kind, i.account, i.reported_staff, i.reported_at, i.state, i.decision,
        i.decided_staff, i.decided_at, i.reported_by = public.current_adult()
      from public.irregularities i
      join public.task_allocations a on a.id = i.allocation_id
      join public.classes c on c.id = a.class_id
      join public.learners l on l.id = i.learner_id
     where c.organisation_id = p_org
     order by (i.state = 'open') desc, i.reported_at desc;
end
$$;
revoke all on function public.school_irregularities(uuid) from public, anon;
grant execute on function public.school_irregularities(uuid) to authenticated;

/** For the class's teacher: which learners' marks are held on a task (never the account). */
create function public.held_marks(p_allocation uuid)
returns table (learner_id uuid)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.task_allocations a
      where a.id = p_allocation and public.is_class_staff(a.class_id)) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    select i.learner_id from public.irregularities i
     where i.allocation_id = p_allocation and i.state = 'open';
end
$$;
revoke all on function public.held_marks(uuid) from public, anon;
grant execute on function public.held_marks(uuid) to authenticated;

-- A held mark can't be signed off.
create function public.irregularity_blocks_signoff() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.irregularities i
      where i.allocation_id = new.allocation_id and i.state = 'open') then
    raise exception 'an irregularity on this task is open: the SMT decides it first'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger task_signoffs_after_irregularities before insert on public.task_signoffs
  for each row execute function public.irregularity_blocks_signoff();

-- A held mark isn't shown to the learner (migration 0087's my_marks, plus the hold).
create or replace function public.my_marks()
returns table (allocation_id uuid, title text, status public.mark_status,
  percent double precision,
  feedback text, released_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select m.allocation_id, public.task_approved(a.task_id)->>'title', m.status,
      m.percent::double precision,
      m.feedback, m.released_at
    from public.task_marks m
    join public.task_allocations a on a.id = m.allocation_id
   where m.learner_id = public.current_learner() and m.released_at is not null
     and not public.mark_held(m.allocation_id, m.learner_id)
   order by m.released_at desc
$$;
