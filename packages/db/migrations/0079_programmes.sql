-- The programme of assessment (assessment spec §5.2, FR-P1–P5; ASM-4a). For each grade and school
-- year, a teacher fills in the slots the policy pack lays out (each slot's task type and share of
-- the year mark come from the pack and are copied in, so the plan reads the same if the pack
-- changes later) with a title and the week of the term. The teacher submits it to the SMT (the
-- principal or a Departmental Head), who approves it or returns it with a note. The SMT publishes
-- the approved programmes together as the school assessment plan, which learners and their
-- parents then see (FR-P4); parents get a message in their inbox. A change after approval keeps
-- the approved version in the plan until the SMT acknowledges the change (FR-P5). All of this is
-- for schools in formal mode only (migration 0078), and every step is in the audit log.

alter type public.parent_message_kind add value if not exists 'plan';

create type public.programme_status as enum ('draft', 'submitted', 'approved');

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  year int not null check (year between 2026 and 2100),
  grade int not null check (grade between 0 and 9),
  -- The pack the slots come from: content/assessment-packs/<phase>/<year>.json, version, scheme.
  phase text not null check (phase in ('foundation', 'intermediate', 'senior')),
  pack_version text not null check (pack_version ~ '^\d+\.\d+$'),
  scheme_id text not null check (scheme_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- [{ id, term, type, share, title, week }]: checked by programme_slots_ok().
  slots jsonb not null,
  status public.programme_status not null default 'draft',
  -- What the SMT approved (shown in the published plan while a later change waits).
  approved_slots jsonb,
  change_pending boolean not null default false,
  return_note text check (return_note is null or length(return_note) <= 300),
  saved_by uuid references auth.users (id) on delete set null,
  saved_at timestamptz not null default now(),
  submitted_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  published_at timestamptz,
  unique (organisation_id, year, grade),
  check ((status = 'approved') = (approved_slots is not null)),
  check (not change_pending or status = 'approved'),
  check (published_at is null or approved_slots is not null)
);

alter table public.programmes enable row level security;
revoke all on public.programmes from public, anon, authenticated;

/** True when the signed-in adult is on the school's SMT here: its principal or a DH. */
create function public.is_smt(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisation_staff s
    where s.organisation_id = p_org and s.user_id = public.current_adult()
      and s.role in ('principal', 'dh'))
$$;

/** The slots are a list of 1–20 filled-in slots with ids, terms, types, shares and weeks. */
create function public.programme_slots_ok(p_slots jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p_slots) = 'array'
    and jsonb_array_length(p_slots) between 1 and 20
    and (select count(distinct s->>'id') from jsonb_array_elements(p_slots) s)
        = jsonb_array_length(p_slots)
    and not exists (
      select 1 from jsonb_array_elements(p_slots) s
       where jsonb_typeof(s) <> 'object'
          or coalesce(s->>'id', '') !~ '^t[1-4]-[a-z]+(-[a-z]+)*$'
          or coalesce(s->>'term', '') !~ '^[1-4]$'
          or coalesce(s->>'type', '') not in ('test', 'examination', 'practical', 'project',
               'mini_practical', 'observation')
          or jsonb_typeof(s->'share') <> 'number'
          or (s->>'share')::numeric not between 0 and 100
          or length(btrim(coalesce(s->>'title', ''))) not between 2 and 80
          or coalesce(s->>'week', '') !~ '^([1-9]|1[0-2])$'
          or (select count(*) from jsonb_object_keys(s)) <> 6)
$$;

/**
 * A teacher (any staff member of a school in formal mode) saves a grade's programme. Saving a
 * submitted one returns it to draft; saving an approved one keeps the approved version in the
 * plan and waits for the SMT to acknowledge the change (FR-P5).
 */
