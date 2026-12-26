-- Live session recording LS-REC4b2a (spec docs/specs/live-sessions.md §4b, FR-28, FR-32): how
-- much the recordings take, in the capacity view.
--
--   * Each file keeps its size in bytes: the media server gives it when the egress ends, and the
--     session service's hourly clean-up asks the recordings bucket for any size still missing.
--   * A new capacity figure, `services.live_recording_bytes`: the bytes of every recording file
--     the bucket still holds (a deleted recording's files leave with it). The owner sets its quota
--     on Capacity from the storage plan, like every other figure; Capacity warns at 80%.
--   * Plays from the back office use `live_recording_play` (migration 0505), audited like any
--     other play; nothing changes there.
--
-- Threat notes: sizes are about files, never about a person; only the session service (service
-- role) writes them. The figure is one platform total.

alter table public.live_recording_files
  add column bytes bigint check (bytes is null or bytes >= 0);

drop function public.live_recording_file_ended(text, boolean);

/** The media server says an egress ended (with the file's size when it gives one). */
create function public.live_recording_file_ended(p_egress text, p_ok boolean,
  p_bytes bigint default null) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  update public.live_recording_files set ended_at = coalesce(ended_at, now()), ok = p_ok,
      stopped_at = coalesce(stopped_at, now()),
      bytes = coalesce(case when p_bytes >= 0 then p_bytes end, bytes)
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

/** Finished files whose size is not known yet (the clean-up asks the bucket). */
create function public.live_recording_files_unsized(p_limit int) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select f.key from public.live_recording_files f
   where f.ended_at is not null and f.ok is true and f.bytes is null
   order by f.id limit greatest(1, least(p_limit, 500))
$$;

/** Sizes from the bucket: {key, bytes} pairs; a key that isn't a file here is ignored. */
create function public.live_recording_files_sized(p_sizes jsonb) returns int
language sql security definer
set search_path = ''
as $$
  with given as (
    select s->>'key' as key, (s->>'bytes')::bigint as bytes
      from jsonb_array_elements(case when jsonb_typeof(p_sizes) = 'array' then p_sizes
                                     else '[]'::jsonb end) s
     where jsonb_typeof(s->'bytes') = 'number' and (s->>'bytes')::numeric >= 0
     limit 500
  ), done as (
    update public.live_recording_files f set bytes = g.bytes
      from given g where f.key = g.key and f.bytes is null
    returning f.id
  )
  select count(*)::int from done
$$;

revoke all on function public.live_recording_file_ended(text, boolean, bigint),
  public.live_recording_files_unsized(int), public.live_recording_files_sized(jsonb)
  from public, anon, authenticated;
grant execute on function public.live_recording_file_ended(text, boolean, bigint),
  public.live_recording_files_unsized(int), public.live_recording_files_sized(jsonb)
  to service_role;

insert into public.telemetry_metrics (id, source, unit, about) values
  ('services.live_recording_bytes', 'services', 'bytes',
   'Live session recordings in the recordings bucket (quota: the storage plan)');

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
