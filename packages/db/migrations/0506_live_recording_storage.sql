-- Live session recording LS-REC4b2a (spec docs/specs/live-sessions.md §4b, FR-32; lawyer review
-- §3.17): each recording file's size, kept when its egress ends, and recording storage as a
-- figure in the capacity view (resilience-security RS-5, migration 0196).
--
--   * The session service sets a file's size from the media server's signed `egress_ended`
--     webhook when it carries one, and its hourly clean-up asks the recordings bucket for the size
--     of any finished file still without one (the bucket is the truth).
--   * `services.recording_storage` (bytes): the sizes of every recording file still kept. An
--     owner sets its quota on Capacity with a reason, like every other figure; Capacity warns at
--     80% as usual. A number about the platform only, nothing about a person or a session.
--
-- Threat notes:
--   * Only the service role sets a size or reads the files without one (keys stay with the
--     session service, as in migration 0478); a size can only be set on a file that has ended.

alter table public.live_recording_files
  add column bytes bigint check (bytes is null or bytes >= 0);

/** A finished file's size in bytes (the webhook's or the bucket's). False for an unknown egress. */
create function public.live_recording_file_size(p_egress text, p_bytes bigint) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if p_bytes is null or p_bytes < 0 then
    raise exception 'live sessions: a size is 0 bytes or more' using errcode = '22023';
  end if;
  update public.live_recording_files set bytes = p_bytes
   where egress_id = p_egress and ended_at is not null;
  get diagnostics n = row_count;
  return n = 1;
end
$$;

/** Up to p_limit finished files whose size isn't known yet, for the bucket to measure. */
create function public.live_recording_files_unsized(p_limit int)
returns table (egress_id text, key text)
language sql stable security definer
set search_path = ''
as $$
  select f.egress_id, f.key from public.live_recording_files f
   where f.ended_at is not null and f.ok is true and f.bytes is null
   order by f.ended_at
   limit greatest(1, least(p_limit, 500))
$$;

/** Bytes kept for recordings now (the capacity view's figure). */
create function public.live_recording_storage_bytes() returns numeric
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(f.bytes), 0)::numeric from public.live_recording_files f
$$;

revoke all on function public.live_recording_file_size(text, bigint),
  public.live_recording_files_unsized(int), public.live_recording_storage_bytes()
  from public, anon, authenticated;
grant execute on function public.live_recording_file_size(text, bigint),
  public.live_recording_files_unsized(int)
  to service_role;

insert into public.telemetry_metrics (id, source, unit, about) values
  ('services.recording_storage', 'services', 'bytes',
   'Live session recordings kept (every file, every copy''s recording)');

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
  select 'supabase.auth_events', public.telemetry_auth_events()
  union all
  select 'security.new_admin_role', count(*)::numeric from public.audit_log
   where action in ('role.grant', 'role.bootstrap') and at > now() - interval '1 hour'
  union all
  select 'security.admin_new_country', count(*)::numeric from public.audit_log
   where action = 'auth.new_country' and at > now() - interval '1 hour'
  union all
  select 'security.learner_sign_in_failures', public.learner_sign_in_failures_last_hour()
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
  union all
  select 'services.queue_length',
    (select count(*) from public.parent_deliveries where status = 'queued')::numeric
    + (select count(*) from public.foundation_report_mails where sent_at is null)::numeric
  union all
  select 'services.ai_spend',
    coalesce((select m.spend_cents from public.helper_month m
               where m.month = date_trunc('month', public.helper_today())::date), 0)::numeric / 100
  union all
  select 'services.message_spend',
    coalesce((select sum(c.spend_cents) from public.channel_month() c), 0)::numeric / 100
  union all
  select 'services.live_learners', public.live_booked(now(), now())::numeric
  union all
  select 'services.recording_storage', public.live_recording_storage_bytes()
$$;
