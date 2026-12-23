-- Resilience and security RS-g3b1 (docs/specs/resilience-security.md RS-23, RS-25): critical
-- telemetry alerts on WhatsApp as well as email, to owners who gave and verified their own phone
-- number on Capacity. The number is checked with a six-digit code sent to it on WhatsApp (15
-- minutes, five tries, kept only as a hash once sent). A critical alert is texted once when it
-- opens and once to the second contacts if nobody acknowledges it in 30 minutes; warnings and
-- cleared notices stay email only. The message names the figure and how much, never a person
-- (RS-24). SMS waits for the owner's choice of provider (ADR-0021, RS-g3b2).
--
-- Kept: per owner, their own phone number, whether it is verified and the pending code. Legal
-- basis: the owner's consent, given by entering their own number for this one purpose; it is
-- removed when they remove it, when their account is deleted, or within five minutes of their
-- no longer being an owner. Never used for anything else, never shown in full on the page.

alter table public.telemetry_alerts
  add column texted_at timestamptz,
  add column escalation_texted_at timestamptz;

create table public.telemetry_alert_phones (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- The pending code: in clear only until the notify service has sent it, then the hash only.
  code_hash bytea,
  code_to_send text check (code_to_send ~ '^[0-9]{6}$'),
  code_expires_at timestamptz,
  tries smallint not null default 0,
  verified_at timestamptz,
  set_at timestamptz not null default now()
);

alter table public.telemetry_alert_phones enable row level security;
revoke all on public.telemetry_alert_phones from public, anon, authenticated;

/** A phone number in E.164: spaces, dashes and brackets taken out; a South African 0 becomes +27. */
create function public.telemetry_phone_normal(p_phone text) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when v ~ '^0[1-9][0-9]{8}$' then '+27' || substr(v, 2)
    when v ~ '^00[1-9]' then '+' || substr(v, 3)
    else v end
  from (select regexp_replace(coalesce(p_phone, ''), '[\s\-().]', '', 'g') as v) x
$$;

/** The number with all but its last three digits hidden, for the page. */
create function public.telemetry_phone_masked(p_phone text) returns text
language sql immutable
set search_path = ''
as $$
  select substr(p_phone, 1, 3) || repeat('•', greatest(length(p_phone) - 6, 0)) || right(p_phone, 3)
$$;

/**
 * Sets the signed-in owner's own phone for critical alerts and queues a code to it on WhatsApp.
 * A new code at most once a minute. The number is unverified (and gets no alerts) until the code
 * is entered. Owners; audited without the number.
 */
create function public.set_telemetry_alert_phone(p_phone text, p_now timestamptz default now())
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
      (user_id, phone, code_hash, code_to_send, code_expires_at, tries, verified_at, set_at)
    values (auth.uid(), v_phone, sha256(convert_to(v_code, 'UTF8')), v_code,
            p_now + interval '15 minutes', 0, null, p_now)
    on conflict (user_id) do update
      set phone = excluded.phone, code_hash = excluded.code_hash,
          code_to_send = excluded.code_to_send, code_expires_at = excluded.code_expires_at,
          tries = 0, verified_at = null, set_at = excluded.set_at;
  perform public.write_audit('telemetry.phone', 'user:' || auth.uid()::text, null,
    jsonb_build_object('phone', public.telemetry_phone_masked(v_phone), 'verified', false), null);
end
$$;

/**
 * Checks the code the owner received. True when it matched (the number is verified); false when
 * not. After five wrong codes, or 15 minutes, a new code is needed. Owners; audited when verified.
 */
create function public.verify_telemetry_alert_phone(p_code text, p_now timestamptz default now())
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.telemetry_alert_phones;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner verifies a phone for alerts' using errcode = '42501';
  end if;
  select * into r from public.telemetry_alert_phones p where p.user_id = auth.uid() for update;
  if r.user_id is null or r.verified_at is not null or r.code_hash is null then
    raise exception 'ask for a code first' using errcode = '22023';
  end if;
  if r.code_expires_at <= p_now or r.tries >= 5 then
    raise exception 'that code has expired: ask for a new one' using errcode = '22023';
  end if;
  if r.code_hash <> sha256(convert_to(btrim(coalesce(p_code, '')), 'UTF8')) then
    update public.telemetry_alert_phones set tries = tries + 1 where user_id = auth.uid();
    return false;
  end if;
  update public.telemetry_alert_phones
     set verified_at = p_now, code_hash = null, code_to_send = null, code_expires_at = null, tries = 0
   where user_id = auth.uid();
  perform public.write_audit('telemetry.phone', 'user:' || auth.uid()::text, null,
    jsonb_build_object('phone', public.telemetry_phone_masked(r.phone), 'verified', true), null);
  return true;
end
$$;

/** Removes the signed-in owner's phone for alerts. Owners; audited. */
create function public.clear_telemetry_alert_phone() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner removes a phone for alerts' using errcode = '42501';
  end if;
  delete from public.telemetry_alert_phones where user_id = auth.uid();
  if found then
    perform public.write_audit('telemetry.phone', 'user:' || auth.uid()::text, null, null, null);
  end if;
end
$$;

