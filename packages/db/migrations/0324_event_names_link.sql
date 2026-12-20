-- Children's names at events, EN-a2 (docs/specs/event-names.md EN-2), on top of 0319 and 0322.
--
-- A document with the request, as a link (owner decision 2026-12-20): the organiser may add a
-- link to the rules that need names (for example a governing body's published rules), instead
-- of uploading a file. Only an https:// web address, at most 500 characters, without spaces or
-- markup; the organiser and the data protection officer see it, and it is in the audit log.
-- Nothing is fetched from it, and no file is stored.

alter table public.event_name_requests
  add column rules_link text
    check (rules_link is null or (char_length(rules_link) between 12 and 500
                                  and rules_link ~ '^https://[^[:space:]<>"''`]+$'));

/** Is this a link a request may carry? Internal. */
create function public.event_names_link_ok(p_link text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_link is not null and char_length(p_link) between 12 and 500
     and p_link ~ '^https://[^[:space:]<>"''`]+$'
$$;
revoke all on function public.event_names_link_ok(text) from public, anon, authenticated;

/** A request as the organiser and the back office see it, now with its transfer check and rules link (0324). Internal. */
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
    'rules_link', r.rules_link,
    'transfer_check', (select jsonb_build_object('reference', x.reference,
                                                 'recorded_at', x.recorded_at)
                         from public.event_name_transfer_checks x where x.request_id = r.id))
$$;
revoke all on function public.event_name_request_json(public.event_name_requests)
  from public, anon, authenticated;

/** The organiser asks to show children's names (as 0319), now with an optional rules link (EN-2). */
create or replace function public.ask_event_names(p_comp uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_places text[];
  v_bodies text := nullif(btrim(coalesce(p ->> 'other_bodies', '')), '');
  v_link text := nullif(btrim(coalesce(p ->> 'rules_link', '')), '');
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
  if v_link is not null and not public.event_names_link_ok(v_link) then
    raise exception 'the rules link must be a web address starting with https://'
      using errcode = '22023';
  end if;
  insert into public.event_name_requests (competition_id, justification, places, name_level,
    days, other_bodies, outside_sa, rules_link, asked_by)
  values (p_comp, btrim(p ->> 'justification'), v_places, coalesce(p ->> 'name_level', 'first'),
    coalesce((p ->> 'days')::integer, 90), v_bodies,
    v_bodies is not null and coalesce((p ->> 'outside_sa')::boolean, false), v_link, v_user)
  returning id into v_id;
  perform public.write_audit('events.names_asked', 'competitions:' || p_comp, null,
    jsonb_build_object('request', v_id, 'places', v_places,
      'name_level', coalesce(p ->> 'name_level', 'first'),
      'days', coalesce((p ->> 'days')::integer, 90), 'rules_link', v_link), null);
  return v_id;
end
$$;
revoke all on function public.ask_event_names(uuid, jsonb) from public, anon;
grant execute on function public.ask_event_names(uuid, jsonb) to authenticated;
