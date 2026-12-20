-- Children's names at events, EN-a (docs/specs/event-names.md EN-1 to EN-3, EN-9; lawyer review
-- §3.7). Learners show by nickname everywhere; an event may ask to show children's names.
--
-- The legal switch child_names_at_events: off until the owner records the lawyer's sign-off.
--   While it is off nobody can ask or approve, and no event shows names (event_names_live).
--   Switching it off stops every event's names at once.
-- A request, per event, never platform-wide (EN-2): the event's organiser (the person who confirms
--   its results) gives the justification, where names will show, the least name level and for
--   how many days after the event. Sending names to another body names the body, and whether it
--   is outside South Africa. One open request per event; the organiser can withdraw it.
-- Our decision (EN-3): the data protection officer approves, approves with changes (a lower name
--   level, fewer places, fewer days) or refuses, always with a reason. A body outside South Africa
--   can't be approved until the lawyer's transfer check exists (EN-7, comes with EN-c).
-- Logged (EN-9): asking, withdrawing and each decision are in the audit log.
-- Parents' Yes or No per child and the names themselves come with EN-b; nothing here stores a
-- child's name or anything about a child.

insert into public.legal_switches (key, about, review_ref) values
  ('child_names_at_events',
   'Events: an event may ask to show children''s names (results, big screen, certificates, sheets), with a justification we approve and each parent''s Yes; nicknames otherwise (event names EN-1).',
   'Children''s names at events (lawyer review §3.7)');