create function public.save_programme(p_org uuid, p_year int, p_grade int, p_phase text,
  p_pack_version text, p_scheme text, p_slots jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.programmes;
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff plan its assessment' using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'the school is not enrolled for formal assessment' using errcode = '22023';
  end if;
  if not public.programme_slots_ok(p_slots) then
    raise exception 'fill in every task: a title and a week' using errcode = '22023';
  end if;
  select * into v from public.programmes
   where organisation_id = p_org and year = p_year and grade = p_grade for update;
  if v.id is null then
    insert into public.programmes (organisation_id, year, grade, phase, pack_version, scheme_id,
        slots, saved_by)
      values (p_org, p_year, p_grade, p_phase, p_pack_version, p_scheme, p_slots,
        public.current_adult())
      returning * into v;
  else
    update public.programmes
       set phase = p_phase, pack_version = p_pack_version, scheme_id = p_scheme, slots = p_slots,
           saved_by = public.current_adult(), saved_at = now(),
           status = case when status = 'submitted' then 'draft' else status end,
           change_pending = status = 'approved' and p_slots is distinct from approved_slots
     where id = v.id
     returning * into v;
  end if;
  perform public.write_audit('assessment.programme_save', v.id::text, null,
    jsonb_build_object('organisation_id', p_org, 'year', p_year, 'grade', p_grade,
      'status', v.status, 'change_pending', v.change_pending), null);
  return v.id;
end
$$;
revoke all on function public.save_programme(uuid, int, int, text, text, text, jsonb)
  from public, anon;
grant execute on function public.save_programme(uuid, int, int, text, text, text, jsonb)
  to authenticated;

/** The teacher submits a draft programme to the SMT (FR-P3). */
create function public.submit_programme(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.programmes;
begin
  select * into v from public.programmes where id = p_id for update;
  if v.id is null or not public.is_org_staff(v.organisation_id) then
    raise exception 'only the school''s staff submit its programmes' using errcode = '42501';
  end if;
  if v.status <> 'draft' or not public.formal_active(v.organisation_id) then
    raise exception 'only a draft programme can be submitted' using errcode = '22023';
  end if;
  update public.programmes set status = 'submitted', submitted_at = now(), return_note = null
   where id = p_id;
  perform public.write_audit('assessment.programme_submit', p_id::text, null,
    jsonb_build_object('organisation_id', v.organisation_id, 'year', v.year, 'grade', v.grade),
    null);
end
$$;
revoke all on function public.submit_programme(uuid) from public, anon;
grant execute on function public.submit_programme(uuid) to authenticated;

/**
 * The SMT approves a submitted programme, or acknowledges a change to an approved one (the plan
 * then shows the change). Someone on the SMT, other than whoever saved it last.
 */
create function public.approve_programme(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.programmes;
begin
  select * into v from public.programmes where id = p_id for update;
  if v.id is null or not public.is_smt(v.organisation_id) then
    raise exception 'only the principal or a Departmental Head approves programmes'
      using errcode = '42501';
  end if;
  if not public.formal_active(v.organisation_id)
     or not (v.status = 'submitted' or (v.status = 'approved' and v.change_pending)) then
    raise exception 'nothing to approve' using errcode = '22023';
  end if;
  if v.saved_by = public.current_adult() then
    raise exception 'someone else on the SMT approves a programme you wrote' using errcode = '42501';
  end if;
  update public.programmes
     set status = 'approved', approved_slots = slots, change_pending = false,
         approved_by = public.current_adult(), approved_at = now(), return_note = null
   where id = p_id;
  perform public.write_audit(
    case when v.status = 'approved' then 'assessment.programme_change_acknowledged'
         else 'assessment.programme_approve' end,
    p_id::text, null,
    jsonb_build_object('organisation_id', v.organisation_id, 'year', v.year, 'grade', v.grade),
    null);
end
$$;
revoke all on function public.approve_programme(uuid) from public, anon;
grant execute on function public.approve_programme(uuid) to authenticated;

/** The SMT returns a submitted programme (or a pending change) to the teacher with a note. */
create function public.return_programme(p_id uuid, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.programmes;
begin
  select * into v from public.programmes where id = p_id for update;
  if v.id is null or not public.is_smt(v.organisation_id) then
    raise exception 'only the principal or a Departmental Head returns programmes'
      using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'say what to change (3 to 300 characters)' using errcode = '22023';
  end if;
  if v.status = 'submitted' then
    update public.programmes set status = 'draft', return_note = btrim(p_note) where id = p_id;
  elsif v.status = 'approved' and v.change_pending then
    -- The change is turned down: back to what was approved.
    update public.programmes set slots = approved_slots, change_pending = false,
        return_note = btrim(p_note) where id = p_id;
  else
    raise exception 'nothing to return' using errcode = '22023';
  end if;
  perform public.write_audit('assessment.programme_return', p_id::text, null,
    jsonb_build_object('organisation_id', v.organisation_id, 'year', v.year, 'grade', v.grade),
    null);
end
$$;
revoke all on function public.return_programme(uuid, text) from public, anon;
grant execute on function public.return_programme(uuid, text) to authenticated;

/**
 * The SMT publishes the school assessment plan for a year: every approved programme not yet
 * published (FR-P3, FR-P4). Parents of the school's learners get a message in their inbox (sent
 * on through their channels like any message). Returns how many programmes were published.
 */
create function public.publish_plan(p_org uuid, p_year int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  n int;
  v_name text;
begin
  if not public.is_smt(p_org) then
    raise exception 'only the principal or a Departmental Head publishes the plan'
      using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'the school is not enrolled for formal assessment' using errcode = '22023';
  end if;
  update public.programmes set published_at = now()
   where organisation_id = p_org and year = p_year and status = 'approved'
     and published_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no approved programme to publish' using errcode = '22023'; end if;
  select name into v_name from public.organisations where id = p_org;
  insert into public.parent_messages (user_id, kind, body)
  select distinct g.user_id, 'plan'::public.parent_message_kind,
      left(v_name || ' · ' || p_year, 300)
    from public.classes c
    join public.class_learners cl on cl.class_id = c.id
    join public.learner_guardians g on g.learner_id = cl.learner_id
   where c.organisation_id = p_org;
  perform public.write_audit('assessment.plan_publish', p_org::text, null,
    jsonb_build_object('year', p_year, 'programmes', n), null);
  return n;
end
$$;
revoke all on function public.publish_plan(uuid, int) from public, anon;
grant execute on function public.publish_plan(uuid, int) to authenticated;

/** A school's programmes for a year, for its staff (the planner, the SMT's list). */
create function public.school_programmes(p_org uuid, p_year int)
returns table (id uuid, grade int, phase text, pack_version text, scheme_id text, slots jsonb,
  status public.programme_status, approved_slots jsonb, change_pending boolean, return_note text,
  saved_by_code text, saved_at timestamptz, submitted_at timestamptz, approved_by_code text,
  approved_at timestamptz, published_at timestamptz, i_saved boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select p.id, p.grade, p.phase, p.pack_version, p.scheme_id, p.slots, p.status,
        p.approved_slots, p.change_pending, p.return_note, sa.staff_code, p.saved_at,
        p.submitted_at, ap.staff_code, p.approved_at, p.published_at,
        p.saved_by = public.current_adult()
      from public.programmes p
      left join public.adults sa on sa.user_id = p.saved_by
      left join public.adults ap on ap.user_id = p.approved_by
     where p.organisation_id = p_org and p.year = p_year
     order by p.grade;
end
$$;
revoke all on function public.school_programmes(uuid, int) from public, anon;
grant execute on function public.school_programmes(uuid, int) to authenticated;

/**
 * The published school assessment plans the signed-in person may see (FR-P4): a learner's own
 * schools, a parent's children's schools, a staff member's schools. Only the approved version.
 */
create function public.my_assessment_plans()
returns table (school text, year int, grade int, slots jsonb, published_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select c.organisation_id from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select c.organisation_id from public.learner_guardians g
      join public.class_learners cl on cl.learner_id = g.learner_id
      join public.classes c on c.id = cl.class_id
     where g.user_id = public.current_adult()
    union
    select s.organisation_id from public.organisation_staff s
     where s.user_id = public.current_adult()
  )
  select o.name, p.year, p.grade, p.approved_slots, p.published_at
    from public.programmes p
    join public.organisations o on o.id = p.organisation_id
   where p.organisation_id in (select organisation_id from mine)
     and p.published_at is not null
     and p.year >= extract(year from now() at time zone 'Africa/Johannesburg')::int - 1
   order by p.year desc, o.name, p.grade
$$;
revoke all on function public.my_assessment_plans() from public, anon;
grant execute on function public.my_assessment_plans() to authenticated;
