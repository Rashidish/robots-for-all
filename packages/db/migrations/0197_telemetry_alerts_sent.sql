-- Resilience and security RS-g3a (docs/specs/resilience-security.md RS-23 to RS-25): telemetry
-- alerts sent to the back office's owners by email through the notify service. Each alert is sent
-- once when it opens (or rises to critical), once more to the second contacts if a critical alert
-- isn't acknowledged in 30 minutes, and once when it clears. Warnings wait out quiet hours (20:00
-- to 06:00 in South Africa); critical alerts never do. Recipients are owners only, by the email
-- they sign in with. An alert names the figure and how much, never a person (RS-24). The jobs
-- report a heartbeat so the back office shows when one has stopped (RS-25).

alter table public.telemetry_alerts
  add column escalated_at timestamptz,
  add column cleared_notified_at timestamptz;

-- Who is told first (rank 1) and who is told when a critical alert isn't acknowledged (rank 2).
-- With no rank 1 set, every owner is told first; with no rank 2, every owner is told again.
create table public.telemetry_alert_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rank smallint not null check (rank in (1, 2)),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);

-- When each job last ran (RS-25): 'telemetry' (RS-g2) and 'alerts' (this one).
create table public.telemetry_heartbeats (
  job text primary key check (job in ('telemetry', 'alerts')),
  at timestamptz not null default now()
);

alter table public.telemetry_alert_contacts enable row level security;
alter table public.telemetry_heartbeats enable row level security;
revoke all on public.telemetry_alert_contacts, public.telemetry_heartbeats
  from public, anon, authenticated;

