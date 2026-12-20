-- Event builder EV-l4 (docs/specs/event-builder.md EV-64): three ring-fence levels for a
-- foundation's events. The licence's `events` switch sets the highest level allowed: off, members
-- only, invite only (new here) or open. The foundation picks per event through who may enter and
-- who sees it:
--   * members only: its own centres and classes enter; seen only inside the workspace (entrants or
--     the organisation), so no public page and no public tickets;
--   * invite only: invited partner schools and clubs enter with the event's invite code and see it
--     (entry and visibility `invited`); not listed and no public page;
--   * open: anyone the visibility lets see it, public tickets.
-- Community competitions (not events) keep FO-38: members enter, the leaderboard as they choose.

alter table public.foundation_licences drop constraint foundation_licences_events_check;
alter table public.foundation_licences add constraint foundation_licences_events_check
  check (events in ('off', 'members_only', 'invite_only', 'open'));

create or replace function public.foundation_switch_on(p_org uuid, p_switch text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case p_switch
             when 'private_lessons' then l.private_lessons
             when 'ai_drafting' then l.ai_drafting
             when 'competitions' then l.competitions
             when 'events' then l.events <> 'off'
             when 'invite_events' then l.events in ('invite_only', 'open')
             when 'open_events' then l.events = 'open'
             else false
           end
      from public.foundation_licences l
     where l.organisation_id = p_org
       and l.starts_on <= current_date
       and (l.ends_on is null or l.ends_on >= current_date)), false)
$$;

create or replace function public.set_foundation_event_switches(p_org uuid, p_competitions boolean,
  p_events text, p_open_event_fee_zar integer, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_licences;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a foundation''s switches' using errcode = '42501';
  end if;
  select * into v from public.foundation_licences where organisation_id = p_org for update;
  if not found then
    raise exception 'record the signed licence first' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence allows this' using errcode = '22023';
  end if;
  if p_events is null or p_events not in ('off', 'members_only', 'invite_only', 'open') then
    raise exception 'events are off, members only, invite only or open' using errcode = '22023';
  end if;
  update public.foundation_licences
     set competitions = coalesce(p_competitions, false), events = p_events,
         open_event_fee_zar = case when p_events = 'open' then p_open_event_fee_zar end,
         updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.event_switches', 'foundation:' || p_org,
    jsonb_build_object('competitions', v.competitions, 'events', v.events,
      'open_event_fee_zar', v.open_event_fee_zar),
    jsonb_build_object('competitions', coalesce(p_competitions, false), 'events', p_events,
      'open_event_fee_zar', case when p_events = 'open' then p_open_event_fee_zar end),
    btrim(p_reason));
end
$$;

/** An event's ring-fence level from who may enter and who sees it (EV-64). */
create function public.ring_fence_level(p_entry text, p_visibility text) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_entry = 'open' or p_visibility in ('public', 'users') then 'open'
              when p_entry = 'invited' or p_visibility = 'invited' then 'invite_only'
              else 'members_only' end
$$;

create or replace function public.foundation_guard_competition() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_level text;
  -- An event: a template other than the format's built-in one (EV-32, migration 0101).
  v_hosted boolean := new.template_id is not null
    and new.template_id is distinct from public.format_template(new.format);
begin
  if new.official or not public.is_foundation_org(new.organisation_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and not (new.status = 'open' and old.status is distinct from 'open')
     and (new.template_id, new.template_version, new.entry, new.visibility)
         is not distinct from (old.template_id, old.template_version, old.entry, old.visibility) then
    return new;
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation workspaces are not switched on' using errcode = '42501';
  end if;
  if not v_hosted then
    if not public.foundation_switch_on(new.organisation_id, 'competitions') then
      raise exception 'this foundation''s licence doesn''t include competitions'
        using errcode = '42501';
    end if;
    -- Community competitions: members enter; the leaderboard is seen as the foundation chooses.
    if new.entry <> 'own' then
      raise exception 'only the foundation''s own centres and classes can enter'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if not public.foundation_switch_on(new.organisation_id, 'events') then
    raise exception 'this foundation''s licence doesn''t include events' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations
                  where id = new.organisation_id and verified_at is not null) then
    raise exception 'a foundation runs events once Robots For All has verified it'
      using errcode = '42501';
  end if;
  if (tg_op = 'INSERT' or (new.template_id, new.template_version)
        is distinct from (old.template_id, old.template_version))
     and not exists (select 1 from public.event_templates t
                      where t.id = new.template_id and t.version = new.template_version
                        and t.available) then
    raise exception 'a foundation runs events from a published template' using errcode = '22023';
  end if;
  v_level := public.ring_fence_level(new.entry, new.visibility::text);
  if v_level = 'open' and not public.foundation_switch_on(new.organisation_id, 'open_events') then
    raise exception '%', case when new.entry = 'open'
        then 'only the foundation''s own centres and classes can enter'
        else 'this foundation''s licence doesn''t include open events with a public page' end
      using errcode = '42501';
  end if;
  if v_level = 'invite_only'
     and not public.foundation_switch_on(new.organisation_id, 'invite_events') then
    raise exception '%', case when new.entry = 'invited'
        then 'only the foundation''s own centres and classes can enter'
        else 'this foundation''s licence doesn''t include invite-only events' end
      using errcode = '42501';
  end if;
  return new;
end
$$;

/** The ring-fence level of each of a foundation's events, for its console (EV-64). */
create function public.foundation_event_levels(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the foundation''s staff see its events' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'highest', (select l.events from public.foundation_licences l where l.organisation_id = p_org),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                 'level', public.ring_fence_level(c.entry, c.visibility::text))
                 order by c.opens_at desc)
                 from public.competitions c
                where c.organisation_id = p_org and not c.official
                  and c.template_id is not null
                  and c.template_id is distinct from public.format_template(c.format)), '[]'));
end
$$;

revoke all on function public.ring_fence_level(text, text),
  public.foundation_event_levels(uuid) from public;
grant execute on function public.foundation_event_levels(uuid) to authenticated;
