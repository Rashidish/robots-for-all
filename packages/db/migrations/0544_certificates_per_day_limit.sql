-- Modules MOD-g4bn (docs/specs/modules.md §5.8, Certificates): certificates per day per
-- organisation. Every badge a learner earns gets its verification code when it is awarded or
-- first printed (issue_certificate_code, FR-29, migration 0010), with no limit. It is now a limit
-- in the register, certificates.per_day, a quota per school or club over the day, set from
-- Modules → Limits for the platform, a kind of organisation or one organisation:
--   * between 0 and 10 000, default 10 000 (far above any school's day), so nothing changes
--     today;
--   * counted from the new badge certificate codes dated today (issued_on) for the learners of the
--     school or club (learner_school, migration 0049). Course, competition and parent badge
--     certificates are not a school's certificates and are never counted or refused;
--   * a learner with no school or club (a family's or a personal learner) is never limited
--     (CLAUDE.md §2.6: learners and families on their own are never limited);
--   * past it, a new code is refused in plain words; the badge itself is still awarded (the
--     certificate service makes the code when the certificate is first printed), and a
--     certificate that already has its code always prints again, so nothing is lost or deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('certificates.per_day', 'certificates', null, 'quota', 'count', 'organisation', 'day',
    'max', 10000, 0, 10000, false, array['platform', 'kind', 'organisation'],
    'issue_certificate_code (0010)');

create index certificate_codes_issued_on on public.certificate_codes (issued_on)
  where badge_award_id is not null;

/** Badge certificate codes dated today for the learners of one school or club (MOD-g4bn). */
create function public.organisation_certificates_today(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int
    from public.certificate_codes c
    join public.badge_awards a on a.id = c.badge_award_id
   where c.issued_on = current_date
     and exists (select 1 from public.learner_school(a.learner_id) ls
                  where ls.organisation_id = p_org)
$$;
revoke all on function public.organisation_certificates_today(uuid) from public, anon, authenticated;

/** Refuses a new badge certificate code past the school or club's day (MOD-g4bn). */
create function public.certificates_per_day_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_most int;
begin
  if new.badge_award_id is null then return new; end if;
  select ls.organisation_id into v_org
    from public.badge_awards a, public.learner_school(a.learner_id) ls
   where a.id = new.badge_award_id;
  if v_org is null then return new; end if;
  v_most := least(10000, greatest(0,
    public.module_limit_value('certificates.per_day', v_org)))::int;
  if public.organisation_certificates_today(v_org) >= v_most then
    raise exception 'certificates: your school or club has made its % new certificates for today; print this one tomorrow', v_most
      using errcode = 'P0001';
  end if;
  return new;
end
$$;
revoke all on function public.certificates_per_day_guard() from public, anon, authenticated;

create trigger certificates_per_day_guard before insert on public.certificate_codes
  for each row execute function public.certificates_per_day_guard();
