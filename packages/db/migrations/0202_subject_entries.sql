-- Subject entries per term (assessment ASM-7a, FR-R1, FR-R2): the class's teacher saves each
-- learner's term entry for the report (the term %, its national code and a short comment). The
-- % and code are worked out on the phone by the same engine as the term marks (packages/assess);
-- the comment is the teacher's own. A DH or the principal signs the term off (recent sign-in,
-- their name typed as on their account, their Staff ID) once every learner in the class has an
-- entry; after that the term's entries are locked. Formal mode only. Nicknames only in the list;
-- the entries go with the formal records (deleted with them after 5 years and 90 days).

create table public.subject_entries (
  class_id uuid not null references public.classes (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  term int not null check (term between 1 and 4),
  percent numeric(5, 1) not null check (percent between 0 and 100),
  code int not null check (code between 1 and 7),
  comment text check (length(comment) <= 300),
  saved_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  saved_at timestamptz not null default now(),
  primary key (class_id, learner_id, year, term)
);
alter table public.subject_entries enable row level security;

create table public.term_signoffs (
  class_id uuid not null references public.classes (id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  term int not null check (term between 1 and 4),
  signed_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  signed_at timestamptz not null default now(),
  primary key (class_id, year, term)
);
alter table public.term_signoffs enable row level security;

/** The class's teacher saves (or replaces) a learner's entry for a term, until it is signed off. */
create function public.save_subject_entry(p_class uuid, p_learner uuid, p_year int, p_term int,
  p_percent numeric, p_code int, p_comment text) returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_staff text := public.my_staff_code();
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_at timestamptz;
begin
  select organisation_id into v_org from public.classes where id = p_class;
  if v_org is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher saves its entries' using errcode = '42501';
  end if;
  if not public.formal_active(v_org) then
    raise exception 'formal assessment is not on for this school' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to save' using errcode = '42501'; end if;
  if not exists (select 1 from public.class_learners cl
                  where cl.class_id = p_class and cl.learner_id = p_learner) then
    raise exception 'not in this class' using errcode = '22023';
  end if;
  if p_term not between 1 and 4 or p_percent is null or p_percent not between 0 and 100
     or p_code not between 1 and 7 or length(coalesce(v_comment, '')) > 300 then
    raise exception 'a term from 1 to 4, a %% from 0 to 100, a code from 1 to 7, a comment of up to 300 characters'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.term_signoffs s
              where s.class_id = p_class and s.year = p_year and s.term = p_term) then
    raise exception 'signed off: this term is locked' using errcode = '22023';
  end if;
  insert into public.subject_entries
      (class_id, learner_id, year, term, percent, code, comment, saved_by, staff_code)
    values (p_class, p_learner, p_year, p_term, round(p_percent, 1), p_code, v_comment,
      public.current_adult(), v_staff)
    on conflict (class_id, learner_id, year, term) do update
      set percent = excluded.percent, code = excluded.code, comment = excluded.comment,
          saved_by = excluded.saved_by, staff_code = excluded.staff_code, saved_at = now()
    returning saved_at into v_at;
  return v_at;
end;
$$;
revoke all on function public.save_subject_entry(uuid, uuid, int, int, numeric, int, text)
  from public, anon;
grant execute on function public.save_subject_entry(uuid, uuid, int, int, numeric, int, text)
  to authenticated;

/** The class's entries and which terms are signed off, for its staff and the school's SMT. */
create function public.class_subject_entries(p_class uuid)
returns table (learner_id uuid, nickname text, year int, term int, percent double precision,
  code int, comment text, saved_at timestamptz, signed_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organisation_id into v_org from public.classes where id = p_class;
  if v_org is null or not (public.is_class_staff(p_class) or public.is_smt(v_org)) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    select e.learner_id, l.nickname, e.year, e.term, e.percent::double precision, e.code,
           e.comment, e.saved_at, s.signed_at
      from public.subject_entries e
      join public.learners l on l.id = e.learner_id
      left join public.term_signoffs s
        on s.class_id = e.class_id and s.year = e.year and s.term = e.term
     where e.class_id = p_class
    union all
    select null, null, s.year, s.term, null, null, null, null, s.signed_at
      from public.term_signoffs s
     where s.class_id = p_class
       and not exists (select 1 from public.subject_entries e
                        where e.class_id = s.class_id and e.year = s.year and e.term = s.term)
     order by 3, 4, 2;
end;
$$;
revoke all on function public.class_subject_entries(uuid) from public, anon;
grant execute on function public.class_subject_entries(uuid) to authenticated;

/** A DH or the principal signs a class's term off; its entries are then locked (FR-R2). */
create function public.sign_off_term(p_class uuid, p_year int, p_term int, p_typed_name text)
returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_staff text := public.my_staff_code();
  v_name text;
  v_left int;
  v_at timestamptz;
begin
  select organisation_id into v_org from public.classes where id = p_class;
  if v_org is null or not public.is_smt(v_org) then
    raise exception 'only a DH or the principal signs off a term' using errcode = '42501';
  end if;
  if not public.signed_in_within(43200) then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to sign' using errcode = '42501'; end if;
  select display_name into v_name from public.adults where user_id = public.current_adult();
  if lower(btrim(coalesce(p_typed_name, ''))) <> lower(btrim(coalesce(v_name, ''))) then
    raise exception 'type your name as it is on your account' using errcode = '22023';
  end if;
  if exists (select 1 from public.term_signoffs s
              where s.class_id = p_class and s.year = p_year and s.term = p_term) then
    raise exception 'already signed off' using errcode = '22023';
  end if;
  select count(*) into v_left
    from public.class_learners cl
   where cl.class_id = p_class
     and not exists (select 1 from public.subject_entries e
                      where e.class_id = p_class and e.learner_id = cl.learner_id
                        and e.year = p_year and e.term = p_term);
  if v_left > 0 then
    raise exception 'no entry yet: % learner(s)', v_left using errcode = '22023';
  end if;
  insert into public.term_signoffs (class_id, year, term, signed_by, staff_code)
    values (p_class, p_year, p_term, public.current_adult(), v_staff) returning signed_at into v_at;
  perform public.write_audit('term.signoff', 'classes:' || p_class, null,
    jsonb_build_object('year', p_year, 'term', p_term, 'staff', v_staff), null);
  return v_at;
end;
$$;
revoke all on function public.sign_off_term(uuid, int, int, text) from public, anon;
grant execute on function public.sign_off_term(uuid, int, int, text) to authenticated;

/** For the school's DH or principal: every class term with entries, how many, and its sign-off. */
create function public.school_term_entries(p_org uuid)
returns table (class_id uuid, class_name text, year int, term int, learners int, entries int,
  signed_at timestamptz, signed_staff text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal sees this' using errcode = '42501';
  end if;
  return query
    select k.id, k.name, x.year, x.term,
        (select count(*)::int from public.class_learners cl where cl.class_id = k.id),
        (select count(*)::int from public.subject_entries e
           join public.class_learners cl on cl.learner_id = e.learner_id and cl.class_id = k.id
          where e.class_id = k.id and e.year = x.year and e.term = x.term),
        s.signed_at, s.staff_code
      from public.classes k
      join (select distinct e.class_id, e.year, e.term from public.subject_entries e
            union select s2.class_id, s2.year, s2.term from public.term_signoffs s2) x
        on x.class_id = k.id
      left join public.term_signoffs s
        on s.class_id = k.id and s.year = x.year and s.term = x.term
     where k.organisation_id = p_org
     order by s.signed_at nulls first, x.year desc, x.term desc, k.name;
end;
$$;
revoke all on function public.school_term_entries(uuid) from public, anon;
grant execute on function public.school_term_entries(uuid) to authenticated;

/**
 * The daily job (as in 0134), now also deleting subject entries and term sign-offs once their
 * year is over 5 years and 90 days ago.
 */
create or replace function public.expire_formal_records() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_learners int;
  v_entries int;
begin
  if not public.legal_switch_on('formal_retention') then return 0; end if;
  select coalesce(array_agg(a.id), '{}') into v_ids
    from public.task_allocations a
   where public.formal_record_at(a.id) <= now() - interval '5 years' - interval '90 days';
  if cardinality(v_ids) > 0 then
    delete from public.irregularities where allocation_id = any (v_ids);
    delete from public.moderations where allocation_id = any (v_ids);
    delete from public.mark_changes where allocation_id = any (v_ids);
    delete from public.task_signoffs where allocation_id = any (v_ids);
    delete from public.task_marks where allocation_id = any (v_ids);
    delete from public.submissions where allocation_id = any (v_ids);
    delete from public.task_allocations where id = any (v_ids);
  end if;
  delete from public.subject_entries
   where make_date(year, 12, 31) <= (now() - interval '5 years' - interval '90 days')::date;
  get diagnostics v_entries = row_count;
  delete from public.term_signoffs
   where make_date(year, 12, 31) <= (now() - interval '5 years' - interval '90 days')::date;
  delete from public.intervention_notes
   where written_at <= now() - interval '5 years' - interval '90 days';
  -- Kept only for formal records (no adult, no class) and nothing left to keep.
  delete from public.learners l
   where not exists (select 1 from public.learner_guardians g where g.learner_id = l.id)
     and not exists (select 1 from public.class_learners cl where cl.learner_id = l.id)
     and not public.formal_kept(l.id)
     and not exists (select 1 from public.task_marks m where m.learner_id = l.id);
  get diagnostics v_learners = row_count;
  if cardinality(v_ids) + v_learners + v_entries > 0 then
    perform public.write_audit('assessment.formal_records_expired', null, null,
      jsonb_build_object('tasks', cardinality(v_ids), 'learners', v_learners,
        'entries', v_entries), null);
  end if;
  return cardinality(v_ids);
end
$$;
revoke all on function public.expire_formal_records() from public, anon, authenticated;
grant execute on function public.expire_formal_records() to service_role;
