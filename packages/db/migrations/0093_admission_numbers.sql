-- Admission numbers and the SA-SAMS capture sheet (assessment ASM-6b3, FR-R3, FR-L4; §4.6).
-- A school that chose to store admission numbers (the principal's choice, migration 0078) has its
-- staff type them in; the certificate service locks each one with the name key before it reaches
-- the database, bound to its row, and opens them only to print the SA-SAMS capture sheet. Both
-- wait for the `named_records` legal switch (migration 0091), which the database checks. Turning
-- admission numbers off (or withdrawing from formal mode) deletes the school's numbers.

create table public.admission_numbers (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  number bytea not null,
  key_version int not null,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  unique (learner_id, organisation_id)
);
alter table public.admission_numbers enable row level security;
revoke all on public.admission_numbers from public, anon, authenticated;

/** May p_by keep admission numbers for this class's school? Raises if not; returns the school. */
create function public.admission_numbers_org(p_class uuid, p_by uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if not public.legal_switch_on('named_records') then
    raise exception 'named records are switched off' using errcode = '42501';
  end if;
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not (
      exists (select 1 from public.class_staff s where s.class_id = p_class and s.user_id = p_by)
      or exists (select 1 from public.organisation_staff s
        where s.organisation_id = v_org and s.user_id = p_by and s.role in ('principal', 'dh'))) then
    raise exception 'only the class''s teacher or the school''s SMT keeps admission numbers'
      using errcode = '42501';
  end if;
  if not public.formal_active(v_org) or not coalesce((select e.admission_numbers
      from public.formal_enrolments e where e.organisation_id = v_org), false) then
    raise exception 'the school does not keep admission numbers' using errcode = '42501';
  end if;
  return v_org;
end
$$;
revoke all on function public.admission_numbers_org(uuid, uuid) from public, anon, authenticated;

/**
 * For the certificate service on behalf of p_by: saves a learner's admission number, already
 * locked (bound to p_id), or removes it with a null number. A replaced number gets a new row id.
 */
create function public.set_admission_number(p_class uuid, p_learner uuid, p_by uuid, p_id uuid,
  p_number bytea, p_key int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := public.admission_numbers_org(p_class, p_by);
begin
  if not exists (select 1 from public.class_learners cl
      where cl.class_id = p_class and cl.learner_id = p_learner) then
    raise exception 'not in this class' using errcode = '22023';
  end if;
  if p_number is null then
    delete from public.admission_numbers
     where learner_id = p_learner and organisation_id = v_org;
  else
    if p_id is null or p_key is null or octet_length(p_number) > 200 then
      raise exception 'a locked number, its id and key' using errcode = '22023';
    end if;
    insert into public.admission_numbers (id, learner_id, organisation_id, number, key_version, set_by)
      values (p_id, p_learner, v_org, p_number, p_key, p_by)
      on conflict (learner_id, organisation_id) do update
        set id = excluded.id, number = excluded.number, key_version = excluded.key_version,
            set_by = excluded.set_by, set_at = now();
  end if;
  perform public.write_audit('records.admission_number', p_learner::text, null,
    jsonb_build_object('set', p_number is not null), null);
end
$$;
revoke all on function public.set_admission_number(uuid, uuid, uuid, uuid, bytea, int)
  from public, anon, authenticated;
grant execute on function public.set_admission_number(uuid, uuid, uuid, uuid, bytea, int)
  to service_role;

/** The class's staff and the school's SMT see which learners have a number (never the number). */
create function public.class_admission_state(p_class uuid)
returns table (learner_id uuid, nickname text, learner_code text, has_number boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid := public.admission_numbers_org(p_class, auth.uid());
begin
  return query
    select l.id, l.nickname, l.learner_code,
        exists (select 1 from public.admission_numbers a
          where a.learner_id = l.id and a.organisation_id = v_org)
      from public.class_learners cl
      join public.learners l on l.id = cl.learner_id
     where cl.class_id = p_class
     order by lower(l.nickname);
end
$$;
revoke all on function public.class_admission_state(uuid) from public, anon;
grant execute on function public.class_admission_state(uuid) to authenticated;

/**
 * For the certificate service: the SA-SAMS capture sheet's rows, as the record sheet's (migration
 * 0092) plus the admission number where the school keeps them. Logged.
 */
create function public.sa_sams_rows(p_class uuid, p_by uuid)
returns table (learner_id uuid, learner_code text, certificate_name bytea, key_version int,
  admission_id uuid, admission_number bytea, admission_key int,
  results jsonb, class_name text, school text, grade int)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_keeps boolean;
  v_n int;
begin
  if not public.legal_switch_on('named_records') then
    raise exception 'named records are switched off' using errcode = '42501';
  end if;
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not (
      exists (select 1 from public.class_staff s where s.class_id = p_class and s.user_id = p_by)
      or exists (select 1 from public.organisation_staff s
        where s.organisation_id = v_org and s.user_id = p_by and s.role in ('principal', 'dh'))) then
    raise exception 'only the class''s teacher or the school''s SMT prints its SA-SAMS sheet'
      using errcode = '42501';
  end if;
  v_keeps := public.formal_active(v_org) and coalesce((select e.admission_numbers
    from public.formal_enrolments e where e.organisation_id = v_org), false);
  return query
    select r.learner_id, r.learner_code, r.certificate_name, r.key_version,
        a.id, a.number, a.key_version, r.results, r.class_name, r.school, r.grade
      from public.record_sheet_rows_inner(p_class) r
      left join public.admission_numbers a
        on v_keeps and a.learner_id = r.learner_id and a.organisation_id = v_org
     order by r.learner_code;
  get diagnostics v_n = row_count;
  insert into public.named_prints (kind, class_id, printed_by, staff_code, names_printed)
    values ('sa_sams', p_class, p_by,
      (select a.staff_code from public.adults a where a.user_id = p_by), v_n);
  perform public.write_audit('records.print', p_class::text, null,
    jsonb_build_object('kind', 'sa_sams', 'names', v_n), null);
end
$$;
revoke all on function public.sa_sams_rows(uuid, uuid) from public, anon, authenticated;
grant execute on function public.sa_sams_rows(uuid, uuid) to service_role;

-- The rows both sheets share, without checks or logging (only called from the functions above).
create function public.record_sheet_rows_inner(p_class uuid)
returns table (learner_id uuid, learner_code text, certificate_name bytea, key_version int,
  results jsonb, class_name text, school text, grade int)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.learner_code,
      case when public.has_consent(l.id, 'record') and public.has_consent(l.id, 'name')
        then l.certificate_name end,
      case when public.has_consent(l.id, 'record') and public.has_consent(l.id, 'name')
        then l.certificate_name_key_version end,
      coalesce((
        select jsonb_agg(jsonb_build_object(
            'title', public.task_approved(a.task_id)->>'title',
            'slot', t.slot_id,
            'due', a.due_at,
            'status', m.status,
            'percent', m.percent)
          order by a.due_at, t.slot_id)
          from public.task_allocations a
          join public.assessment_tasks t on t.id = a.task_id
          left join public.task_marks m on m.allocation_id = a.id and m.learner_id = l.id
         where a.class_id = p_class and public.allocation_has(a, l.id)), '[]'::jsonb),
      k.name, o.name, l.grade
    from public.class_learners cl
    join public.learners l on l.id = cl.learner_id
    join public.classes k on k.id = cl.class_id
    join public.organisations o on o.id = k.organisation_id
   where cl.class_id = p_class
$$;
revoke all on function public.record_sheet_rows_inner(uuid) from public, anon, authenticated;

-- Turning admission numbers off, or leaving formal mode, deletes the school's numbers.
create function public.forget_admission_numbers() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not new.admission_numbers or new.withdrawn_at is not null then
    delete from public.admission_numbers where organisation_id = new.organisation_id;
  end if;
  return new;
end
$$;
create trigger forget_admission_numbers
  after update on public.formal_enrolments
  for each row execute function public.forget_admission_numbers();

-- --- Name key rotation covers admission numbers (migrations 0027, 0044) --------------------------

create or replace function public.names_to_rekey(p_current int, p_limit int)
returns table (kind text, id uuid, token_hash text,
  name bytea, name_key int, contact bytea, contact_key int, token bytea, token_key int)
language sql stable security definer
set search_path = ''
as $$
  (select 'learner', l.id, null::text, l.certificate_name, l.certificate_name_key_version,
          null::bytea, null::int, null::bytea, null::int
     from public.learners l
    where l.certificate_name_key_version <> p_current
    limit p_limit)
  union all
  (select 'pending', p.id, p.confirm_token_hash,
          p.certificate_name, p.certificate_name_key_version,
          p.parent_contact, p.parent_contact_key_version,
          p.confirm_token_sealed, p.confirm_token_key_version
     from public.pending_enrolments p
    where p.certificate_name_key_version <> p_current
       or p.parent_contact_key_version <> p_current
       or p.confirm_token_key_version <> p_current
    limit p_limit)
  union all
  (select 'sace', s.user_id, null::text, s.sace_number, s.key_version,
          null::bytea, null::int, null::bytea, null::int
     from public.teacher_sace_numbers s
    where s.key_version <> p_current
    limit p_limit)
  union all
  (select 'admission', a.id, null::text, a.number, a.key_version,
          null::bytea, null::int, null::bytea, null::int
     from public.admission_numbers a
    where a.key_version <> p_current
    limit p_limit)
$$;

create or replace function public.rekey_names(p_rows jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare r jsonb; v_count int := 0; v_n int;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if r->>'kind' = 'learner' then
      update public.learners
         set certificate_name = decode(substr(r->>'name', 3), 'hex'),
             certificate_name_key_version = (r->>'name_key')::int
       where id = (r->>'id')::uuid
         and certificate_name_key_version = (r->>'old_name_key')::int;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    elsif r->>'kind' = 'sace' then
      update public.teacher_sace_numbers
         set sace_number = decode(substr(r->>'name', 3), 'hex'),
             key_version = (r->>'name_key')::int
       where user_id = (r->>'id')::uuid
         and key_version = (r->>'old_name_key')::int;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    elsif r->>'kind' = 'admission' then
      update public.admission_numbers
         set number = decode(substr(r->>'name', 3), 'hex'),
             key_version = (r->>'name_key')::int
       where id = (r->>'id')::uuid
         and key_version = (r->>'old_name_key')::int;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    elsif r->>'kind' = 'pending' then
      if r ? 'name' then
        update public.pending_enrolments
           set certificate_name = decode(substr(r->>'name', 3), 'hex'),
               certificate_name_key_version = (r->>'name_key')::int
         where id = (r->>'id')::uuid
           and certificate_name_key_version = (r->>'old_name_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
      if r ? 'contact' then
        update public.pending_enrolments
           set parent_contact = decode(substr(r->>'contact', 3), 'hex'),
               parent_contact_key_version = (r->>'contact_key')::int
         where id = (r->>'id')::uuid
           and parent_contact_key_version = (r->>'old_contact_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
      if r ? 'token' then
        update public.pending_enrolments
           set confirm_token_sealed = decode(substr(r->>'token', 3), 'hex'),
               confirm_token_key_version = (r->>'token_key')::int
         where id = (r->>'id')::uuid
           and confirm_token_key_version = (r->>'old_token_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
    end if;
  end loop;
  if v_count > 0 then
    perform public.write_audit('privacy.names_rekeyed', null, null,
      jsonb_build_object('count', v_count), null);
  end if;
  return v_count;
end
$$;

create or replace function public.name_key_counts()
returns table (key_version int, values_locked int)
language sql stable security definer
set search_path = ''
as $$
  select v, count(*)::int from (
    select certificate_name_key_version as v from public.learners
     where certificate_name_key_version is not null
    union all select certificate_name_key_version from public.pending_enrolments
    union all select parent_contact_key_version from public.pending_enrolments
    union all select confirm_token_key_version from public.pending_enrolments
     where confirm_token_key_version is not null
    union all select key_version from public.teacher_sace_numbers
    union all select key_version from public.admission_numbers
  ) k group by v order by v
$$;
