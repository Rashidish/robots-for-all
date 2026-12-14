-- Resilience and security RS-g4a (docs/specs/resilience-security.md RS-27, RS-28): Cloudflare's
-- alert emails, received by the notify Worker's email handler on alerts.robotsforall.org.za, are
-- recorded here and become telemetry alerts, so they reach the owners as RS-23 (grouped, quiet
-- hours for warnings, escalation for critical). An email is data: only the sender's domain and
-- its subject line (links removed, at most 200 characters) are kept, 90 days; its body never.
--
-- Three figures count the last hour's emails by kind, so an alert clears once they stop:
--   intake.critical      a security signal: any is critical;
--   intake.warning       a warning at 1, critical at 10 (owners may change the marks);
--   intake.unrecognised  the same: an email we can't read is never silently dropped (RS-28).

alter table public.telemetry_metrics drop constraint telemetry_metrics_source_check;
alter table public.telemetry_metrics add constraint telemetry_metrics_source_check
  check (source in ('cloudflare', 'supabase', 'services', 'security', 'intake'));

insert into public.telemetry_metrics (id, source, unit, about, quota, warning_pct, critical_pct, security)
values
  ('intake.critical', 'intake', 'count', 'Critical alert emails from Cloudflare in the last hour', null, 80, 100, true),
  ('intake.warning', 'intake', 'count', 'Warning emails from Cloudflare in the last hour', 1, 100, 1000, false),
  ('intake.unrecognised', 'intake', 'count', 'Alert emails we could not read, in the last hour', 1, 100, 1000, false);

create table public.alert_intake (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('critical', 'warning', 'unrecognised')),
  sender_domain text not null check (sender_domain ~ '^[a-z0-9.-]{3,100}$'),
  subject text not null check (char_length(subject) between 1 and 200)
);
create index alert_intake_at on public.alert_intake (at desc);
alter table public.alert_intake enable row level security;
revoke all on public.alert_intake from public, anon, authenticated;

/** One alert email, already checked by the Worker (DKIM and SPF). Service only. */
create function public.intake_alert(p_kind text, p_sender_domain text, p_subject text,
                                    p_now timestamptz default now())
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_subject text := left(btrim(regexp_replace(coalesce(p_subject, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 200);
  v_count numeric;
begin
  if p_kind not in ('critical', 'warning', 'unrecognised') then
    raise exception 'no such kind' using errcode = '22023';
  end if;
  if v_subject = '' then v_subject := '(no subject)'; end if;
  insert into public.alert_intake (at, kind, sender_domain, subject)
    values (p_now, p_kind, lower(p_sender_domain), v_subject);
  select count(*) into v_count from public.alert_intake
   where kind = p_kind and at > p_now - interval '1 hour' and at <= p_now;
  return public.record_reading('intake.' || p_kind, v_count, p_now);
end
$$;

/** Figures the database can give about itself, now with the last hour's alert emails. */
create or replace function public.telemetry_db_figures()
returns table (metric text, value numeric)
language sql stable security definer
set search_path = ''
as $$
  select 'supabase.db_size', pg_catalog.pg_database_size(pg_catalog.current_database())::numeric
  union all
  select 'supabase.connections', count(*)::numeric from pg_catalog.pg_stat_activity
   where datname = pg_catalog.current_database()
  union all
  select 'security.new_admin_role', count(*)::numeric from public.audit_log
   where action in ('role.grant', 'role.bootstrap') and at > now() - interval '1 hour'
  union all
  select 'security.bulk_reads', count(*)::numeric from (
    select a.user_id from public.audit_log a
     where a.action = any (public.bulk_read_actions()) and a.at > now() - interval '1 hour'
     group by a.user_id having count(*) > 10
  ) heavy
  union all
  select 'intake.' || k.kind, count(i.id)::numeric
    from (values ('critical'), ('warning'), ('unrecognised')) k (kind)
    left join public.alert_intake i on i.kind = k.kind and i.at > now() - interval '1 hour'
   group by k.kind
$$;

/** Readings, cleared alerts and alert emails older than 90 days go (RS-26). */
create or replace function public.telemetry_prune() returns void
language sql security definer
set search_path = ''
as $$
  delete from public.telemetry_readings where at < now() - interval '90 days';
  delete from public.telemetry_alerts where cleared_at < now() - interval '90 days';
  delete from public.alert_intake where at < now() - interval '90 days';
$$;

/** The alert emails of the last days, for Capacity. Owners. */
create function public.alert_intake_list(p_days int default 90)
returns table (at timestamptz, kind text, sender_domain text, subject text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select i.at, i.kind, i.sender_domain, i.subject from public.alert_intake i
     where i.at > now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 90))
     order by i.at desc
     limit 200;
end
$$;

revoke all on function public.intake_alert(text, text, text, timestamptz),
  public.alert_intake_list(int) from public, anon;
revoke all on function public.intake_alert(text, text, text, timestamptz) from authenticated;
grant execute on function public.intake_alert(text, text, text, timestamptz) to service_role;
grant execute on function public.alert_intake_list(int) to authenticated;
