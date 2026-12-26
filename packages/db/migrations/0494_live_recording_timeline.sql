-- Live session recording LS-REC2b (spec docs/specs/live-sessions.md §4b, FR-26, FR-32; lawyer
-- review §3.17): what the track egress can't record, kept with the recording as a timeline: the
-- coach's shared code, and learner questions and raised hands as "A learner asked…".
--
--   * Code: the studio sends the program it shows (the same program learners see, already
--     checked as a program file) while a recording is open. At most one entry every 2 seconds:
--     a change sooner replaces the last one. At most 64 KB a program and 2,000 entries a
--     recording.
--   * Questions and hands: a trigger adds them to the open recording without the asker. A
--     question's words are kept only once the coach shows it to the group (and it isn't held
--     back or hidden); until then the timeline only says a learner asked. A raised hand says
--     only that a hand went up. The learner list is never in the timeline.
--   * The timeline goes with the recording (cascade), so it is deleted with the last copy.
--   * Read for replay only by someone who may open a copy (migration 0474), audited by
--     `live_recording_open`.
--
-- Threat notes:
--   * No nickname, identity or learner id is ever written here; questions held back for contact
--     details or another app (FR-22) never reach the timeline, even when shown.
--   * Only the session's host or co-hosts can add code, only to an open recording, and only
--     while the `live_recording` legal switch is on; otherwise the call does nothing.

create table public.live_recording_events (
  id bigint generated always as identity primary key,
  recording_id uuid not null references public.live_recordings (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('code', 'hide', 'question', 'question_shown', 'hand')),
  /** A shown question's words (question_shown only). */
  body text check (body is null or char_length(body) between 1 and 280),
  /** The shared program, with its name and Python (code only). */
  program jsonb check (program is null or octet_length(program::text) <= 65536),
  check ((kind = 'code') = (program is not null)),
  check ((kind = 'question_shown') = (body is not null))
);
create index live_recording_events_rec on public.live_recording_events (recording_id, at);
alter table public.live_recording_events enable row level security;
revoke all on public.live_recording_events from public, anon, authenticated;

/** The open recording of a session, while the switch is on; null otherwise. */
create function public.live_recording_open_id(p_session uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select r.id from public.live_recordings r
   where r.session_id = p_session and r.stopped_at is null
     and public.legal_switch_on('live_recording')
$$;

/**
 * The studio's shared code (FR-26): the host or a co-host, while a recording is open. Returns
 * whether it was kept; false (not an error) when nothing is being recorded, so the studio can
 * call it without asking first.
 */
create function public.live_recording_code(p_session uuid, p_code jsonb) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rec uuid;
  v_last public.live_recording_events;
  v_kind text := p_code ->> 't';
  v_prog jsonb;
begin
  if not public.live_runs(p_session) then
    raise exception 'Not your session' using errcode = '42501';
  end if;
  v_rec := public.live_recording_open_id(p_session);
  if v_rec is null then return false; end if;
  if v_kind = 'hide' then
    v_prog := null;
  elsif v_kind = 'code' and jsonb_typeof(p_code -> 'program') = 'object'
        and coalesce(jsonb_typeof(p_code -> 'name'), 'string') = 'string'
        and coalesce(jsonb_typeof(p_code -> 'python'), 'string') = 'string' then
    v_prog := jsonb_strip_nulls(jsonb_build_object('name', left(p_code ->> 'name', 60),
      'program', p_code -> 'program', 'python', p_code -> 'python'));
    if octet_length(v_prog::text) > 65536 then
      raise exception 'live sessions: this program is too big to record' using errcode = '22023';
    end if;
  else
    raise exception 'live sessions: not a code message' using errcode = '22023';
  end if;
  select * into v_last from public.live_recording_events
   where recording_id = v_rec and kind in ('code', 'hide')
   order by at desc, id desc limit 1;
  if v_last.id is not null and v_last.kind = v_kind
     and v_last.program is not distinct from v_prog then
    return true;
  end if;
  if v_last.id is not null and v_last.at > now() - interval '2 seconds' then
    update public.live_recording_events set kind = v_kind, program = v_prog
     where id = v_last.id;
    return true;
  end if;
  if (select count(*) from public.live_recording_events where recording_id = v_rec) >= 2000 then
    return false;
  end if;
  insert into public.live_recording_events (recording_id, kind, program)
    values (v_rec, v_kind, v_prog);
  return true;
end
$$;

/** A learner asked, or the coach showed a question (FR-26): never who asked. */
create function public.live_recording_on_question() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid := public.live_recording_open_id(new.session_id);
begin
  if v_rec is null or new.flag is not null then return new; end if;
  if tg_op = 'INSERT' then
    insert into public.live_recording_events (recording_id, kind) values (v_rec, 'question');
  elsif new.shown_at is not null and old.shown_at is null and new.hidden_at is null then
    insert into public.live_recording_events (recording_id, kind, body)
      values (v_rec, 'question_shown', new.body);
  end if;
  return new;
end
$$;
create trigger live_recording_on_question after insert or update of shown_at
  on public.live_questions for each row execute function public.live_recording_on_question();

/** A hand went up (FR-26): only that one did. */
create function public.live_recording_on_hand() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_rec uuid;
begin
  if new.hand_up_at is null or old.hand_up_at is not null then return new; end if;
  v_rec := public.live_recording_open_id(new.session_id);
  if v_rec is not null then
    insert into public.live_recording_events (recording_id, kind) values (v_rec, 'hand');
  end if;
  return new;
end
$$;
create trigger live_recording_on_hand after update of hand_up_at on public.live_people
  for each row execute function public.live_recording_on_hand();

/** The timeline for a replay: whoever may open a copy for that use (migration 0474). */
create function public.live_recording_timeline(p_recording uuid, p_use text) returns table (
  at_ms bigint, kind text, body text, program jsonb)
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
    select (extract(epoch from (e.at - r.started_at)) * 1000)::bigint, e.kind, e.body, e.program
      from public.live_recording_events e
     where e.recording_id = r.id
     order by e.at, e.id;
end
$$;

/** A key the storage couldn't delete goes back on the queue (the session service's clean-up). */
create function public.live_recording_storage_requeue(p_keys text[]) returns void
language sql security definer
set search_path = ''
as $$
  insert into public.live_recording_storage_gone (key)
    select k from unnest(p_keys) k where k ~ '^live-recordings/[0-9a-f-]{36}/'
    on conflict do nothing
$$;

revoke all on function public.live_recording_open_id(uuid),
  public.live_recording_code(uuid, jsonb), public.live_recording_on_question(),
  public.live_recording_on_hand(), public.live_recording_timeline(uuid, text),
  public.live_recording_storage_requeue(text[])
  from public, anon, authenticated;
grant execute on function public.live_recording_code(uuid, jsonb),
  public.live_recording_timeline(uuid, text) to authenticated;
grant execute on function public.live_recording_storage_requeue(text[]) to service_role;
