-- Formal enrolment, part a (assessment spec §5.11, FR-E1–E3, E5, E7; ASM-3a). A verified school's
-- principal reads the compliance statement (docs/school-compliance-statement.md) and accepts it,
-- which turns on opt-in A (formal assessment on the platform), and chooses whether to store
-- admission numbers. Every change is kept in the opt-in record with the Staff ID of who made it,
-- and in the audit log. The principal can withdraw at any time (from the next task: nothing
-- already signed off changes). A new version of the statement, or a new year, needs the
-- principal to accept again before formal mode counts as on. Opt-ins B (AI first moderation) and
-- C (scanned scripts) need the district's agreement and come with ASM-3b; they stay off here.
-- The site shows all of this only when the "formal_assessment" switch is on, after the lawyer
-- signs off (docs/legal/lawyer-review.md §3.2).

/** The statement version principals accept now. A new version is a new migration. */
create function public.formal_statement_version() returns text
language sql immutable
set search_path = ''
as $$ select '0.3' $$;
grant execute on function public.formal_statement_version() to anon, authenticated;

create table public.formal_enrolments (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  statement_version text not null,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz not null default now(),
  -- The school year the principal last confirmed the opt-ins for (FR-E7).
  confirmed_year int not null,
  formal boolean not null default false,
  ai_moderation boolean not null default false,
  scans boolean not null default false,
  admission_numbers boolean not null default false,
  district_agreed_at timestamptz,
  withdrawn_at timestamptz,
  check (not ai_moderation or (formal and district_agreed_at is not null)),
  check (not scans or ai_moderation)
);

-- The opt-in record (FR-E5): who changed what, when, by Staff ID. Never edited.
create table public.formal_enrolment_log (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  at timestamptz not null default now(),
  staff_code text,
  change text not null check (change in ('accepted', 'admission_numbers', 'withdrawn')),
  statement_version text,
  choices jsonb not null
);
create index formal_enrolment_log_org on public.formal_enrolment_log (organisation_id, at desc);

alter table public.formal_enrolments enable row level security;
alter table public.formal_enrolment_log enable row level security;
revoke all on public.formal_enrolments, public.formal_enrolment_log from public, anon, authenticated;

/** True when the signed-in adult is a principal of this organisation. */
create function public.is_principal(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisation_staff s
    where s.organisation_id = p_org and s.user_id = public.current_adult()
      and s.role = 'principal')
$$;

/**
 * Formal mode counts as on (for the later steps, and the server's checks): accepted, the current
 * statement version, confirmed for this year, not withdrawn.
 */
create function public.formal_active(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select e.formal and e.withdrawn_at is null
      and e.statement_version = public.formal_statement_version()
      and e.confirmed_year >= extract(year from now() at time zone 'Africa/Johannesburg')::int
    from public.formal_enrolments e where e.organisation_id = p_org), false)
$$;

