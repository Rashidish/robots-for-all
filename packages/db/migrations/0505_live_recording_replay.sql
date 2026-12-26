-- Live session recording LS-REC4b1 (spec docs/specs/live-sessions.md §4b, FR-28, FR-32; lawyer
-- review §3.17): replay from our own domain. Someone who may open a copy of a recording (the
-- recording's use rules, migration 0474) asks to play it; the session service (`apps/live`, the
-- only holder of the recordings bucket) gets the recording's finished files from here and turns
-- each into a short-lived link on /live/api/replay/.
--
--   * The audio-and-screen file comes first (FR-32: low data), then the coach's full tracks.
--   * Only files whose egress ended well are given: a file still being written or one that failed
--     is never offered.
--   * Every play is written to the audit log with its use, and for safeguarding with the reason
--     (FR-28: every view and download is audited), like `live_recording_open`.
--
-- Threat notes:
--   * The same checks as opening a copy: the legal switch on, a copy for that use not deleted,
--     and the caller allowed for that use (safeguarding team, the organisation's staff or its
--     coach, or Robots For All's owners and content editors). Anyone else gets an error.
--   * `live_recording_may_open` now answers false, never null: for a learner (no adult) the
--     organisation rule compared the coach with null, and a null slipped through the `not …`
--     checks in `live_recording_open` and `live_recording_timeline` (found while building this).
--   * The keys name files in a private bucket only the session service can read; the links it
--     signs end after a few hours.

create or replace function public.live_recording_may_open(r public.live_recordings, p_use text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(case p_use
    when 'safeguarding' then public.live_is_safeguarding()
    when 'organisation' then r.organisation_id is not null
      and (public.is_org_staff(r.organisation_id)
           or (public.current_adult() is not null and r.coach = public.current_adult()))
    when 'platform' then public.has_role('owner') or public.has_role('content_editor')
    else false end, false)
$$;

create function public.live_recording_play(p_recording uuid, p_use text, p_why text)
returns table (file_id bigint, version text, source text, key text)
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
    select f.id, f.version, f.source, f.key
      from public.live_recording_files f
     where f.recording_id = r.id and f.ended_at is not null and f.ok is true
     order by (f.version = 'audio_screen') desc, f.id;
end
$$;

revoke all on function public.live_recording_play(uuid, text, text) from public, anon;
grant execute on function public.live_recording_play(uuid, text, text) to authenticated;
