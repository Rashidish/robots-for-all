-- Live session recording LS-REC4b2a (spec docs/specs/live-sessions.md §4b, FR-28, FR-32; lawyer
-- review §3.17): how big each recording's files are, and recording storage in the capacity view.
--
--   * `live_recording_files.bytes`: the size the media server gives when a file's egress ends
--     well (nothing for a file that failed, or a size that makes no sense). Files go with their
--     recording (migration 0478), so the sum is what the recordings bucket keeps.
--   * `live_recording_play` gives each file's size too, so a replay can say how much data it uses
--     before it starts (FR-32: the small audio-and-screen file first).
--   * A new capacity figure, `services.live_recordings_bytes`: the sum of the kept files' sizes,
--     recorded every five minutes with the other figures. Owners set its quota from the storage
--     plan on Capacity, like every other figure. A size only, never about a person.
--
-- Threat notes:
--   * Only the service role closes a file (after checking the media server's signature); nobody
--     signed in can set a size. A size above 1 TB is not believed.
--   * `live_recording_play` keeps every check of migration 0511 (switch, copy, who may open it,
--     a reason for safeguarding, the audit log); only its answer gains a column.

alter table public.live_recording_files
  add column bytes bigint check (bytes is null or bytes between 0 and 1000000000000);

drop function public.live_recording_file_ended(text, boolean);

/** The media server says an egress ended (with the file's size when it has one). */
create function public.live_recording_file_ended(p_egress text, p_ok boolean,
  p_bytes bigint default null) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  update public.live_recording_files set ended_at = coalesce(ended_at, now()), ok = p_ok,
      stopped_at = coalesce(stopped_at, now()),
      bytes = coalesce(bytes, case when p_ok and p_bytes between 0 and 1000000000000
                                   then p_bytes end)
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

drop function public.live_recording_play(uuid, text, text);

create function public.live_recording_play(p_recording uuid, p_use text, p_why text)
returns table (file_id bigint, version text, source text, key text, bytes bigint)
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.live_recordings;
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
begin
  if not public.legal_switch_on('live_recording') then
    raise exception 'live sessions: recording is off' using errcode = '42501';
  end if;
  select * into r from public.live_recordings where id = p_recording;
  if r.id is null or not exists (
       select 1 from public.live_recording_copies c
        where c.recording_id = r.id and c.use = p_use and c.deleted_at is null)
     or not public.live_recording_may_open(r, p_use) then
    raise exception 'live sessions: no such recording for you' using errcode = '42501';
  end if;
  if p_use = 'safeguarding' and (v_why is null or char_length(v_why) not between 3 and 500) then
    raise exception 'live sessions: say why, in 3 to 500 characters' using errcode = '22023';
  end if;
  perform public.write_audit('live.recording_played', 'live_recording:' || r.id, null,
    jsonb_build_object('use', p_use, 'why', left(v_why, 500)), null);
  return query
    select f.id, f.version, f.source, f.key, f.bytes
      from public.live_recording_files f
     where f.recording_id = r.id and f.ended_at is not null and f.ok is true
     order by (f.version = 'audio_screen') desc, f.id;
end
$$;

revoke all on function public.live_recording_play(uuid, text, text) from public, anon;
grant execute on function public.live_recording_play(uuid, text, text) to authenticated;

insert into public.telemetry_metrics (id, source, unit, about) values
  ('services.live_recordings_bytes', 'services', 'bytes',
   'Live session recordings kept in storage (quota: the recordings storage plan)');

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
  select 'services.live_recordings_bytes',
    coalesce((select sum(f.bytes) from public.live_recording_files f), 0)::numeric
$$;