create function public.formal_record(p_org uuid, p_change text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.formal_enrolments;
begin
  select * into v from public.formal_enrolments where organisation_id = p_org;
  insert into public.formal_enrolment_log (organisation_id, staff_code, change, statement_version,
      choices)
    values (p_org, (select a.staff_code from public.adults a where a.user_id = public.current_adult()),
      p_change, v.statement_version,
      jsonb_build_object('formal', v.formal, 'ai_moderation', v.ai_moderation, 'scans', v.scans,
        'admission_numbers', v.admission_numbers));
  perform public.write_audit('assessment.formal_' || p_change, p_org::text, null,
    jsonb_build_object('statement_version', v.statement_version, 'formal', v.formal,
      'admission_numbers', v.admission_numbers), null);
end
$$;
revoke all on function public.formal_record(uuid, text) from public, anon, authenticated;

/**
 * The principal of a verified school accepts the statement (this version, this year) and turns
 * formal assessment on, choosing whether to store admission numbers (FR-E1–E3).
 */
create function public.accept_formal(p_org uuid, p_version text, p_admission_numbers boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal enrols it for formal assessment'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org and o.kind = 'school'
      and o.verified_at is not null) then
    raise exception 'formal assessment needs a verified school (EMIS number)' using errcode = '42501';
  end if;
  if p_version is distinct from public.formal_statement_version() then
    raise exception 'read the current statement (version %) first', public.formal_statement_version()
      using errcode = '22023';
  end if;
  insert into public.formal_enrolments as e (organisation_id, statement_version, accepted_by,
      confirmed_year, formal, admission_numbers)
    values (p_org, p_version, public.current_adult(),
      extract(year from now() at time zone 'Africa/Johannesburg')::int, true,
      coalesce(p_admission_numbers, false))
  on conflict (organisation_id) do update
    set statement_version = excluded.statement_version, accepted_by = excluded.accepted_by,
        accepted_at = now(), confirmed_year = excluded.confirmed_year, formal = true,
        admission_numbers = excluded.admission_numbers, withdrawn_at = null;
  perform public.formal_record(p_org, 'accepted');
end
$$;
revoke all on function public.accept_formal(uuid, text, boolean) from public, anon;
grant execute on function public.accept_formal(uuid, text, boolean) to authenticated;

/** The principal changes the admission-number choice while formal mode is on. */
create function public.set_admission_numbers(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal changes this' using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'accept the statement first' using errcode = '22023';
  end if;
  update public.formal_enrolments set admission_numbers = coalesce(p_on, false)
   where organisation_id = p_org;
  perform public.formal_record(p_org, 'admission_numbers');
end
$$;
revoke all on function public.set_admission_numbers(uuid, boolean) from public, anon;
grant execute on function public.set_admission_numbers(uuid, boolean) to authenticated;

/** The principal withdraws from formal mode (all opt-ins off; applies from the next task). */
create function public.withdraw_formal(p_org uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal withdraws' using errcode = '42501';
  end if;
  update public.formal_enrolments
     set formal = false, ai_moderation = false, scans = false, admission_numbers = false,
         withdrawn_at = now()
   where organisation_id = p_org and withdrawn_at is null;
  if not found then raise exception 'not enrolled' using errcode = '22023'; end if;
  perform public.formal_record(p_org, 'withdrawn');
end
$$;
revoke all on function public.withdraw_formal(uuid) from public, anon;
grant execute on function public.withdraw_formal(uuid) to authenticated;

/** Where the school stands, for its own staff (Settings → Assessment, the teacher file). */
create function public.formal_status(p_org uuid)
returns table (active boolean, formal boolean, statement_version text, current_version text,
  needs_acceptance boolean, accepted_at timestamptz, accepted_by_code text, confirmed_year int,
  admission_numbers boolean, ai_moderation boolean, scans boolean, district_agreed_at timestamptz,
  withdrawn_at timestamptz, i_am_principal boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select public.formal_active(p_org), coalesce(e.formal, false), e.statement_version,
        public.formal_statement_version(),
        coalesce(e.formal, false) and not public.formal_active(p_org),
        e.accepted_at, a.staff_code, e.confirmed_year,
        coalesce(e.admission_numbers, false), coalesce(e.ai_moderation, false),
        coalesce(e.scans, false), e.district_agreed_at, e.withdrawn_at,
        public.is_principal(p_org)
      from (select 1) one
      left join public.formal_enrolments e on e.organisation_id = p_org
      left join public.adults a on a.user_id = e.accepted_by;
end
$$;
revoke all on function public.formal_status(uuid) from public, anon;
grant execute on function public.formal_status(uuid) to authenticated;

/** The opt-in record, newest first (FR-E5): for the school's staff. */
create function public.formal_log(p_org uuid)
returns table (at timestamptz, staff_code text, change text, statement_version text,
  choices jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select l.at, l.staff_code, l.change, l.statement_version, l.choices
      from public.formal_enrolment_log l
     where l.organisation_id = p_org
     order by l.at desc, l.id desc
     limit 100;
end
$$;
revoke all on function public.formal_log(uuid) from public, anon;
grant execute on function public.formal_log(uuid) to authenticated;
