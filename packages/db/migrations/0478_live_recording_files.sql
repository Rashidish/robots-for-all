-- Live session recording LS-REC2a (spec docs/specs/live-sessions.md §4b, FR-26, FR-32; lawyer
-- review §3.17): the files a recording's egress writes. The live sessions service (apps/live)
-- starts the media server's egress of the tracks `live_recording_sources` names (migration 0474),
-- checked again by `recordedTracks`, and records each file here; the media server's webhooks
-- start new tracks (the coach starts sharing the screen) and close files when they end.
--
--   * One row per egress: a single track (`full`), or the small audio-and-screen file for
--     low-data replays (FR-32). Every key starts with `live-recordings/<recording id>/`.
--   * When a recording is deleted (its last copy past its time, migration 0474's purge), its
--     files' keys are queued for the storage to delete (`live_recording_storage_gone`); the
--     queue is read by the service role only.
--   * A recording is `ready` once it is stopped and every file has ended, `failed` when no file
--     ended well.
--
-- Threat notes:
--   * Only the service role reads or writes these (the session service, after it checked the
--     media server's signature or the person's record button); nobody signed in sees a key.
--   * A file can be added only to a recording still open and under that recording's prefix, so
--     a mistaken call can't point one recording at another's files.
--   * Everything stays behind the `live_recording` legal switch: no plan while it is off.

create table public.live_recording_files (
  id bigint generated always as identity primary key,
  recording_id uuid not null references public.live_recordings (id) on delete cascade,
  egress_id text not null unique check (egress_id ~ '^EG_[A-Za-z0-9]{1,40}$'),
  version text not null check (version in ('full', 'audio_screen')),
  /** The track's id on the media server (full files only). */
  track_sid text check (track_sid is null or track_sid ~ '^TR_[A-Za-z0-9]{1,40}$'),
  source text not null check (source in ('camera', 'microphone', 'screen_share',
    'screen_share_audio', 'audio_screen')),
  key text not null unique,
  started_at timestamptz not null default now(),
  stopped_at timestamptz,
  ended_at timestamptz,
  ok boolean,
  check ((version = 'full') = (track_sid is not null))
);
create unique index live_recording_files_track on public.live_recording_files (recording_id, track_sid)
  where track_sid is not null;
create unique index live_recording_files_audio_screen on public.live_recording_files (recording_id)
  where version = 'audio_screen';

/** Keys the storage still has to delete. */
create table public.live_recording_storage_gone (
  key text primary key,
  queued_at timestamptz not null default now()
);

alter table public.live_recording_files enable row level security;
alter table public.live_recording_storage_gone enable row level security;
revoke all on public.live_recording_files, public.live_recording_storage_gone
  from public, anon, authenticated;

/** A file that goes (with its recording) is queued for the storage. */
create function public.live_recording_file_gone() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.live_recording_storage_gone (key) values (old.key) on conflict do nothing;
  return old;
end
$$;
create trigger live_recording_file_gone after delete on public.live_recording_files
  for each row execute function public.live_recording_file_gone();

/**
 * What to record now in a session's room, found by session or by room (a webhook knows only the
 * room): its open recording, the sources, and what is already being recorded. Nothing when no
 * recording is open or the switch is off.
 */
create function public.live_recording_plan(p_session uuid, p_room text) returns table (
  session_id uuid, room text, recording_id uuid, sources jsonb, tracks text[],
  audio_screen boolean)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.room, r.id,
         coalesce((select jsonb_agg(jsonb_build_object('identity', x.identity, 'kind', x.kind))
                     from public.live_recording_sources(s.id) x), '[]'::jsonb),
         coalesce((select array_agg(f.track_sid) from public.live_recording_files f
                    where f.recording_id = r.id and f.track_sid is not null), '{}'),
         exists (select 1 from public.live_recording_files f
                  where f.recording_id = r.id and f.version = 'audio_screen')
    from public.live_sessions s
    join public.live_recordings r on r.session_id = s.id and r.stopped_at is null
   where (s.id = p_session or s.room = p_room)
     and public.legal_switch_on('live_recording')
$$;

/** Records a file an egress started (only for an open recording, under its prefix). */
create function public.live_recording_file_add(p_recording uuid, p_egress text, p_version text,
  p_track text, p_source text, p_key text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if not exists (select 1 from public.live_recordings r
                  where r.id = p_recording and r.stopped_at is null)
     or not public.legal_switch_on('live_recording') then
    raise exception 'live sessions: this recording isn''t open' using errcode = '42501';
  end if;
  if left(p_key, length('live-recordings/' || p_recording || '/'))
       <> 'live-recordings/' || p_recording || '/'
     or p_key !~ '^live-recordings/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,60}\.(webm|ogg|mp4)$' then
    raise exception 'live sessions: not this recording''s file' using errcode = '22023';
  end if;
  insert into public.live_recording_files (recording_id, egress_id, version, track_sid, source, key)
    values (p_recording, p_egress, p_version, p_track, p_source, p_key)
    on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end
$$;

/** The egresses to stop: files of a session's stopped recordings still running. */
create function public.live_recording_files_stop(p_session uuid) returns setof text
language sql security definer
set search_path = ''
as $$
  update public.live_recording_files f set stopped_at = now()
    from public.live_recordings r
   where r.id = f.recording_id and r.session_id = p_session and r.stopped_at is not null
     and f.stopped_at is null and f.ended_at is null
  returning f.egress_id
$$;

/** The media server says an egress ended; the recording is ready once all its files have. */
create function public.live_recording_file_ended(p_egress text, p_ok boolean) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  update public.live_recording_files set ended_at = coalesce(ended_at, now()), ok = p_ok,
      stopped_at = coalesce(stopped_at, now())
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

/** Takes up to p_limit keys for the storage to delete (they leave the queue). */
create function public.live_recording_storage_take(p_limit int) returns setof text
language sql security definer
set search_path = ''
as $$
  delete from public.live_recording_storage_gone g
   where g.key in (select x.key from public.live_recording_storage_gone x
                    order by x.queued_at limit greatest(1, least(p_limit, 1000)))
  returning g.key
$$;

revoke all on function public.live_recording_file_gone(),
  public.live_recording_plan(uuid, text),
  public.live_recording_file_add(uuid, text, text, text, text, text),
  public.live_recording_files_stop(uuid), public.live_recording_file_ended(text, boolean),
  public.live_recording_storage_take(int)
  from public, anon, authenticated;
grant execute on function public.live_recording_plan(uuid, text),
  public.live_recording_file_add(uuid, text, text, text, text, text),
  public.live_recording_files_stop(uuid), public.live_recording_file_ended(text, boolean),
  public.live_recording_storage_take(int)
  to service_role;
