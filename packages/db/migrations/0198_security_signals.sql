-- Resilience and security RS-b2a (docs/specs/resilience-security.md RS-18, RS-22): the
-- database's own security signals, recorded every five minutes by the notify Worker's run, so
-- they raise alerts without waiting for the telemetry job's Cloudflare and Supabase tokens
-- (RS-g2). Counts only, never who: a signal opens a critical alert, and the owner reads the
-- audit log for the details.
--
-- security.new_admin_role: back-office roles granted in the last hour (as in 0196).
-- security.bulk_reads: people who in the last hour made more than 10 exports, downloads or name
-- views (the audit log's actions below), the unusual pattern RS-18 watches for. A teacher's
-- normal day is a handful.

/** The audit log is read by time every five minutes: an index keeps that cheap. */
create index if not exists audit_log_at on public.audit_log (at desc);

/** Audit actions that read many people's data at once (RS-18). */
create function public.bulk_read_actions() returns text[]
language sql immutable
set search_path = ''
as $$
  select array[
    'assessment.archive_downloaded',
    'competitions.export',
    'competitions.sponsor_report',
    'courses.sace_export',
    'events.guest_names_opened',
    'foundation.exported',
    'foundation.report_run'
  ]
$$;

/** Figures the database can give about itself (the telemetry job adds them to its readings). */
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
$$;

alter table public.telemetry_heartbeats drop constraint telemetry_heartbeats_job_check;
alter table public.telemetry_heartbeats
  add constraint telemetry_heartbeats_job_check check (job in ('telemetry', 'alerts', 'database'));

/**
 * The database's figures as readings, with the 'database' heartbeat (RS-25), and what is over 90
 * days old pruned (RS-26; a few thousand rows, so every run is cheap). Service only: the notify
 * Worker calls it on every run. Returns how many readings were recorded.
 */
create function public.telemetry_record_db(p_now timestamptz default now()) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  f record;
  n int := 0;
begin
  for f in select * from public.telemetry_db_figures() loop
    perform public.record_reading(f.metric, f.value, p_now);
    n := n + 1;
  end loop;
  perform public.telemetry_prune();
  perform public.telemetry_heartbeat('database', p_now);
  return n;
end
$$;

revoke all on function public.bulk_read_actions(), public.telemetry_record_db(timestamptz)
  from public, anon, authenticated;
grant execute on function public.telemetry_record_db(timestamptz) to service_role;
