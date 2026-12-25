-- Live session recording LS-REC2a (spec docs/specs/live-sessions.md §4b, FR-26, FR-32): the media
-- server's egress of the coach's tracks. The live sessions service (apps/live) asks which tracks a
-- recording may hold (`live_recording_target`, the sources of migration 0465 with the room),
-- checks them again (packages/live recordedTracks), starts one track egress per allowed track and
-- one small audio-and-screen version, and records each here with its storage key. When the
-- media server says an egress has ended, its size is kept; a recording whose egresses have all
-- ended is ready (or failed when none worked).
--
--   * Storage keys outlive the recording row: when the daily purge deletes a recording with no
--     copy left (migration 0465), its media rows stay, without a recording, until the service has
--     deleted their files from our bucket (`live_recording_media_gone`, then `_removed`, which
--     deletes the rows).
--   * Everything is for the service role only: nobody signed in reads storage keys or egress ids.
--
-- Threat notes:
--   * A track egress is accepted only while its recording is open, so a late webhook can't add
--     media to a stopped recording; the service stops any egress the database refused.
--   * The media rows hold no names, only the media server's ids and our own keys.

create table public.live_recording_media (
  egress_id text primary key check (egress_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  /** Null once the recording itself is gone (purged): the files are still to delete. */
  recording_id uuid references public.live_recordings (id) on delete set null,
  kind text not null check (kind in ('track', 'audio_screen')),
  /** The media server's track id (a track egress) or the screen's (audio and screen), if any. */
  track_sid text check (track_sid is null or track_sid ~ '^[A-Za-z0-9_-]{1,64}$'),
  /** The coach's microphone, for the audio-and-screen version. */
  audio_sid text check (audio_sid is null or audio_sid ~ '^[A-Za-z0-9_-]{1,64}$'),
  storage_key text not null unique check (storage_key ~ '^live/[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,96}$'),
  /** `stopping`: the service asked the media server to stop it; its end is still to come. */
  status text not null default 'active'
    check (status in ('active', 'stopping', 'complete', 'failed')),
  bytes bigint check (bytes is null or bytes >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index live_recording_media_recording on public.live_recording_media (recording_id);
-- One egress per track, and one audio-and-screen version, running at a time per recording.
create unique index live_recording_media_one_track on public.live_recording_media
  (recording_id, track_sid) where kind = 'track' and status = 'active';
create unique index live_recording_media_one_version on public.live_recording_media
  (recording_id) where kind = 'audio_screen' and status = 'active';

alter table public.live_recording_media enable row level security;
revoke all on public.live_recording_media from public, anon, authenticated;

/**
 * What the service records in a room (FR-26): the open recording, the room and the sources of
 * migration 0465 (the host and the host's phone cameras). By session (the record button) or by
 * room (the media server's webhooks). No rows when nothing is being recorded.
 */
create function public.live_recording_target(p_session uuid, p_room text) returns table (
  recording uuid, session uuid, room text, identity text, kind text)
language sql stable security definer
set search_path = ''
as $$
  select r.id, s.id, s.room, src.identity, src.kind
    from public.live_sessions s
    join public.live_recordings r on r.session_id = s.id and r.stopped_at is null
    cross join lateral public.live_recording_sources(s.id) src
   where (p_session is not null and s.id = p_session)
      or (p_session is null and p_room is not null and s.room = p_room)
$$;

/** The egresses of a session's recordings still running, for the service to stop or dedupe. */
create function public.live_recording_media_active(p_session uuid, p_room text) returns table (
  egress_id text, recording uuid, recording_open boolean, kind text, track_sid text,
  audio_sid text, room text)
language sql stable security definer
set search_path = ''
as $$
  select m.egress_id, r.id, r.stopped_at is null, m.kind, m.track_sid, m.audio_sid, s.room
    from public.live_sessions s
    join public.live_recordings r on r.session_id = s.id
    join public.live_recording_media m on m.recording_id = r.id and m.status = 'active'
   where (p_session is not null and s.id = p_session)
      or (p_session is null and p_room is not null and s.room = p_room)
$$;

/**
 * An egress the service started. Refused (false) when the recording has stopped since, so the
 * service stops that egress again.
 */
create function public.live_recording_media_add(p_recording uuid, p_egress text, p_kind text,
  p_track text, p_audio text, p_key text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.live_recordings r
                  where r.id = p_recording and r.stopped_at is null) then
    return false;
  end if;
  -- Two webhooks at once may both start the same egress: the second one is refused.
  insert into public.live_recording_media (egress_id, recording_id, kind, track_sid, audio_sid,
      storage_key)
    values (p_egress, p_recording, p_kind, p_track, p_audio, p_key);
  return true;
exception when unique_violation then
  return false;
end
$$;

/** A recording that has stopped and has no egress running is ready, or failed when none worked. */
create function public.live_recording_settle(p_recording uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.live_recordings r
     set status = case when exists (select 1 from public.live_recording_media m
                                     where m.recording_id = r.id and m.status = 'complete')
                       then 'ready' else 'failed' end
   where r.id = p_recording and r.stopped_at is not null and r.status = 'processing'
     and not exists (select 1 from public.live_recording_media m
                      where m.recording_id = r.id and m.status in ('active', 'stopping'))
$$;

/** The service asked the media server to stop this egress; a new one may take its place. */
create function public.live_recording_media_stopping(p_egress text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.live_recording_media set status = 'stopping'
   where egress_id = p_egress and status = 'active';
  return found;
end
$$;

/** The media server says an egress ended (its webhook): complete with its size, or failed. */
create function public.live_recording_media_done(p_egress text, p_ok boolean, p_bytes bigint)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  update public.live_recording_media
     set status = case when p_ok then 'complete' else 'failed' end,
         bytes = case when p_ok then greatest(coalesce(p_bytes, 0), 0) else null end,
         ended_at = now()
   where egress_id = p_egress and status in ('active', 'stopping')
   returning recording_id into v_rec;
  if v_rec is null then return false; end if;
  perform public.live_recording_settle(v_rec);
  return true;
end
$$;

/**
 * The hourly tidy-up: an egress the media server never reported within 6 hours has failed, and
 * stopped recordings are settled (one that never got any media fails after an hour).
 */
create function public.live_recording_media_tidy() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  n int;
  r record;
begin
  update public.live_recording_media set status = 'failed', ended_at = now()
   where status in ('active', 'stopping') and started_at < now() - interval '6 hours';
  get diagnostics n = row_count;
  for r in select x.id from public.live_recordings x
            where x.status = 'processing' and x.stopped_at < now() - interval '1 hour' loop
    perform public.live_recording_settle(r.id);
  end loop;
  return n;
end
$$;

/**
 * Files to delete from our bucket: media of a recording that is gone (purged) or that has no copy
 * left in its time. At most 500 at a time; the service deletes them, then says so.
 */
create function public.live_recording_media_gone() returns table (storage_key text)
language sql stable security definer
set search_path = ''
as $$
  select m.storage_key from public.live_recording_media m
   where m.status in ('complete', 'failed')
     and (m.recording_id is null
          or not exists (select 1 from public.live_recording_copies c
                         where c.recording_id = m.recording_id and c.deleted_at is null)
             and exists (select 1 from public.live_recordings r
                          where r.id = m.recording_id and r.stopped_at is not null))
   order by m.started_at
   limit 500
$$;

/** The service deleted these files; the rows go. */
create function public.live_recording_media_removed(p_keys text[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  delete from public.live_recording_media
   where storage_key = any (coalesce(p_keys, '{}')) and status in ('complete', 'failed');
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.live_recording_target(uuid, text),
  public.live_recording_media_active(uuid, text),
  public.live_recording_media_add(uuid, text, text, text, text, text),
  public.live_recording_settle(uuid), public.live_recording_media_stopping(text),
  public.live_recording_media_done(text, boolean, bigint),
  public.live_recording_media_tidy(), public.live_recording_media_gone(),
  public.live_recording_media_removed(text[])
  from public, anon, authenticated;
grant execute on function public.live_recording_target(uuid, text),
  public.live_recording_media_active(uuid, text),
  public.live_recording_media_add(uuid, text, text, text, text, text),
  public.live_recording_media_stopping(text),
  public.live_recording_media_done(text, boolean, bigint), public.live_recording_media_tidy(),
  public.live_recording_media_gone(), public.live_recording_media_removed(text[])
  to service_role;
