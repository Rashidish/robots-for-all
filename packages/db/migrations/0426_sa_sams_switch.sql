-- Modules MOD-g4p (docs/specs/modules.md §5.8): the SA-SAMS capture sheet (assessment §4.6,
-- ASM-6b3) is a sub-switch of the formal assessment module in the module register's mirror
-- (migration 0187), with its site switch sa_sams (packages/modules/src/limits.ts SUB_SWITCHES; a
-- test keeps the two the same).
--   * Off for the platform, a kind of organisation or the school, the markbook hides the sheet's
--     button and the database gives the certificate service no SA-SAMS rows, so no new sheet is
--     printed. The record sheet, admission numbers and marks stay as they are.

insert into public.module_subs (id, module, feature) values
  ('formal_assessment.sa_sams', 'formal_assessment', 'sa_sams');

create or replace function public.sa_sams_rows(p_class uuid, p_by uuid)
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
  if not public.module_sub_on('formal_assessment.sa_sams', v_org) then
    raise exception 'The SA-SAMS sheet is switched off' using errcode = '42501';
  end if;
  if v_org is null or not (
      exists (select 1 from public.class_staff s where s.class_id = p_class and s.user_id = p_by)
      or exists (select 1 from public.organisation_staff s
        where s.organisation_id = v_org and s.user_id = p_by and s.role in ('principal', 'dh'))) then
    raise exception 'only the class''s teacher or the school''s SMT prints its SA-SAMS sheet'
      using errcode = '42501';
  end if;
  v_keeps := public.formal_enrolled(v_org) and coalesce((select e.admission_numbers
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
