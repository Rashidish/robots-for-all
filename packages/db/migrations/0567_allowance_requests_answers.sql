-- Allowances AL-c (docs/specs/allowances.md AL-10, AL-16), the back office's half: owners list the
-- requests to upgrade and to be sponsored (migration 0566) and answer them, done or declined,
-- with a reason, audited. A sponsor request is matched by hand to a sponsor deal (AL-e); an
-- upgrade waits for prices (AL-f). Asked again after an answer makes a new request.

/** Every request, open ones first, for the back office (owners). */
create function public.allowance_requests_for_back_office()
returns table (id uuid, organisation_id uuid, organisation text, org_kind text, quintile int,
  province text, kind text, allowance text, asked_at timestamptz, status text, answer text,
  answered_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowance requests' using errcode = '42501';
  end if;
  return query
    select r.id, r.organisation_id, o.name, o.kind::text, o.quintile, o.province, r.kind,
           r.allowance, r.asked_at, r.status, r.answer, r.answered_at
      from public.allowance_requests r join public.organisations o on o.id = r.organisation_id
     order by (r.status = 'open') desc, r.asked_at desc
     limit 300;
end
$$;

/** Done (an upgrade or a sponsor arranged) or declined, with a reason (AL-16). */
create function public.answer_allowance_request(p_id uuid, p_done boolean, p_answer text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_req public.allowance_requests;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner answers allowance requests' using errcode = '42501';
  end if;
  if p_answer is null or char_length(btrim(p_answer)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select * into v_req from public.allowance_requests where id = p_id for update;
  if v_req.id is null or v_req.status <> 'open' then
    raise exception 'no such open request' using errcode = '22023';
  end if;
  update public.allowance_requests
     set status = case when p_done then 'done' else 'declined' end,
         answer = btrim(p_answer), answered_by = auth.uid(), answered_at = now()
   where id = p_id;
  perform public.write_audit('allowances.request_answer', 'allowance_requests:' || p_id,
    jsonb_build_object('status', 'open'),
    jsonb_build_object('status', case when p_done then 'done' else 'declined' end),
    btrim(p_answer));
end
$$;

revoke all on function public.allowance_requests_for_back_office(),
  public.answer_allowance_request(uuid, boolean, text) from public, anon;
grant execute on function public.allowance_requests_for_back_office(),
  public.answer_allowance_request(uuid, boolean, text) to authenticated;