/** The signed-in owner's own phone for alerts, masked, and where it stands. Owners. */
create function public.telemetry_alert_phone_mine(p_now timestamptz default now())
returns table (phone text, verified boolean, code_pending boolean, code_sent boolean)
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
           p.code_hash is not null and p.code_to_send is null
      from public.telemetry_alert_phones p where p.user_id = auth.uid();
end
$$;

/**
 * The codes to send now (the notify service). First removes the numbers of people who are no
 * longer owners, and numbers never verified within a day.
 */
create function public.telemetry_alert_phone_codes_due(p_now timestamptz default now())
returns table (user_id uuid, phone text, code text)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.telemetry_alert_phones p
   where p.user_id not in (select o.user_id from public.telemetry_owner_ids() o)
      or (p.verified_at is null and p.set_at <= p_now - interval '1 day');
  return query
    select p.user_id, p.phone, p.code_to_send from public.telemetry_alert_phones p
     where p.code_to_send is not null and p.code_expires_at > p_now
     order by p.set_at;
end
$$;

/** A code went (or can never go): only its hash is kept from now on. The notify service. */
create function public.telemetry_alert_phone_code_sent(p_user uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.telemetry_alert_phones set code_to_send = null where user_id = p_user
$$;

/** The owners who are first (1) or second (2) contacts; every owner when none of that rank is set. */
create function public.telemetry_contact_ids(p_rank smallint) returns table (user_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select o.user_id from public.telemetry_owner_ids() o
   where exists (select 1 from public.telemetry_alert_contacts c
                  where c.user_id = o.user_id and c.rank = p_rank)
      or not exists (select 1 from public.telemetry_alert_contacts c
                       join public.telemetry_owner_ids() o2 on o2.user_id = c.user_id
                      where c.rank = p_rank)
$$;

/**
 * Critical alerts to text now, with the verified phones of their contacts (the notify service).
 * 'opened': open, critical, not acknowledged and not yet texted. 'escalated': still not
 * acknowledged 30 minutes after it was first texted or emailed, to the second contacts. Only
 * alerts with someone to text are listed.
 */
create function public.telemetry_alert_texts_due(p_now timestamptz default now())
returns table (alert_id bigint, kind text, about text, unit text, quota numeric, value numeric,
               phones text[])
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_first text[];
  v_second text[];
begin
  select coalesce(array_agg(distinct p.phone order by p.phone), '{}') into v_first
    from public.telemetry_contact_ids(1::smallint) c
    join public.telemetry_alert_phones p on p.user_id = c.user_id and p.verified_at is not null;
  select coalesce(array_agg(distinct p.phone order by p.phone), '{}') into v_second
    from public.telemetry_contact_ids(2::smallint) c
    join public.telemetry_alert_phones p on p.user_id = c.user_id and p.verified_at is not null;
  return query
    select x.a_id, x.a_kind, x.a_about, x.a_unit, x.a_quota, x.a_value, x.a_phones from (
      select a.id as a_id, 'opened'::text as a_kind, m.about as a_about, m.unit as a_unit,
             m.quota as a_quota, a.last_value as a_value, v_first as a_phones
        from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
       where a.cleared_at is null and a.severity = 'critical' and a.acknowledged_at is null
         and a.texted_at is null and a.escalation_texted_at is null
      union all
      select a.id, 'escalated', m.about, m.unit, m.quota, a.last_value, v_second
        from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
       where a.cleared_at is null and a.severity = 'critical' and a.acknowledged_at is null
         and a.escalation_texted_at is null
         and coalesce(a.texted_at, a.notified_at) <= p_now - interval '30 minutes'
    ) x
     where cardinality(x.a_phones) > 0
     order by x.a_id, x.a_kind;
end
$$;

/** Marks one alert's text sent (the notify service). */
create function public.telemetry_alert_texted(p_alert bigint, p_kind text,
                                              p_now timestamptz default now())
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_kind = 'opened' then
    update public.telemetry_alerts set texted_at = p_now where id = p_alert and texted_at is null;
  elsif p_kind = 'escalated' then
    update public.telemetry_alerts set escalation_texted_at = p_now
     where id = p_alert and escalation_texted_at is null;
  else
    raise exception 'unknown kind' using errcode = '22023';
  end if;
end
$$;

revoke all on function public.telemetry_phone_normal(text), public.telemetry_phone_masked(text),
  public.set_telemetry_alert_phone(text, timestamptz),
  public.verify_telemetry_alert_phone(text, timestamptz), public.clear_telemetry_alert_phone(),
  public.telemetry_alert_phone_mine(timestamptz), public.telemetry_alert_phone_codes_due(timestamptz),
  public.telemetry_alert_phone_code_sent(uuid), public.telemetry_contact_ids(smallint),
  public.telemetry_alert_texts_due(timestamptz), public.telemetry_alert_texted(bigint, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_telemetry_alert_phone(text, timestamptz),
  public.verify_telemetry_alert_phone(text, timestamptz), public.clear_telemetry_alert_phone(),
  public.telemetry_alert_phone_mine(timestamptz) to authenticated;
grant execute on function public.telemetry_alert_phone_codes_due(timestamptz),
  public.telemetry_alert_phone_code_sent(uuid), public.telemetry_alert_texts_due(timestamptz),
  public.telemetry_alert_texted(bigint, text, timestamptz) to service_role;
