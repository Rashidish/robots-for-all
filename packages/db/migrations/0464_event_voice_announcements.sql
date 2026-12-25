-- Event builder EV-VA-b1 (docs/specs/event-builder.md EV-95; voice VO-17): programme
-- announcements read aloud on the big screen. The organiser writes one or picks a ready one
-- ("Judging closes in 10 minutes.", "Prize giving starts at 14:00."), and it is said at a set time
-- or when the organiser taps Play now on the event day page. The screen says it with the reviewed
-- phrase clips where the words match and otherwise its own voice (no live AI voice, VO-17), only
-- once someone at the screen turns Sound on (VO-d5), and not while the call-outs are muted.
-- Threat notes:
--   * Only the organiser (confirms_results) saves, removes and plays announcements, while the
--     event_voice module is on; every change is audited.
--   * Plain text, 1 to 200 characters: no links and nothing that looks like a card number, as on
--     the Follow page (0357). At most 30 per event. A tap is refused within 10 seconds of the last,
--     so a stuck button can't flood the hall.
--   * Anyone who may see the event reads them through event_voice(), as the screen is often signed
--     out: they are the words said aloud in the hall, so they hold nothing the hall doesn't hear.

create table public.event_voice_announcements (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  play_at timestamptz,
  tapped_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index event_voice_announcements_by_event
  on public.event_voice_announcements (competition_id, play_at);
alter table public.event_voice_announcements enable row level security;
revoke all on public.event_voice_announcements from public, anon, authenticated;

/** At most this many programme announcements per event. */
create function public.event_voice_announcements_max() returns int
language sql immutable as $$ select 30 $$;

/**
 * Saves a programme announcement (its organiser): a new one when p_id is null, else that one's
 * words and time. p_at is when the screen says it, or null for Play now only. Returns its id.
 */
create function public.save_event_voice_announcement(p_comp uuid, p_id uuid, p_body text,
  p_at timestamptz) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser saves announcements' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_voice') then
    raise exception 'voice announcements are switched off for this event' using errcode = '42501';
  end if;
  if char_length(v_body) = 0 or char_length(v_body) > 200 then
    raise exception 'an announcement is 1 to 200 characters' using errcode = '22023';
  end if;
  if v_body ~* '(https?://|www\.|[a-z0-9-]+\.(com|org|net|za|io|co|me|ly|tv|app|link)(/|\s|$))' then
    raise exception 'an announcement has no links' using errcode = '22023';
  end if;
  if regexp_replace(v_body, '[ -]', '', 'g') ~ '[0-9]{13,19}' then
    raise exception 'an announcement has no card numbers' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_voice_announcements a where a.competition_id = p_comp)
       >= public.event_voice_announcements_max() then
      raise exception 'this event has as many announcements as it may; remove an old one'
        using errcode = '22023';
    end if;
    insert into public.event_voice_announcements (competition_id, body, play_at, created_by)
    values (p_comp, v_body, p_at, auth.uid())
    returning id into v_id;
  else
    update public.event_voice_announcements a set body = v_body, play_at = p_at
     where a.id = p_id and a.competition_id = p_comp
    returning a.id into v_id;
    if v_id is null then
      raise exception 'no such announcement' using errcode = '22023';
    end if;
  end if;
  perform public.write_audit('events.voice_announcement_saved', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', v_id, 'at', p_at), null);
  return v_id;
end
$$;

/** Removes one of the event's programme announcements (its organiser). Audited. */
create function public.delete_event_voice_announcement(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser removes announcements' using errcode = '42501';
  end if;
  delete from public.event_voice_announcements a where a.id = p_id and a.competition_id = p_comp;
  if not found then
    raise exception 'no such announcement' using errcode = '22023';
  end if;
  perform public.write_audit('events.voice_announcement_removed', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', p_id), null);
end
$$;

/**
 * Play now (its organiser): the big screens showing the event say the announcement at their next
 * look (every 20 seconds). Refused while the call-outs are muted, and within 10 seconds of the
 * event's last tap. Audited.
 */
create function public.play_event_voice_announcement(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser plays announcements' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_voice') then
    raise exception 'voice announcements are switched off for this event' using errcode = '42501';
  end if;
  if (select c.voice_muted from public.competitions c where c.id = p_comp) then
    raise exception 'the voice announcements are muted' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_voice_announcements a
              where a.competition_id = p_comp and a.tapped_at > now() - interval '10 seconds') then
    raise exception 'wait a few seconds between announcements' using errcode = '22023';
  end if;
  update public.event_voice_announcements a set tapped_at = now()
   where a.id = p_id and a.competition_id = p_comp;
  if not found then
    raise exception 'no such announcement' using errcode = '22023';
  end if;
  perform public.write_audit('events.voice_announcement_played', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', p_id), null);
end
$$;

/**
 * The event's voice (0459), now with its programme announcements: each one's words, set time and
 * last Play now, timed ones first in time order. Null when the event can't be seen.
 */
create or replace function public.event_voice(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.can_see_competition(p_comp) then jsonb_build_object(
    'on', public.event_module_on(p_comp, 'event_voice'),
    'can_edit', public.confirms_results(p_comp),
    'muted', c.voice_muted,
    'moments', to_jsonb(c.voice_moments),
    'announcements', case when public.event_module_on(p_comp, 'event_voice') then coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'at', a.play_at,
                                            'tapped_at', a.tapped_at)
                         order by a.play_at nulls last, a.created_at)
          from public.event_voice_announcements a where a.competition_id = c.id), '[]'::jsonb)
      else '[]'::jsonb end) end
    from public.competitions c
   where c.id = p_comp
$$;

revoke all on function public.save_event_voice_announcement(uuid, uuid, text, timestamptz),
  public.delete_event_voice_announcement(uuid, uuid),
  public.play_event_voice_announcement(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.save_event_voice_announcement(uuid, uuid, text, timestamptz),
  public.delete_event_voice_announcement(uuid, uuid),
  public.play_event_voice_announcement(uuid, uuid)
  to authenticated;
