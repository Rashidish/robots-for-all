-- Live session recording LS-REC4b2a (spec docs/specs/live-sessions.md §4b, FR-32): recording
-- storage in the capacity view. When the media server says an egress ended, the session service
-- (`apps/live`) passes on the file's size from the webhook, kept on the file; a new telemetry
-- figure, `services.live_recording_bytes`, is the size of every recording file still stored,
-- recorded every five minutes with the others, so Capacity shows it against the quota an owner
-- sets (the recordings bucket's plan) and warns at 80% as usual.
--
-- Threat notes:
--   * Sizes only, never a key, a session or a person: the figure is one number for the platform.
--   * Only the session service (service role) records a size, as before for the end of an egress;
--     a size that isn't a whole number from 0 to 1 TB is kept as unknown, never refused, so an
--     odd webhook can't stop a recording becoming ready.
--   * A deleted file leaves the figure with its row (copies purged, recording gone).

alter table public.live_recording_files
  add column bytes bigint check (bytes is null or bytes between 0 and 1099511627776);

insert into public.telemetry_metrics (id, source, unit, about) values
  ('services.live_recording_bytes', 'services', 'bytes',
   'Live session recordings stored (quota: the recordings bucket''s plan)');

drop function public.live_recording_file_ended(text, boolean);

/** The media server says an egress ended (with the file's size); the recording is ready once
 *  all its files have. */
create function public.live_recording_file_ended(p_egress text, p_ok boolean,
  p_bytes bigint default null) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  update public.live_recording_files set ended_at = coalesce(ended_at, now()), ok = p_ok,
      stopped_at = coalesce(stopped_at, now()),
      bytes = case when p_bytes between 0 and 1099511627776 then p_bytes else bytes end
   where egress_id = p_egress
   returning recording_id into v_rec;
  if v_rec is null then return false; end if;
  update public.live_recordings r
     set status = case when exists (select 1 from public.live_recording_files f
                                     where f.recording_id = r.id and f.ok)
                       then 'ready' else 'failed' end
   where r.id = v_rec and r.stopped_at is not null and r.status = 'processing'
     and not exists (select 1 from public.live_recording_files f
                      where f.recording_id = r.id and f.ended_at is null);
  return true;
end
$$;
revoke all on function public.live_recording_file_ended(text, boolean, bigint)
  from public, anon, authenticated;
grant execute on function public.live_recording_file_ended(text, boolean, bigint) to service_role;

/** The figures from the database, as migration 0417 left them, plus recording storage. */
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
  select 'services.live_recording_bytes',
    coalesce((select sum(f.bytes) from public.live_recording_files f), 0)::numeric
$$;