/** The owners (and super admins) who may receive alerts. */
create function public.telemetry_owner_ids() returns table (user_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select distinct r.user_id from public.admin_roles r where r.role in ('owner', 'super_admin')
$$;

/** True during quiet hours for warnings: 20:00 to 06:00 in South Africa. */
create function public.telemetry_quiet(p_at timestamptz) returns boolean
language sql immutable
set search_path = ''
as $$
  select extract(hour from (p_at at time zone 'Africa/Johannesburg')) >= 20
      or extract(hour from (p_at at time zone 'Africa/Johannesburg')) < 6
$$;

/**
 * The alerts to send now, with their recipients' emails (the notify service, RS-23). kind is
 * 'opened' (new, or risen to critical), 'escalated' (critical, not acknowledged in 30 minutes) or
 * 'cleared'. Contacts still holding a back-office owner role only.
 */
create function public.telemetry_alerts_due(p_now timestamptz default now())
returns table (alert_id bigint, kind text, metric text, about text, unit text, quota numeric,
               severity text,
               value numeric, peak numeric, opened_at timestamptz, cleared_at timestamptz,
               emails text[])
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_first text[];
  v_second text[];
begin
  select coalesce(array_agg(distinct u.email order by u.email), '{}') into v_first
    from public.telemetry_owner_ids() o
    join auth.users u on u.id = o.user_id
   where exists (select 1 from public.telemetry_alert_contacts c where c.user_id = o.user_id and c.rank = 1)
      or not exists (select 1 from public.telemetry_alert_contacts c
                       join public.telemetry_owner_ids() o2 on o2.user_id = c.user_id
                      where c.rank = 1);
  select coalesce(array_agg(distinct u.email order by u.email), '{}') into v_second
    from public.telemetry_owner_ids() o
    join auth.users u on u.id = o.user_id
   where exists (select 1 from public.telemetry_alert_contacts c where c.user_id = o.user_id and c.rank = 2)
      or not exists (select 1 from public.telemetry_alert_contacts c
                       join public.telemetry_owner_ids() o2 on o2.user_id = c.user_id
                      where c.rank = 2);
  return query
    select a.id, 'opened'::text, m.id, m.about, m.unit, m.quota, a.severity, a.last_value, a.peak,
           a.opened_at, a.cleared_at, v_first
      from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
     where a.cleared_at is null and a.notified_at is null
       and (a.severity = 'critical' or not public.telemetry_quiet(p_now))
    union all
    select a.id, 'escalated', m.id, m.about, m.unit, m.quota, a.severity, a.last_value, a.peak,
           a.opened_at, a.cleared_at, v_second
      from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
     where a.cleared_at is null and a.severity = 'critical' and a.acknowledged_at is null
       and a.escalated_at is null and a.notified_at is not null
       and a.notified_at <= p_now - interval '30 minutes'
    union all
    -- Cleared: only for alerts someone was told about; a warning that came and went in quiet
    -- hours is never sent at all.
    select a.id, 'cleared', m.id, m.about, m.unit, m.quota, a.severity, a.last_value, a.peak,
           a.opened_at, a.cleared_at,
           case when a.escalated_at is null then v_first
                else (select coalesce(array_agg(distinct e order by e), '{}')
                        from unnest(v_first || v_second) e) end
      from public.telemetry_alerts a join public.telemetry_metrics m on m.id = a.metric
     where a.cleared_at is not null and a.notified_at is not null
       and a.cleared_notified_at is null
     order by 1, 2;
end
$$;

/** Marks one alert's message sent (the notify service). */
create function public.telemetry_alert_sent(p_alert bigint, p_kind text, p_now timestamptz default now())
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_kind = 'opened' then
    update public.telemetry_alerts set notified_at = p_now where id = p_alert and notified_at is null;
  elsif p_kind = 'escalated' then
    update public.telemetry_alerts set escalated_at = p_now where id = p_alert and escalated_at is null;
  elsif p_kind = 'cleared' then
    update public.telemetry_alerts set cleared_notified_at = p_now
     where id = p_alert and cleared_notified_at is null;
  else
    raise exception 'unknown kind' using errcode = '22023';
  end if;
end
$$;

/** A job ran (RS-25). */
create function public.telemetry_heartbeat(p_job text, p_now timestamptz default now())
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.telemetry_heartbeats (job, at) values (p_job, p_now)
    on conflict (job) do update set at = excluded.at
$$;

/** When each job last ran, for the back office (owners). */
create function public.telemetry_heartbeats_list()
returns table (job text, at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query select h.job, h.at from public.telemetry_heartbeats h order by h.job;
end
$$;

/** Who receives alerts: every owner, with their rank if one is set. Owners. */
create function public.telemetry_alert_contacts_list()
returns table (user_id uuid, email text, rank smallint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select o.user_id, u.email::text, c.rank
      from public.telemetry_owner_ids() o
      join auth.users u on u.id = o.user_id
      left join public.telemetry_alert_contacts c on c.user_id = o.user_id
     order by c.rank nulls last, u.email;
end
$$;

/** Sets an owner as first (1) or second (2) contact, or clears it (null). Owners; audited. */
create function public.set_telemetry_alert_contact(p_user uuid, p_rank smallint)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before smallint;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets alert contacts' using errcode = '42501';
  end if;
  if not exists (select 1 from public.telemetry_owner_ids() o where o.user_id = p_user) then
    raise exception 'alerts go to owners only' using errcode = '22023';
  end if;
  if p_rank is not null and p_rank not in (1, 2) then
    raise exception 'rank is 1 or 2' using errcode = '22023';
  end if;
  select rank into v_before from public.telemetry_alert_contacts where user_id = p_user;
  if p_rank is null then
    delete from public.telemetry_alert_contacts where user_id = p_user;
  else
    insert into public.telemetry_alert_contacts (user_id, rank, set_by)
      values (p_user, p_rank, auth.uid())
      on conflict (user_id) do update set rank = excluded.rank, set_by = excluded.set_by,
                                          set_at = now();
  end if;
  perform public.write_audit('telemetry.contact', 'user:' || p_user::text,
    jsonb_build_object('rank', v_before), jsonb_build_object('rank', p_rank), null);
end
$$;

revoke all on function public.telemetry_owner_ids(), public.telemetry_quiet(timestamptz),
  public.telemetry_alerts_due(timestamptz), public.telemetry_alert_sent(bigint, text, timestamptz),
  public.telemetry_heartbeat(text, timestamptz), public.telemetry_heartbeats_list(),
  public.telemetry_alert_contacts_list(), public.set_telemetry_alert_contact(uuid, smallint)
  from public, anon;
revoke all on function public.telemetry_owner_ids(), public.telemetry_alerts_due(timestamptz),
  public.telemetry_alert_sent(bigint, text, timestamptz), public.telemetry_heartbeat(text, timestamptz)
  from authenticated;
grant execute on function public.telemetry_alerts_due(timestamptz),
  public.telemetry_alert_sent(bigint, text, timestamptz), public.telemetry_heartbeat(text, timestamptz)
  to service_role;
grant execute on function public.telemetry_heartbeats_list(), public.telemetry_alert_contacts_list(),
  public.set_telemetry_alert_contact(uuid, smallint) to authenticated;
