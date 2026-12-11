-- Foundations FO-g3 (FO-33, FO-35): monthly performance reports and the comparison across
-- foundations.
--   * On the 1st (the notify service's job asks every run; making is idempotent), each foundation
--     whose licence was in force during the previous month gets that month's performance report,
--     kept here (counts only, the same numbers as the report on demand, FO-32).
--   * Every admin of the foundation gets it in the Foundation console's Monthly reports (the
--     in-app copy, marked new until opened) and by email through the notify service, with a link to
--     the console, where the PDF is made on our domain.
--   * The back office sees every report, can resend one, or make one for any foundation and month,
--     and compares foundations side by side (counts only, FO-35).
-- Nothing is made or sent while the foundations legal switch is off.

create table public.foundation_monthly_reports (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  report jsonb not null,
  made_at timestamptz not null default now(),
  -- Null when the monthly job made it; the owner's id when made from the back office.
  made_by uuid references auth.users (id) on delete set null,
  unique (organisation_id, month)
);
alter table public.foundation_monthly_reports enable row level security;
revoke all on public.foundation_monthly_reports from public, anon, authenticated;

/** One email per admin per sending; a resend queues new rows. */
create table public.foundation_report_mails (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.foundation_monthly_reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  queued_at timestamptz not null default now(),
  sent_at timestamptz
);
create index foundation_report_mails_due on public.foundation_report_mails (queued_at)
  where sent_at is null;
alter table public.foundation_report_mails enable row level security;
revoke all on public.foundation_report_mails from public, anon, authenticated;

/** Which admin has opened which report (the console marks the others new). */
create table public.foundation_report_reads (
  report_id uuid not null references public.foundation_monthly_reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
alter table public.foundation_report_reads enable row level security;
revoke all on public.foundation_report_reads from public, anon, authenticated;

/** Was the foundation's licence in force at some point in the month starting p_month? */
create function public.foundation_licence_in_month(p_org uuid, p_month date) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.foundation_licences l
     where l.organisation_id = p_org
       and l.starts_on < (p_month + interval '1 month')::date
       and (l.ends_on is null or l.ends_on >= p_month))
$$;

