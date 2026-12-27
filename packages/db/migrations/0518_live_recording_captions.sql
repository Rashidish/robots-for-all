-- Live session recording LS-REC4b2c1 (spec docs/specs/live-sessions.md §4b, FR-28, FR-33;
-- WCAG 2.2 1.2.2 and 1.2.1): captions for replays. A person who may reuse a recording (the
-- organisation's teachers and the session's coach, or Robots For All's owners and content
-- editors) adds a WebVTT captions file in a language; every replay of the recording, for any use,
-- then plays with those captions and shows them as a transcript. Captions are made by a person
-- (typed while watching, or from their own tool); automatic speech-to-text waits for the planning
-- chat (LS-REC4b2c2).
--
--   * One file per recording and language; adding again replaces it, an empty file removes it.
--   * The players rebuild the file from its cues before use (`packages/live/src/captions.ts`), so
--     only times and plain words ever reach a page.
--
-- Threat notes:
--   * The same checks as opening a copy (migration 0474, `live_recording_may_open`): the legal
--     switch on, a copy for that use not deleted, the caller allowed for it. Safeguarding reads
--     captions but doesn't write them; a learner (no adult) never reads or writes them.
--   * Captions are the coach's words from the recording, so they live and die with it: deleted
--     with the recording (on delete cascade) when its last copy goes, never kept longer.
--   * Every change is in the audit log (who, which recording, language, how long), never the words.
--   * At most 200 000 characters and starting with WEBVTT; the page checks the cues first.

create table public.live_recording_captions (
  recording_id uuid not null references public.live_recordings (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2,3}$'),
  vtt text not null check (char_length(vtt) between 8 and 200000 and vtt ~ '^\uFEFF?WEBVTT'),
  added_by uuid,
  added_at timestamptz not null default now(),
  primary key (recording_id, lang)
);

alter table public.live_recording_captions enable row level security;
revoke all on public.live_recording_captions from public, anon, authenticated;

/** Adds, replaces or (with an empty file) removes a recording's captions in one language. */
create function public.live_recording_captions_set(p_recording uuid, p_use text, p_lang text,
  p_vtt text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.live_recordings;
  v_vtt text := nullif(btrim(coalesce(p_vtt, ''), E' \t\r\n'), '');
begin
  if not public.legal_switch_on('live_recording') then
    raise exception 'live sessions: recording is off' using errcode = '42501';
  end if;
  select * into r from public.live_recordings where id = p_recording;
  if r.id is null or p_use not in ('organisation', 'platform') or not exists (
       select 1 from public.live_recording_copies c
        where c.recording_id = r.id and c.use = p_use and c.deleted_at is null)
     or not public.live_recording_may_open(r, p_use) then
    raise exception 'live sessions: no such recording for you' using errcode = '42501';
  end if;
  if p_lang is null or p_lang !~ '^[a-z]{2,3}$' then
    raise exception 'live sessions: not a language' using errcode = '22023';
  end if;
  if v_vtt is null then
    delete from public.live_recording_captions where recording_id = r.id and lang = p_lang;
  else
    if char_length(v_vtt) > 200000 or v_vtt !~ '^\uFEFF?WEBVTT' then
      raise exception 'live sessions: captions must be WebVTT, at most 200 000 characters'
        using errcode = '22023';
    end if;
    insert into public.live_recording_captions (recording_id, lang, vtt, added_by)
      values (r.id, p_lang, v_vtt, auth.uid())
      on conflict (recording_id, lang) do update
        set vtt = excluded.vtt, added_by = excluded.added_by, added_at = now();
  end if;
  perform public.write_audit('live.recording_captions', 'live_recording:' || r.id, null,
    jsonb_build_object('use', p_use, 'lang', p_lang,
      'chars', coalesce(char_length(v_vtt), 0)), null);
end
$$;

/** A recording's captions for a replay: whoever may open a copy for that use. */
create function public.live_recording_captions(p_recording uuid, p_use text)
returns table (lang text, vtt text)
language plpgsql stable security definer
set search_path = ''
as $$
declare r public.live_recordings;
begin
  select * into r from public.live_recordings where id = p_recording;
  if r.id is null or not public.legal_switch_on('live_recording')
     or not exists (select 1 from public.live_recording_copies c
                     where c.recording_id = r.id and c.use = p_use and c.deleted_at is null)
     or not public.live_recording_may_open(r, p_use) then
    raise exception 'live sessions: no such recording for you' using errcode = '42501';
  end if;
  return query
    select c.lang, c.vtt from public.live_recording_captions c
     where c.recording_id = r.id
     order by (c.lang = 'en') desc, c.lang;
end
$$;

revoke all on function public.live_recording_captions_set(uuid, text, text, text),
  public.live_recording_captions(uuid, text) from public, anon, authenticated;
grant execute on function public.live_recording_captions_set(uuid, text, text, text),
  public.live_recording_captions(uuid, text) to authenticated;
