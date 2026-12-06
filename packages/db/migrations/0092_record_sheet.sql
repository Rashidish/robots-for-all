-- The record sheet (assessment ASM-6b2, FR-F1; §4.6): per class, every learner's Learner ID and
-- full name with each formal task's date and result, printed only by the certificate service
-- (the only holder of the name key) and only while the `named_records` legal switch is on
-- (migration 0091; off until the lawyer signs off). The names leave the database encrypted;
-- every print is logged (who, which class, how many names), never the names.

create table public.named_prints (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('record_sheet', 'sa_sams')),
  class_id uuid not null references public.classes (id) on delete cascade,
  printed_by uuid references auth.users (id) on delete set null,
  staff_code text,
  names_printed int not null,
  printed_at timestamptz not null default now()
);
alter table public.named_prints enable row level security;
revoke all on public.named_prints from public, anon, authenticated;

/**
 * For the certificate service (service role) on behalf of p_by: the class's learners with their
 * encrypted names and every formal task's result. The class's teacher, or a DH or the principal
 * of its school. Refused while `named_records` is off. Logged.
 */
create function public.record_sheet_rows(p_class uuid, p_by uuid)
returns table (learner_id uuid, learner_code text, certificate_name bytea, key_version int,
  results jsonb, class_name text, school text, grade int)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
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
    raise exception 'only the class''s teacher or the school''s SMT prints its record sheet'
      using errcode = '42501';
  end if;
  return query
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
     order by l.learner_code;
  get diagnostics v_n = row_count;
  insert into public.named_prints (kind, class_id, printed_by, staff_code, names_printed)
    values ('record_sheet', p_class, p_by,
      (select a.staff_code from public.adults a where a.user_id = p_by), v_n);
  perform public.write_audit('records.print', p_class::text, null,
    jsonb_build_object('kind', 'record_sheet', 'names', v_n), null);
end
$$;
revoke all on function public.record_sheet_rows(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_sheet_rows(uuid, uuid) to service_role;
