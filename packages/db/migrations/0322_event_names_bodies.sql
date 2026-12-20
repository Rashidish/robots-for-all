-- Children's names at events, EN-c (docs/specs/event-names.md EN-7; lawyer review §3.7), on top
-- of 0319 and 0320.
--
-- Names sent to another body (a district, a national body, an international competition) are
-- named in the request (0319) and in the parent's question (0320, which also says we can't
-- remove a name from another body's own site).
-- A body outside South Africa (POPIA s72): the request can't be approved until the lawyer's
--   check of that transfer is recorded for it. The data protection officer records it, with the
--   reference of the lawyer's written advice; it is audited (events.names_transfer_checked) and
--   can't be changed afterwards. Parents are told the body is outside South Africa.
-- Nothing here stores anything about a child.

create table public.event_name_transfer_checks (
  request_id uuid primary key references public.event_name_requests (id) on delete cascade,
  reference text not null check (char_length(btrim(reference)) between 5 and 300),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now()
);
alter table public.event_name_transfer_checks enable row level security;
revoke all on public.event_name_transfer_checks from public, anon, authenticated;

/** A request as the organiser and the back office see it, now with its transfer check. Internal. */
create or replace function public.event_name_request_json(r public.event_name_requests)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'status', r.status, 'justification', r.justification, 'places', r.places,
    'name_level', r.name_level, 'days', r.days, 'other_bodies', r.other_bodies,
    'outside_sa', r.outside_sa, 'asked_at', r.asked_at, 'decided_at', r.decided_at,
    'decision_reason', r.decision_reason, 'names_until', r.names_until,
    'transfer_check', (select jsonb_build_object('reference', x.reference,
                                                 'recorded_at', x.recorded_at)
                         from public.event_name_transfer_checks x where x.request_id = r.id))
$$;
revoke all on function public.event_name_request_json(public.event_name_requests)
  from public, anon, authenticated;

/**
 * The data protection officer records the lawyer's check of sending names outside South Africa
 * for one waiting request (EN-7), with the reference of the lawyer's written advice.
 */
create function public.record_event_names_transfer_check(p_id uuid, p_reference text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_req public.event_name_requests;
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer records this' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reference, ''))) not between 5 and 300 then
    raise exception 'give the reference of the lawyer''s written advice (5 to 300 characters)'
      using errcode = '22023';
  end if;
  select * into v_req from public.event_name_requests where id = p_id for update;
  if v_req.id is null or v_req.status <> 'asked' then
    raise exception 'this request is not waiting for a decision' using errcode = '22023';
  end if;
  if not v_req.outside_sa then
    raise exception 'only names sent outside South Africa need a transfer check'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.event_name_transfer_checks where request_id = p_id) then
    raise exception 'the transfer check is already recorded' using errcode = '22023';
  end if;
  insert into public.event_name_transfer_checks (request_id, reference, recorded_by)
  values (p_id, btrim(p_reference), auth.uid());
  perform public.write_audit('events.names_transfer_checked',
    'competitions:' || v_req.competition_id, null,
    jsonb_build_object('request', p_id, 'bodies', v_req.other_bodies,
      'reference', btrim(p_reference)),
    null);
end
$$;
revoke all on function public.record_event_names_transfer_check(uuid, text) from public, anon;
grant execute on function public.record_event_names_transfer_check(uuid, text) to authenticated;

/**
 * The data protection officer's decision (as 0319). A body outside South Africa now needs the
 * lawyer's transfer check recorded first, unless the approval drops sending names to it.
 */
create or replace function public.decide_event_names(p_id uuid, p_approve boolean, p_reason text,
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
  if v_req.outside_sa and 'other_body' = any (v_places)
     and not exists (select 1 from public.event_name_transfer_checks where request_id = p_id) then
    raise exception 'names sent outside South Africa wait for the lawyer''s transfer check'
      using errcode = '22023';
  end if;
  select greatest(c.closes_at, now()) into v_end
    from public.competitions c where c.id = v_req.competition_id;
  update public.event_name_requests
     set status = 'approved', name_level = v_level, places = v_places, days = v_days,
         other_bodies = case when 'other_body' = any (v_places) then other_bodies end,
         outside_sa = outside_sa and 'other_body' = any (v_places),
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

/** For a parent's Children page (as 0320), now saying whether the body is outside South Africa. */
create or replace function public.my_children_event_names() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'request', r.id, 'learner', g.learner_id, 'event', c.name,
           'organiser', coalesce(o.name, 'Robots For All'), 'places', r.places,
           'name_level', r.name_level, 'names_until', r.names_until,
           'other_bodies', r.other_bodies, 'outside_sa', r.outside_sa, 'yes', a.yes)
           order by r.names_until, c.name), '[]'::jsonb)
    from public.learner_guardians g
    join public.event_name_requests r on r.status = 'approved' and r.names_until > now()
    join public.competitions c on c.id = r.competition_id
    left join public.organisations o on o.id = c.organisation_id
    left join public.event_name_answers a on a.request_id = r.id and a.learner_id = g.learner_id
   where g.user_id = public.current_adult()
     and public.legal_switch_on('child_names_at_events')
     and g.learner_id in (select public.event_name_learners(r.competition_id))
$$;
