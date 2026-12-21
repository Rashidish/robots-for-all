-- Children's names at events, EN-c2 (docs/specs/event-names.md EN-7, EN-9; lawyer review §3.7),
-- on top of 0319, 0320 and 0322.
--
-- The names file for another body: the event's organiser downloads the names to send to the body
-- the approval names (only children whose parent said Yes, cut to the approved level). Through
-- the certificate service only, which asks send_event_names as the organiser first: it checks
-- the organiser, that the event shows names now, that the approval lists sending names to a body
-- and (outside South Africa) that the lawyer's transfer check is recorded, and logs each
-- download (events.names_sent). The service then reads event_display_names for 'other_body'.
-- Nothing here stores a name; the file leaves the platform, which parents were told (EN-7).

/**
 * The event's organiser asks for the names file for the other body: returns the body (and
 * whether it is outside South Africa) and logs the download, or null when it isn't open.
 */
create function public.send_event_names(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_req public.event_name_requests;
begin
  if public.current_adult() is null or not public.confirms_results(p_comp) then return null; end if;
  if not public.event_names_live(p_comp) then return null; end if;
  select * into v_req from public.event_name_requests
   where competition_id = p_comp and status = 'approved' and 'other_body' = any (places);
  if v_req.id is null or v_req.other_bodies is null then return null; end if;
  if v_req.outside_sa and not exists (select 1 from public.event_name_transfer_checks x
                                       where x.request_id = v_req.id) then
    return null;
  end if;
  perform public.write_audit('events.names_sent', 'competitions:' || p_comp, null,
    jsonb_build_object('request', v_req.id, 'bodies', v_req.other_bodies,
      'consented', (select count(*)::int from public.event_name_answers a
                     where a.request_id = v_req.id and a.yes)),
    null);
  return jsonb_build_object('bodies', v_req.other_bodies, 'outside_sa', v_req.outside_sa,
                            'name_level', v_req.name_level);
end
$$;
revoke all on function public.send_event_names(uuid) from public, anon;
grant execute on function public.send_event_names(uuid) to authenticated;
