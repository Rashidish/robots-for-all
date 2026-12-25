-- Event builder EV-VA-b1 (docs/specs/event-builder.md EV-95; voice VO-17): programme
-- announcements, part of the voice announcements block (event_voice, migration 0457). The
-- organiser writes or picks short announcements ("Judging closes in 10 minutes."), each played on
-- the big screen at a set time or when the organiser taps Say now. The screen keeps the list, so
-- timed announcements still play when it goes offline; it says them with the reviewed phrase
-- clips where the words match and otherwise the screen's own voice (no live AI voice, VO-17).
-- The night-before batch made with the voice pipeline is EV-VA-b2.
-- Threat notes:
--   * Only the organiser writes, deletes or says an announcement, while the module is on; blocked
--     words are refused as everywhere; at most 30 per event; every change is audited.
--   * Announcements are the organiser's own words for everyone at the venue, so anyone who may see
--     the event reads them (the screen is often signed out). They hold no learner data; the
--     organiser is told not to name children, and blocked words are refused.

create table public.event_spoken_announcements (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 2 and 160),
  at timestamptz,
  tapped_at timestamptz,
  created_at timestamptz not null default now()
);
create index event_spoken_announcements_competition
  on public.event_spoken_announcements (competition_id, at);
alter table public.event_spoken_announcements enable row level security;
revoke all on public.event_spoken_announcements from public, anon, authenticated;

/** The organiser guard for announcements: the event's organiser, while the module is on. */
create function public.spoken_announcement_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser changes the announcements' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_voice') then
    raise exception 'voice announcements are switched off for this event' using errcode = '42501';
  end if;
end
$$;

/**
 * The event's announcements for anyone who may see the event, timed ones first by time. Null when
 * the event can't be seen, empty while the module is off.
 */
create function public.spoken_announcements(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when not public.can_see_competition(p_comp) then null
              when not public.event_module_on(p_comp, 'event_voice') then '[]'::jsonb
              else coalesce((
                select jsonb_agg(jsonb_build_object('id', a.id, 'text', a.body, 'at', a.at,
                         'tapped_at', a.tapped_at) order by a.at nulls last, a.created_at)
                  from public.event_spoken_announcements a
                 where a.competition_id = p_comp), '[]'::jsonb) end
$$;

/** The organiser adds (p_id null) or changes an announcement; p_at null plays only by a tap. */
create function public.save_spoken_announcement(p_comp uuid, p_id uuid, p_text text,
  p_at timestamptz) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.spoken_announcement_guard(p_comp);
  if p_text is null or char_length(btrim(p_text)) not between 2 and 160 then
    raise exception 'an announcement is 2 to 160 letters' using errcode = '22023';
  end if;
  if public.words_flagged(p_text) then
    raise exception 'the announcement has a word that isn''t allowed' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_spoken_announcements a
         where a.competition_id = p_comp) >= 30
    then
      raise exception 'at most 30 announcements per event' using errcode = '22023';
    end if;
    insert into public.event_spoken_announcements (competition_id, body, at)
    values (p_comp, btrim(p_text), p_at)
    returning id into v_id;
  else
    update public.event_spoken_announcements a set body = btrim(p_text), at = p_at
     where a.id = p_id and a.competition_id = p_comp
    returning a.id into v_id;
    if v_id is null then raise exception 'no such announcement' using errcode = '22023'; end if;
  end if;
  perform public.write_audit('events.spoken_announcement_saved', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', v_id, 'at', p_at), null);
  return v_id;
end
$$;

create function public.delete_spoken_announcement(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.spoken_announcement_guard(p_comp);
  delete from public.event_spoken_announcements a where a.id = p_id and a.competition_id = p_comp;
  if not found then raise exception 'no such announcement' using errcode = '22023'; end if;
  perform public.write_audit('events.spoken_announcement_deleted', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', p_id), null);
end
$$;

/** Say now: the big screen plays it at its next check (within about 20 seconds). */
create function public.say_spoken_announcement(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.spoken_announcement_guard(p_comp);
  update public.event_spoken_announcements a set tapped_at = now()
   where a.id = p_id and a.competition_id = p_comp;
  if not found then raise exception 'no such announcement' using errcode = '22023'; end if;
  perform public.write_audit('events.spoken_announcement_said', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', p_id), null);
end
$$;

revoke all on function public.spoken_announcement_guard(uuid),
  public.spoken_announcements(uuid),
  public.save_spoken_announcement(uuid, uuid, text, timestamptz),
  public.delete_spoken_announcement(uuid, uuid), public.say_spoken_announcement(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.spoken_announcements(uuid) to anon, authenticated;
grant execute on function public.save_spoken_announcement(uuid, uuid, text, timestamptz),
  public.delete_spoken_announcement(uuid, uuid), public.say_spoken_announcement(uuid, uuid)
  to authenticated;
