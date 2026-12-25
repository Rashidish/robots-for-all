-- Event builder EV-VA-a (docs/specs/event-builder.md EV-94; voice VO-17): the voice
-- announcements block. A shopping-list block with its own module (event_voice, on for every kind
-- of organiser, switched off in the back office's modules) and price item (voice_announcements,
-- free until the owner sets a price; schools' class events never priced, EV-48). It reads the
-- live queue aloud on the big screen: "<team> to Table 3, you're on deck." and "you're next.".
-- The organiser mutes it or chooses the moments (on deck, next) per event; the languages are the
-- event's (English only at launch, ADR-0003). The screen speaks with the reviewed phrase clips
-- where the words match and otherwise the screen's own voice (no live AI voice per call, VO-17),
-- and only once someone at the screen turns Sound on (VO-d5).
-- Threat notes:
--   * Only the organiser changes the settings, while the module is on; every change is audited.
--   * The settings hold no personal data, so anyone who may see the event reads them (the screen
--     is often signed out). Team names come from competition_display, which never gives a name
--     waiting for a moderator, so only moderated nicknames are ever spoken (EV-96).

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_voice', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_voice', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_voice');
insert into public.event_services (id, kind, module)
values ('voice_announcements', 'block', 'event_voice');

alter table public.competitions
  add column voice_muted boolean not null default false,
  add column voice_moments text[] not null default '{on_deck,next}'
    check (voice_moments <@ array['on_deck', 'next']::text[]);

/**
 * The event's voice call-outs for anyone who may see the event: whether the module is on, muted,
 * and the moments called. Null when the event can't be seen.
 */
create function public.event_voice(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.can_see_competition(p_comp) then jsonb_build_object(
    'on', public.event_module_on(p_comp, 'event_voice'),
    'can_edit', public.confirms_results(p_comp),
    'muted', c.voice_muted,
    'moments', to_jsonb(c.voice_moments)) end
    from public.competitions c
   where c.id = p_comp
$$;

/** The organiser mutes the call-outs or chooses the moments (on_deck, next). Audited. */
create function public.set_event_voice(p_comp uuid, p_muted boolean, p_moments text[])
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_moments text[];
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets the call-outs' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_voice') then
    raise exception 'voice announcements are switched off for this event' using errcode = '42501';
  end if;
  if p_muted is null then
    raise exception 'say whether the call-outs are muted' using errcode = '22023';
  end if;
  if not coalesce(p_moments, '{}') <@ array['on_deck', 'next']::text[] then
    raise exception 'the moments are on_deck and next' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into v_moments
    from unnest(coalesce(p_moments, '{}')) m;
  update public.competitions c set voice_muted = p_muted, voice_moments = v_moments
   where c.id = p_comp;
  perform public.write_audit('events.voice', 'competition:' || p_comp, null,
    jsonb_build_object('muted', p_muted, 'moments', to_jsonb(v_moments)), null);
end
$$;

revoke all on function public.event_voice(uuid), public.set_event_voice(uuid, boolean, text[])
  from public, anon, authenticated;
grant execute on function public.event_voice(uuid) to anon, authenticated;
grant execute on function public.set_event_voice(uuid, boolean, text[]) to authenticated;
