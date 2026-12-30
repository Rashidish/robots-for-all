-- Resilience and security RS-g3b2 (docs/specs/resilience-security.md RS-23): critical alerts by
-- SMS for owners without WhatsApp. Owner, 2026-12-30: the SMS provider is BulkSMS (ADR-0021).
-- An owner giving their phone on Capacity chooses WhatsApp (as before) or SMS; the six-digit code
-- and the critical alert texts then go by that channel. The message is the same one line: the
-- figure and how much, never a person (RS-24). Nothing else changes: warnings and cleared
-- notices stay email only, and a phone gets alerts only once verified.
--
-- Kept: one more fact per owner's phone, whether it is reached by SMS. Same legal basis and
-- removal as the phone itself (migration 0401).

alter table public.telemetry_alert_phones
  add column by_sms boolean not null default false;

drop function public.set_telemetry_alert_phone(text, timestamptz);

/**
 * Sets the signed-in owner's own phone for critical alerts, by WhatsApp or by SMS (p_sms), and
 * queues a code to it by that channel. A new code at most once a minute. The number is unverified
 * (and gets no alerts) until the code is entered. Owners; audited without the number.
 */
create function public.set_telemetry_alert_phone(p_phone text, p_now timestamptz default now(),
  p_sms boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_phone text := public.telemetry_phone_normal(p_phone);
  v_code text := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint)
                        % 1000000)::text, 6, '0');
begin
  if not public.has_role('owner') then
    raise exception 'only an owner gives a phone for alerts' using errcode = '42501';
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'a phone number, such as 082 123 4567 or +27 82 123 4567' using errcode = '22023';
  end if;
  if exists (select 1 from public.telemetry_alert_phones p
              where p.user_id = auth.uid() and p.verified_at is null
                and p.set_at > p_now - interval '1 minute') then
    raise exception 'wait a minute before asking for another code' using errcode = '22023';
  end if;
  insert into public.telemetry_alert_phones
      (user_id, phone, code_hash, code_to_send, code_expires_at, tries, verified_at, set_at, by_sms)
    values (auth.uid(), v_phone, sha256(convert_to(v_code, 'UTF8')), v_code,
            p_now + interval '15 minutes', 0, null, p_now, coalesce(p_sms, false))
    on conflict (user_id) do update
      set phone = excluded.phone, code_hash = excluded.code_hash,
          code_to_send = excluded.code_to_send, code_expires_at = excluded.code_expires_at,
          tries = 0, verified_at = null, set_at = excluded.set_at, by_sms = excluded.by_sms;
  perform public.write_audit('telemetry.phone', 'user:' || auth.uid()::text, null,
    jsonb_build_object('phone', public.telemetry_phone_masked(v_phone), 'verified', false,
                       'by_sms', coalesce(p_sms, false)), null);
end
$$;
revoke all on function public.set_telemetry_alert_phone(text, timestamptz, boolean)
  from public, anon;
grant execute on function public.set_telemetry_alert_phone(text, timestamptz, boolean)
  to authenticated;

drop function public.telemetry_alert_phone_mine(timestamptz);

/** The signed-in owner's own phone for alerts, masked, its channel and where it stands. Owners. */
create function public.telemetry_alert_phone_mine(p_now timestamptz default now())
returns table (phone text, verified boolean, code_pending boolean, code_sent boolean,
               by_sms boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select public.telemetry_phone_masked(p.phone), p.verified_at is not null,
           p.code_hash is not null and p.code_expires_at > p_now and p.tries < 5,
           p.code_hash is not null and p.code_to_send is null, p.by_sms
      from public.telemetry_alert_phones p where p.user_id = auth.uid();
end
$$;
revoke all on function public.telemetry_alert_phone_mine(timestamptz) from public, anon;
grant execute on function public.telemetry_alert_phone_mine(timestamptz) to authenticated;

drop function public.telemetry_alert_phone_codes_due(timestamptz);

/**
 * The codes to send now, with the channel (the notify service). First removes the numbers of
 * people who are no longer owners, and numbers never verified within a day.
 */
create function public.telemetry_alert_phone_codes_due(p_now timestamptz default now())
returns table (user_id uuid, phone text, code text, by_sms boolean)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.telemetry_alert_phones p
   where p.user_id not in (select o.user_id from public.telemetry_owner_ids() o)
      or (p.verified_at is null and p.set_at <= p_now - interval '1 day');
  return query
    select p.user_id, p.phone, p.code_to_send, p.by_sms from public.telemetry_alert_phones p
     where p.code_to_send is not null and p.code_expires_at > p_now
     order by p.set_at;
end
$$;
revoke all on function public.telemetry_alert_phone_codes_due(timestamptz)
  from public, anon, authenticated;
grant execute on function public.telemetry_alert_phone_codes_due(timestamptz) to service_role;

drop function public.telemetry_alert_texts_due(timestamptz);

/**
 * Critical alerts to text now (the notify service), with the verified WhatsApp phones and SMS
 * phones of their contacts. 'opened': open, critical, not acknowledged and not yet texted.
 * 'escalated': still not acknowledged 30 minutes after it was first texted or emailed, to the
 * second contacts. Only alerts with someone to text are listed.
 */
create function public.telemetry_alert_texts_due(p_now timestamptz default now())
returns table (alert_id bigint, kind text, about text, unit text, quota numeric, value numeric,
               phones text[], sms_phones text[])
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_first text[];
  v_second text[];
  v_first_sms text[];
  v_second_sms text[];
begin
  select coalesce(array_agg(distinct p.phone order by p.phone) filter (where not p.by_sms), '{}'),
         coalesce(array_agg(distinct p.phone order by p.phone) filter (where p.by_sms), '{}')
    into v_first, v_first_sms
    from public.telemetry_contact_ids(1::smallint) c
    join public.telemetry_alert_phones p on p.user_id = c.user_id and p.verified_at is not null;
  select coalesce(array_agg(distinct p.phone order by p.phone) filter (where not p.by_sms), '{}'),
         coalesce(array_agg(distinct p.phone order by p.phone) filter (where p.by_sms), '{}')
    into v_second, v_second_sms
    from public.telemetry_contact_ids(2::smallint) c
    join public.telemetry_alert_phones p on p.user_id = c.user_id and p.verified_at is not null;
  return query
    select x.a_id, x.a_kind, x.a_about, x.a_unit, x.a_quota, x.a_value, x.a_phones, x.a_sms from (
      select a.id as a_id, 'opened'::text as a_kind, m.about as a_about, m.unit as a_unit,
             m.quota as a_quota, a.last_value as a_value, v_first as a_phones, v_first_sms as a_sms
        from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
       where a.cleared_at is null and a.severity = 'critical' and a.acknowledged_at is null
         and a.texted_at is null and a.escalation_texted_at is null
      union all
      select a.id, 'escalated', m.about, m.unit, m.quota, a.last_value, v_second, v_second_sms
        from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
       where a.cleared_at is null and a.severity = 'critical' and a.acknowledged_at is null
         and a.escalation_texted_at is null
         and coalesce(a.texted_at, a.notified_at) <= p_now - interval '30 minutes'
    ) x
     where cardinality(x.a_phones) + cardinality(x.a_sms) > 0
     order by x.a_id, x.a_kind;
end
$$;
revoke all on function public.telemetry_alert_texts_due(timestamptz)
  from public, anon, authenticated;
grant execute on function public.telemetry_alert_texts_due(timestamptz) to service_role;
