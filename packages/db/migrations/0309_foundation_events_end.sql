-- Event builder EV-l6 (docs/specs/event-builder.md EV-67, EV-68; foundations FO-25).
--
-- EV-67, members' data stays in the workspace: outsiders come to a foundation's event only as
-- guest teams (with the guest_teams legal switch and every member's consent, migration 0103), and
-- only at an invite-only or open event. A members-only event takes no guest teams: the server
-- refuses the setting, and refuses making an event with guest teams members only.
--
-- EV-68, the end of an agreement: once the licence's end date has passed, the foundation's events
-- are read-only to its staff (an owner and the platform's own jobs can still change them). What
-- happens to future paid events is the licence's choice, recorded by an owner: refund the buyers
-- or hand the event over. The back office lists the future events of every foundation whose
-- agreement has ended or ends within 30 days, with the paid tickets on them, so an owner can act.
-- Refunds and hand-overs themselves go through the existing ticket refund tools; nothing here
-- moves money.

alter table public.foundation_licences add column events_on_end text
  check (events_on_end in ('refund', 'hand_over'));

/** Has this foundation's agreement ended (the licence's end date is past)? */
create function public.foundation_agreement_ended(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.foundation_licences l
                  where l.organisation_id = p_org
                    and l.ends_on is not null and l.ends_on < current_date)
$$;

/** EV-67: a members-only foundation event takes no guest teams. */
create function public.foundation_guest_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.official or not public.is_foundation_org(new.organisation_id) then
    return new;
  end if;
  if coalesce((new.event_settings #>> '{registration,guest_teams}')::boolean, false)
     and public.ring_fence_level(new.entry, new.visibility::text) = 'members_only' then
    raise exception 'a members-only event takes no guest teams: make it invite only or open'
      using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger foundation_guest_guard
  before insert or update of entry, visibility, event_settings on public.competitions
  for each row execute function public.foundation_guest_guard();

/** EV-68: once the agreement has ended, the foundation's events are read-only to its staff. */
create function public.foundation_ended_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Cascades (an organisation removed) and the platform's own jobs (no signed-in person).
  if pg_trigger_depth() > 1 or auth.uid() is null then
    return coalesce(new, old);
  end if;
  if old.official or not public.is_foundation_org(old.organisation_id)
     or not public.foundation_agreement_ended(old.organisation_id)
     or public.has_role('owner') then
    return coalesce(new, old);
  end if;
  raise exception 'this foundation''s agreement has ended: its events are read-only'
    using errcode = '42501';
end
$$;

create trigger foundation_ended_guard
  before update or delete on public.competitions
  for each row execute function public.foundation_ended_guard();

/** Record what the licence says happens to future paid events when the agreement ends. */
create function public.set_foundation_events_on_end(p_org uuid, p_choice text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_licences;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records what the licence says' using errcode = '42501';
  end if;
  select * into v from public.foundation_licences where organisation_id = p_org for update;
  if not found then
    raise exception 'record the signed licence first' using errcode = '42501';
  end if;
  if p_choice is not null and p_choice not in ('refund', 'hand_over') then
    raise exception 'future paid events are refunded or handed over' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence says this' using errcode = '22023';
  end if;
  update public.foundation_licences set events_on_end = p_choice, updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.events_on_end', 'foundation:' || p_org,
    jsonb_build_object('events_on_end', v.events_on_end),
    jsonb_build_object('events_on_end', p_choice), btrim(p_reason));
end
$$;

/**
 * For owners: the future events of each foundation whose agreement has ended or ends within 30
 * days, with the licence's choice and the paid tickets on each (EV-68).
 */
create function public.foundation_events_at_end_for_back_office()
returns table (organisation_id uuid, foundation text, ends_on date, events_on_end text,
  competition_id uuid, name text, opens_at timestamptz, closes_at timestamptz,
  paid_orders int, paid_cents bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' licences' using errcode = '42501';
  end if;
  return query
    select l.organisation_id, o.name, l.ends_on, l.events_on_end, c.id, c.name, c.opens_at,
           c.closes_at,
           (select count(*)::int from public.ticket_orders t
             where t.competition_id = c.id and t.status = 'paid' and t.total_cents > 0),
           (select coalesce(sum(t.total_cents), 0)::bigint from public.ticket_orders t
             where t.competition_id = c.id and t.status = 'paid')
      from public.foundation_licences l
      join public.organisations o on o.id = l.organisation_id
      join public.competitions c on c.organisation_id = l.organisation_id and not c.official
     where l.ends_on is not null and l.ends_on < current_date + 30
       and c.closes_at > l.ends_on::timestamptz
     order by l.ends_on, c.opens_at;
end
$$;

/** The licence's choice for each foundation, for the back office's licence form. */
create function public.foundation_events_on_end_for_back_office()
returns table (organisation_id uuid, events_on_end text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' licences' using errcode = '42501';
  end if;
  return query select l.organisation_id, l.events_on_end from public.foundation_licences l;
end
$$;

revoke all on function public.foundation_agreement_ended(uuid),
  public.foundation_guest_guard(), public.foundation_ended_guard(),
  public.set_foundation_events_on_end(uuid, text, text),
  public.foundation_events_at_end_for_back_office(),
  public.foundation_events_on_end_for_back_office() from public;
grant execute on function public.set_foundation_events_on_end(uuid, text, text),
  public.foundation_events_at_end_for_back_office(),
  public.foundation_events_on_end_for_back_office() to authenticated;
