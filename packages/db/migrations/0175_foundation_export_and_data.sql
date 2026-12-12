-- Foundations FO-h (FO-36, FO-37): the foundation's export, and who is responsible for its
-- learners' data.
--   * FO-36: the foundation's admin exports its lessons (in our lesson format, with pictures and
--     translations), programmes and monthly reports at any time, also after the agreement ends.
--     The console builds the file from what the admin can already read; each export is recorded
--     in the audit log the foundation sees. Learners' data is not in it: it follows M5's rules
--     (teachers' and parents' own exports) and the licence's data terms.
--   * FO-37: an owner records the data-processing agreement with the licence: its version, when it
--     was signed and who is the responsible party under POPIA (the foundation, with Robots For All
--     as its operator, or Robots For All). The console shows it to the foundation's staff. The
--     foundations legal switch stays off until the lawyer signs off the agreement's template.

alter table public.foundation_licences
  add column dpa_signed_on date,
  add column dpa_version text check (dpa_version ~ '^[A-Za-z0-9 ._-]{1,20}$'),
  add column responsible_party text check (responsible_party in ('foundation', 'robots_for_all')),
  add constraint foundation_dpa_whole check (
    (dpa_signed_on is null) = (dpa_version is null)
    and (dpa_signed_on is null) = (responsible_party is null));

/** Record (or correct) the data-processing agreement: owners, once the licence is recorded. */
create function public.record_foundation_dpa(p_org uuid, p_signed_on date, p_version text,
  p_responsible text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records a foundation''s data-processing agreement'
      using errcode = '42501';
  end if;
  select jsonb_build_object('dpa_signed_on', dpa_signed_on, 'dpa_version', dpa_version,
           'responsible_party', responsible_party)
    into v_before from public.foundation_licences where organisation_id = p_org;
  if v_before is null then
    raise exception 'record the licence first' using errcode = '22023';
  end if;
  if p_signed_on is null or p_signed_on > current_date then
    raise exception 'the agreement''s signing date is today or earlier' using errcode = '22023';
  end if;
  if p_responsible is null or p_responsible not in ('foundation', 'robots_for_all') then
    raise exception 'choose who is the responsible party' using errcode = '22023';
  end if;
  update public.foundation_licences
     set dpa_signed_on = p_signed_on, dpa_version = btrim(p_version),
         responsible_party = p_responsible, updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.dpa_recorded', 'foundation:' || p_org, v_before,
    jsonb_build_object('dpa_signed_on', p_signed_on, 'dpa_version', btrim(p_version),
      'responsible_party', p_responsible), null);
end
$$;

/** The data terms of every foundation with a licence, for the back office (owners). */
create function public.foundation_data_terms_for_back_office()
returns table (organisation_id uuid, dpa_signed_on date, dpa_version text,
  responsible_party text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' data terms' using errcode = '42501';
  end if;
  return query
    select l.organisation_id, l.dpa_signed_on, l.dpa_version, l.responsible_party
      from public.foundation_licences l;
end
$$;

/**
 * The admin starts an export (FO-36): recorded in the audit log, with what it holds. Works while
 * the foundation is verified, also after its agreement ended; nothing while the foundations switch
 * is off.
 */
create function public.record_foundation_export(p_org uuid, p_lessons int, p_programmes int,
  p_reports int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.foundation_admin_check(p_org);
  if not public.legal_switch_on('foundations') then
    raise exception 'foundations are switched off' using errcode = '42501';
  end if;
  perform public.write_audit('foundation.exported', 'foundation:' || p_org, null,
    jsonb_build_object('lessons', greatest(p_lessons, 0), 'programmes', greatest(p_programmes, 0),
      'reports', greatest(p_reports, 0)), null);
end
$$;

revoke all on function public.record_foundation_dpa(uuid, date, text, text),
  public.foundation_data_terms_for_back_office(),
  public.record_foundation_export(uuid, int, int, int)
  from public, anon;
grant execute on function public.record_foundation_dpa(uuid, date, text, text),
  public.foundation_data_terms_for_back_office(),
  public.record_foundation_export(uuid, int, int, int)
  to authenticated;
