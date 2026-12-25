-- Growth engine GE-9 (docs/specs/growth-engine.md §3.3): How you heard about us, an optional
-- choice on the Be a 2027 pilot form (pilot interest PI-2, migration 0428): a talk, an event,
-- LinkedIn, our newsletter, a friend or colleague, or somewhere else.
--   * Counts only: one of six words or nothing, never a tracking link or URL tag, and nothing
--     about where the visitor came from is read.
--   * submit_pilot_interest takes it as p_heard (default null), so the form's old call still
--     works; the body is migration 0428's with the new column. Behind the same pilot_interest
--     legal switch as the rest of the form.

alter table public.pilot_interest
  add column heard text
    check (heard in ('talk', 'event', 'linkedin', 'newsletter', 'friend', 'other'));

drop function public.submit_pilot_interest(text, text, text, text, text, text, text, text, text,
  text);

/**
 * Sends the pilot form. Raises when the switch is off or a limit is hit; a filled honeypot
 * (p_website) returns as if sent and keeps nothing. p_heard is optional (GE-9).
 */
create function public.submit_pilot_interest(
  p_name text, p_organisation text, p_role text, p_email text, p_kind text, p_pilot text,
  p_province text, p_country text, p_consent_version text, p_website text default '',
  p_heard text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_area jsonb := public.request_area();
  v_key text;
  v_hour timestamptz := date_trunc('hour', now());
  v_n int;
begin
  if not public.legal_switch_on('pilot_interest') then
    raise exception 'pilot interest is not open' using errcode = '42501';
  end if;
  if btrim(coalesce(p_website, '')) <> '' then
    return;
  end if;
  if (select count(*) from public.pilot_interest e
      where e.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too many sent just now: try again later' using errcode = '54000';
  end if;
  if (select count(*) from public.pilot_interest e
      where e.email = v_email and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many sent from this email today' using errcode = '54000';
  end if;
  if v_area is not null then
    v_key := concat_ws('|', v_area ->> 'country', v_area ->> 'region', v_area ->> 'city');
    delete from public.pilot_interest_areas a where a.hour < now() - interval '1 day';
    insert into public.pilot_interest_areas as a (area, hour, n) values (v_key, v_hour, 1)
      on conflict (area, hour) do update set n = a.n + 1
      returning a.n into v_n;
    if v_n > 10 then
      raise exception 'too many sent from this area just now: try again later'
        using errcode = '54000';
    end if;
  end if;
  insert into public.pilot_interest
    (name, organisation, role, email, kind, pilot, province, country, consent_version, heard)
  values (btrim(p_name), btrim(p_organisation), btrim(p_role), v_email, p_kind, p_pilot,
    p_province,
    case when p_province = 'outside' then nullif(btrim(coalesce(p_country, '')), '') end,
    p_consent_version, nullif(btrim(coalesce(p_heard, '')), ''));
end
$$;
revoke all on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text, text) from public;
grant execute on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text, text) to anon, authenticated;