create table public.event_name_requests (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  justification text not null check (char_length(btrim(justification)) between 20 and 1000),
  places text[] not null
    check (cardinality(places) between 1 and 5
           and places <@ array['results', 'big_screen', 'certificates', 'sheets', 'other_body']),
  name_level text not null check (name_level in ('first', 'first_initial', 'full')),
  days integer not null default 90 check (days between 1 and 365),
  other_bodies text check (char_length(btrim(other_bodies)) between 2 and 300),
  outside_sa boolean not null default false,
  status text not null default 'asked'
    check (status in ('asked', 'approved', 'refused', 'withdrawn')),
  asked_by uuid references auth.users (id) on delete set null,
  asked_at timestamptz not null default now(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  decision_reason text check (char_length(btrim(decision_reason)) between 5 and 500),
  names_until timestamptz,
  -- Another body is named exactly when names are sent to one.
  check ((other_bodies is not null) = ('other_body' = any (places))),
  check (outside_sa = false or 'other_body' = any (places))
);
create unique index event_name_requests_open on public.event_name_requests (competition_id)
  where status in ('asked', 'approved');
create index event_name_requests_waiting on public.event_name_requests (asked_at)
  where status = 'asked';
alter table public.event_name_requests enable row level security;
revoke all on public.event_name_requests from public, anon, authenticated;

/** The name levels from least to most (EN-5). Internal. */
create function public.event_name_rank(p_level text) returns integer
language sql immutable
set search_path = ''
as $$
  select case p_level when 'first' then 1 when 'first_initial' then 2 when 'full' then 3 end
$$;
revoke all on function public.event_name_rank(text) from public, anon, authenticated;

/**
 * Does this event show children's names now (for parents who said Yes, EN-b)? Only while the
 * legal switch is on, the request is approved and its days after the event have not run out.
 * Internal: the pages that show names call it from their own functions.
 */
create function public.event_names_live(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('child_names_at_events')
     and exists (select 1 from public.event_name_requests r
                  where r.competition_id = p_comp and r.status = 'approved'
                    and r.names_until > now())
$$;
revoke all on function public.event_names_live(uuid) from public, anon, authenticated;

/** A request as the organiser and the back office see it. Internal. */
create function public.event_name_request_json(r public.event_name_requests) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'status', r.status, 'justification', r.justification, 'places', r.places,
    'name_level', r.name_level, 'days', r.days, 'other_bodies', r.other_bodies,
    'outside_sa', r.outside_sa, 'asked_at', r.asked_at, 'decided_at', r.decided_at,
    'decision_reason', r.decision_reason, 'names_until', r.names_until)
$$;
revoke all on function public.event_name_request_json(public.event_name_requests)
  from public, anon, authenticated;

/**
 * For the event's organiser: whether events may ask now (the legal switch) and the event's latest
 * request. Null for anyone else.
 */
create function public.event_names_request(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_req public.event_name_requests;
begin
  if public.current_adult() is null or not public.confirms_results(p_comp) then return null; end if;
  select * into v_req from public.event_name_requests
   where competition_id = p_comp order by asked_at desc, id limit 1;
  return jsonb_build_object(
    'id', p_comp,
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'switch_on', public.legal_switch_on('child_names_at_events'),
    'live', public.event_names_live(p_comp),
    'request', case when v_req.id is null then null
                    else public.event_name_request_json(v_req) end);
end
$$;
revoke all on function public.event_names_request(uuid) from public, anon;
grant execute on function public.event_names_request(uuid) to authenticated;

/** The event's organiser asks to show children's names (EN-2). Returns the request's id. */
create function public.ask_event_names(p_comp uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_places text[];
  v_bodies text := nullif(btrim(coalesce(p ->> 'other_bodies', '')), '');
  v_id uuid;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser can ask to show names' using errcode = '42501';
  end if;
  if not public.legal_switch_on('child_names_at_events') then
    raise exception 'showing children''s names is not open yet' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_name_requests
              where competition_id = p_comp and status in ('asked', 'approved')) then
    raise exception 'this event already has a request: withdraw it first' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_places
    from jsonb_array_elements_text(coalesce(p -> 'places', '[]'::jsonb)) as x;
  if char_length(btrim(coalesce(p ->> 'justification', ''))) < 20 then
    raise exception 'say why names are needed, in at least 20 characters' using errcode = '22023';
  end if;
  if cardinality(v_places) = 0 then
    raise exception 'choose where the names will show' using errcode = '22023';
  end if;
  if ('other_body' = any (v_places)) and v_bodies is null then
    raise exception 'name the body the names are sent to' using errcode = '22023';
  end if;
  if not ('other_body' = any (v_places)) then v_bodies := null; end if;
  insert into public.event_name_requests (competition_id, justification, places, name_level,
    days, other_bodies, outside_sa, asked_by)
  values (p_comp, btrim(p ->> 'justification'), v_places, coalesce(p ->> 'name_level', 'first'),
    coalesce((p ->> 'days')::integer, 90), v_bodies,
    v_bodies is not null and coalesce((p ->> 'outside_sa')::boolean, false), v_user)
  returning id into v_id;
  perform public.write_audit('events.names_asked', 'competitions:' || p_comp, null,
    jsonb_build_object('request', v_id, 'places', v_places,
      'name_level', coalesce(p ->> 'name_level', 'first'),
      'days', coalesce((p ->> 'days')::integer, 90)), null);
  return v_id;
end
$$;
revoke all on function public.ask_event_names(uuid, jsonb) from public, anon;
grant execute on function public.ask_event_names(uuid, jsonb) to authenticated;

/** The organiser withdraws the event's open request; an approved one stops showing names at once. */
create function public.withdraw_event_names(p_comp uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_id uuid; v_status text;
begin
  perform public.require_adult();
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser can withdraw it' using errcode = '42501';
  end if;
  update public.event_name_requests r set status = 'withdrawn'
   where r.competition_id = p_comp and r.status in ('asked', 'approved')
   returning r.id, 'withdrawn' into v_id, v_status;
  if v_id is null then return; end if;
  perform public.write_audit('events.names_withdrawn', 'competitions:' || p_comp, null,
    jsonb_build_object('request', v_id), null);
end
$$;
revoke all on function public.withdraw_event_names(uuid) from public, anon;
grant execute on function public.withdraw_event_names(uuid) to authenticated;

/**
 * The back office's list (data protection officer only): requests waiting, then the last 50
 * decided, each with the event and who runs it. Never a child's name: none is stored here.
 */
create function public.event_name_requests_review() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer reviews these' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'switch_on', public.legal_switch_on('child_names_at_events'),
    'requests', (select coalesce(jsonb_agg(x.j order by x.waiting desc, x.at desc), '[]')
      from (select r.status = 'asked' as waiting, coalesce(r.decided_at, r.asked_at) as at,
                   public.event_name_request_json(r) || jsonb_build_object(
                     'event', c.name, 'event_id', c.id, 'official', c.official,
                     'organiser', coalesce(o.name, 'Robots For All'),
                     'opens_at', c.opens_at, 'closes_at', c.closes_at) as j
              from public.event_name_requests r
              join public.competitions c on c.id = r.competition_id
              left join public.organisations o on o.id = c.organisation_id
             where r.status = 'asked'
                or r.id in (select d.id from public.event_name_requests d
                             where d.status <> 'asked'
                             order by coalesce(d.decided_at, d.asked_at) desc limit 50)) x));
end
$$;
revoke all on function public.event_name_requests_review() from public, anon;
grant execute on function public.event_name_requests_review() to authenticated;

/**
 * The data protection officer's decision (EN-3), always with a reason. Approving may lower the
 * name level, drop places or shorten the days, never raise them. Names then show until the
 * event's end plus the days. A body outside South Africa waits for the lawyer's transfer check.
 */
create function public.decide_event_names(p_id uuid, p_approve boolean, p_reason text,
  p_level text default null, p_places text[] default null, p_days integer default null)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_req public.event_name_requests;
  v_level text;
  v_places text[];
  v_days integer;
  v_end timestamptz;
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer decides these' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'give a reason for the decision' using errcode = '22023';
  end if;
  select * into v_req from public.event_name_requests where id = p_id for update;
  if v_req.id is null or v_req.status <> 'asked' then
    raise exception 'this request is not waiting for a decision' using errcode = '22023';
  end if;
  if not p_approve then
    update public.event_name_requests
       set status = 'refused', decided_by = auth.uid(), decided_at = now(),
           decision_reason = btrim(p_reason)
     where id = p_id;
    perform public.write_audit('events.names_refused', 'competitions:' || v_req.competition_id,
      jsonb_build_object('request', p_id), jsonb_build_object('reason', btrim(p_reason)), null);
    return;
  end if;
  if not public.legal_switch_on('child_names_at_events') then
    raise exception 'the legal switch is off: nothing can be approved' using errcode = '22023';
  end if;
  if v_req.outside_sa then
    raise exception 'names sent outside South Africa wait for the lawyer''s transfer check'
      using errcode = '22023';
  end if;
  v_level := coalesce(p_level, v_req.name_level);
  v_places := coalesce(p_places, v_req.places);
  v_days := coalesce(p_days, v_req.days);
  if public.event_name_rank(v_level) is null
     or public.event_name_rank(v_level) > public.event_name_rank(v_req.name_level) then
    raise exception 'the name level can only stay the same or go lower' using errcode = '22023';
  end if;
  if cardinality(v_places) = 0 or not (v_places <@ v_req.places) then
    raise exception 'places can only be kept or dropped' using errcode = '22023';
  end if;
  if v_days < 1 or v_days > v_req.days then
    raise exception 'days can only stay the same or get fewer' using errcode = '22023';
  end if;
  select greatest(c.closes_at, now()) into v_end
    from public.competitions c where c.id = v_req.competition_id;
  update public.event_name_requests
     set status = 'approved', name_level = v_level, places = v_places, days = v_days,
         other_bodies = case when 'other_body' = any (v_places) then other_bodies end,
         decided_by = auth.uid(), decided_at = now(), decision_reason = btrim(p_reason),
         names_until = coalesce(v_end, now()) + make_interval(days => v_days)
   where id = p_id;
  perform public.write_audit('events.names_approved', 'competitions:' || v_req.competition_id,
    jsonb_build_object('request', p_id, 'name_level', v_req.name_level, 'places', v_req.places,
      'days', v_req.days),
    jsonb_build_object('name_level', v_level, 'places', v_places, 'days', v_days,
      'reason', btrim(p_reason)),
    null);
end
$$;
revoke all on function public.decide_event_names(uuid, boolean, text, text, text[], integer)
  from public, anon;
grant execute on function public.decide_event_names(uuid, boolean, text, text, text[], integer)
  to authenticated;