/** Make (or make again) one month's report and queue an email for each admin. No checks. */
create function public.foundation_monthly_make_one(p_org uuid, p_month date, p_by uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_report jsonb := public.foundation_performance_for(p_org, p_month,
    (p_month + interval '1 month' - interval '1 day')::date, null, null);
begin
  insert into public.foundation_monthly_reports (organisation_id, month, report, made_by)
  values (p_org, p_month, v_report, p_by)
  on conflict (organisation_id, month)
    do update set report = excluded.report, made_at = now(), made_by = excluded.made_by
  returning id into v_id;
  -- Made again: the admins see it as new.
  delete from public.foundation_report_reads where report_id = v_id;
  insert into public.foundation_report_mails (report_id, user_id)
  select v_id, s.user_id from public.organisation_staff s
   where s.organisation_id = p_org and s.role::text = 'admin';
  return v_id;
end
$$;

/**
 * The monthly job (the notify service calls it every run): from the 1st, the previous month's
 * report for every verified foundation whose licence was in force in it. Returns how many it made.
 * Service role only.
 */
create function public.foundation_monthly_make(p_now timestamptz default now()) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := (date_trunc('month', p_now at time zone 'Africa/Johannesburg')
    - interval '1 month')::date;
  v_org uuid;
  v_n int := 0;
begin
  if not public.legal_switch_on('foundations') then
    return 0;
  end if;
  for v_org in
    select o.id from public.organisations o
     where o.kind::text = 'foundation' and o.verified_at is not null
       and public.foundation_licence_in_month(o.id, v_month)
       and not exists (select 1 from public.foundation_monthly_reports r
                        where r.organisation_id = o.id and r.month = v_month)
  loop
    perform public.foundation_monthly_make_one(v_org, v_month, null);
    perform public.write_audit('foundation.monthly_report_made', 'foundation:' || v_org, null,
      jsonb_build_object('month', v_month), null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;

/** The emails to send: the admin's address, the foundation and the month. Service role only. */
create function public.foundation_report_mail_due()
returns table (id uuid, email text, foundation text, month date)
language sql stable security definer
set search_path = ''
as $$
  select m.id, u.email::text, o.name, r.month
    from public.foundation_report_mails m
    join public.foundation_monthly_reports r on r.id = m.report_id
    join public.organisations o on o.id = r.organisation_id
    join auth.users u on u.id = m.user_id
    -- Only someone who is still an admin there.
    join public.organisation_staff s on s.organisation_id = r.organisation_id
     and s.user_id = m.user_id and s.role::text = 'admin'
   where m.sent_at is null and u.email is not null and public.legal_switch_on('foundations')
   order by m.queued_at
   limit 50
$$;

/** The notify service reports an email sent. Service role only. */
create function public.foundation_report_mail_sent(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.foundation_report_mails set sent_at = now() where id = p_id and sent_at is null
$$;

/** The console's Monthly reports (the in-app copy): the foundation's admin. Newest first. */
create function public.my_foundation_monthly_reports(p_org uuid)
returns table (id uuid, month date, made_at timestamptz, report jsonb, new boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_admin_check(p_org);
  if not public.legal_switch_on('foundations') then
    return;
  end if;
  return query
    select r.id, r.month, r.made_at, r.report,
           not exists (select 1 from public.foundation_report_reads x
                        where x.report_id = r.id and x.user_id = public.current_adult())
      from public.foundation_monthly_reports r
     where r.organisation_id = p_org
     order by r.month desc
     limit 24;
end
$$;

/** The admin opened a monthly report. */
create function public.read_foundation_monthly_report(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organisation_id into v_org from public.foundation_monthly_reports where id = p_id;
  if v_org is null then
    raise exception 'no such report' using errcode = 'P0002';
  end if;
  perform public.foundation_admin_check(v_org);
  insert into public.foundation_report_reads (report_id, user_id)
  values (p_id, public.current_adult())
  on conflict do nothing;
end
$$;

/** Every foundation's monthly reports, for the back office (owners). */
create function public.foundation_monthly_reports_for_back_office()
returns table (id uuid, organisation_id uuid, foundation text, month date, made_at timestamptz,
  made_by_owner boolean, report jsonb, mails int, mails_sent int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' monthly reports' using errcode = '42501';
  end if;
  return query
    select r.id, r.organisation_id, o.name, r.month, r.made_at, r.made_by is not null, r.report,
           (select count(*)::int from public.foundation_report_mails m where m.report_id = r.id),
           (select count(*)::int from public.foundation_report_mails m
             where m.report_id = r.id and m.sent_at is not null)
      from public.foundation_monthly_reports r
      join public.organisations o on o.id = r.organisation_id
     order by r.month desc, o.name
     limit 200;
end
$$;

/** Make (or make again) a foundation's report for a month, and send it: owners (FO-33). */
create function public.make_foundation_monthly_report(p_org uuid, p_month date) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner makes a foundation''s monthly report' using errcode = '42501';
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'not a foundation' using errcode = '22023';
  end if;
  if v_month >= date_trunc('month', now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'a monthly report is made once the month is over' using errcode = '22023';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundations are switched off' using errcode = '42501';
  end if;
  v_id := public.foundation_monthly_make_one(p_org, v_month, auth.uid());
  perform public.write_audit('foundation.monthly_report_made', 'foundation:' || p_org, null,
    jsonb_build_object('month', v_month, 'by_owner', true), null);
  return v_id;
end
$$;

/** Send a monthly report to the foundation's admins again: owners. */
create function public.resend_foundation_monthly_report(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_n int;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner resends a foundation''s monthly report' using errcode = '42501';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundations are switched off' using errcode = '42501';
  end if;
  select organisation_id into v_org from public.foundation_monthly_reports where id = p_id;
  if v_org is null then
    raise exception 'no such report' using errcode = 'P0002';
  end if;
  insert into public.foundation_report_mails (report_id, user_id)
  select p_id, s.user_id from public.organisation_staff s
   where s.organisation_id = v_org and s.role::text = 'admin';
  get diagnostics v_n = row_count;
  perform public.write_audit('foundation.monthly_report_resent', 'foundation:' || v_org, null,
    jsonb_build_object('report', p_id, 'admins', v_n), null);
  return v_n;
end
$$;

/**
 * Foundations side by side for a period (FO-35): counts only, learner counts of 1 to 9 empty, as
 * in each foundation's own report. Owners.
 */
create function public.foundation_comparison(p_from date, p_to date)
returns table (organisation_id uuid, foundation text, centres int, classes bigint,
  learners bigint, active bigint, badges bigint, certificates bigint, facilitators bigint,
  lessons_taught bigint, own_lessons_published bigint, own_lessons_done bigint, drafts bigint,
  kits_received bigint)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner compares foundations' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'choose a period of at most 400 days' using errcode = '22023';
  end if;
  perform public.write_audit('foundation.comparison_run', 'foundations', null,
    jsonb_build_object('from', p_from, 'to', p_to), null);
  return query
    select o.id, o.name,
           (select count(*)::int from public.foundation_centres c where c.organisation_id = o.id),
           (r->'totals'->>'classes')::bigint, (r->'totals'->>'learners')::bigint,
           (r->'totals'->>'active')::bigint, (r->'learning'->>'badges')::bigint,
           (r->'learning'->>'certificates')::bigint,
           (r->'facilitators'->>'facilitators')::bigint,
           (r->'facilitators'->>'lessons_taught')::bigint,
           (r->'own_lessons'->>'published')::bigint, (r->'own_lessons'->>'times_done')::bigint,
           (r->'ai_drafting'->>'drafts')::bigint, (r->'kits'->>'received')::bigint
      from public.organisations o
      cross join lateral public.foundation_performance_for(o.id, p_from, p_to, null, null) r
     where o.kind::text = 'foundation' and o.verified_at is not null
     order by o.name;
end
$$;

revoke all on function public.foundation_licence_in_month(uuid, date),
  public.foundation_monthly_make_one(uuid, date, uuid),
  public.foundation_monthly_make(timestamptz), public.foundation_report_mail_due(),
  public.foundation_report_mail_sent(uuid), public.my_foundation_monthly_reports(uuid),
  public.read_foundation_monthly_report(uuid),
  public.foundation_monthly_reports_for_back_office(),
  public.make_foundation_monthly_report(uuid, date),
  public.resend_foundation_monthly_report(uuid), public.foundation_comparison(date, date)
  from public, anon;
revoke all on function public.foundation_licence_in_month(uuid, date),
  public.foundation_monthly_make_one(uuid, date, uuid),
  public.foundation_monthly_make(timestamptz), public.foundation_report_mail_due(),
  public.foundation_report_mail_sent(uuid) from authenticated;
grant execute on function public.foundation_monthly_make(timestamptz),
  public.foundation_report_mail_due(), public.foundation_report_mail_sent(uuid) to service_role;
grant execute on function public.my_foundation_monthly_reports(uuid),
  public.read_foundation_monthly_report(uuid),
  public.foundation_monthly_reports_for_back_office(),
  public.make_foundation_monthly_report(uuid, date),
  public.resend_foundation_monthly_report(uuid), public.foundation_comparison(date, date)
  to authenticated;
