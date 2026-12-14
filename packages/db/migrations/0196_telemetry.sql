-- Resilience and security RS-g1 (docs/specs/resilience-security.md RS-5, RS-21, RS-22, RS-25, RS-26):
-- the database side of telemetry. Figures about the platform (never about a person) arrive as
-- readings; each figure has one set of watermarks (a plan quota with warning and critical
-- percentages, or "any value is critical" for security signals); a reading over a watermark opens
-- one alert per figure, repeats are grouped onto it, and it clears when the figure falls back.
-- Owners see the figures and alerts (the capacity view, RS-5) and acknowledge alerts. The job that
-- pulls figures from Cloudflare and Supabase (RS-g2) and sending alerts through notify (RS-g3)
-- come next. Readings and alerts are kept 90 days.

create table public.telemetry_metrics (
  id text primary key check (id ~ '^[a-z][a-z0-9_]*\.[a-z0-9_]+$'),
  source text not null check (source in ('cloudflare', 'supabase', 'services', 'security')),
  unit text not null check (unit in ('count', 'bytes', 'ms', 'rand', 'percent')),
  about text not null check (char_length(about) between 5 and 200),
  -- The plan's limit for this figure, set by an owner from the provider's plan page; null until set.
  quota numeric check (quota > 0),
  warning_pct numeric not null default 80 check (warning_pct > 0 and warning_pct <= 100),
  critical_pct numeric not null default 100 check (critical_pct >= warning_pct and critical_pct <= 1000),
  -- Security signals (RS-18, RS-22): any value above zero is critical, whatever the quota.
  security boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.telemetry_readings (
  metric text not null references public.telemetry_metrics (id) on delete cascade,
  at timestamptz not null default now(),
  value numeric not null check (value >= 0),
  primary key (metric, at)
);

create table public.telemetry_alerts (
  id bigint generated always as identity primary key,
  metric text not null references public.telemetry_metrics (id) on delete cascade,
  severity text not null check (severity in ('warning', 'critical')),
  opened_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  cleared_at timestamptz,
  last_value numeric not null,
  peak numeric not null,
  repeats integer not null default 1,
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users (id) on delete set null,
  -- When the alert (or its rise to critical) was last sent on; RS-g3 sends and sets it.
  notified_at timestamptz
);
-- One open alert per figure: repeats are grouped onto it (RS-25).
create unique index telemetry_alerts_one_open on public.telemetry_alerts (metric)
  where cleared_at is null;
create index telemetry_alerts_opened on public.telemetry_alerts (opened_at);

alter table public.telemetry_metrics enable row level security;
alter table public.telemetry_readings enable row level security;
alter table public.telemetry_alerts enable row level security;
revoke all on public.telemetry_metrics, public.telemetry_readings, public.telemetry_alerts
  from public, anon, authenticated;

insert into public.telemetry_metrics (id, source, unit, about, security) values
  ('cloudflare.requests', 'cloudflare', 'count', 'Requests to the site and Workers in the last 24 hours', false),
  ('cloudflare.worker_errors', 'cloudflare', 'count', 'Worker errors in the last 24 hours', false),
  ('cloudflare.worker_cpu_ms', 'cloudflare', 'ms', 'Highest Worker CPU time per request in the last hour', false),
  ('cloudflare.bandwidth', 'cloudflare', 'bytes', 'Data served in the last 24 hours', false),
  ('cloudflare.firewall_events', 'cloudflare', 'count', 'Firewall and bot events in the last hour', false),
  ('supabase.connections', 'supabase', 'count', 'Database connections now', false),
  ('supabase.db_size', 'supabase', 'bytes', 'Database size', false),
  ('supabase.slow_queries', 'supabase', 'count', 'Queries slower than one second in the last hour', false),
  ('supabase.auth_events', 'supabase', 'count', 'Sign-ins and sign-ups in the last hour', false),
  ('services.queue_length', 'services', 'count', 'Batch work waiting (messages, certificates, reruns)', false),
  ('services.refused_calls', 'services', 'count', 'Calls refused by module limits in the last hour', false),
  ('services.ai_spend', 'services', 'rand', 'AI spend this month', false),
  ('services.message_spend', 'services', 'rand', 'WhatsApp, SMS and email spend this month', false),
  ('security.admin_new_country', 'security', 'count', 'Back-office sign-ins from a new country in the last hour', true),
  ('security.bulk_reads', 'security', 'count', 'Unusually large reads or exports in the last hour', true),
  ('security.new_admin_role', 'security', 'count', 'Back-office roles granted in the last hour', true);

/** The level a value reaches against a figure's watermarks: none, warning or critical. */
create function public.telemetry_level(p_metric public.telemetry_metrics, p_value numeric)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_metric.security then case when p_value > 0 then 'critical' else 'none' end
    when p_metric.quota is null then 'none'
    when p_value * 100 >= p_metric.quota * p_metric.critical_pct then 'critical'
    when p_value * 100 >= p_metric.quota * p_metric.warning_pct then 'warning'
    else 'none'
  end
$$;

/**
 * One reading (the telemetry job, service role only). Opens an alert when the figure crosses a
 * watermark, groups repeats onto the open alert, raises it to critical (to be sent again), and
 * clears it when the figure falls back. Returns the level.
 */
create function public.record_reading(p_metric text, p_value numeric, p_at timestamptz default now())
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.telemetry_metrics;
  a public.telemetry_alerts;
  v_level text;
begin
  select * into m from public.telemetry_metrics where id = p_metric;
  if m.id is null then raise exception 'no such figure' using errcode = '22023'; end if;
  if p_value is null or p_value < 0 then
    raise exception 'a reading is zero or more' using errcode = '22023';
  end if;
  insert into public.telemetry_readings (metric, at, value) values (m.id, p_at, p_value)
    on conflict (metric, at) do update set value = excluded.value;
  v_level := public.telemetry_level(m, p_value);
  select * into a from public.telemetry_alerts where metric = m.id and cleared_at is null for update;
  if v_level = 'none' then
    if a.id is not null then
      update public.telemetry_alerts set cleared_at = p_at, last_value = p_value, last_seen_at = p_at
       where id = a.id;
    end if;
  elsif a.id is null then
    insert into public.telemetry_alerts (metric, severity, opened_at, last_seen_at, last_value, peak)
      values (m.id, v_level, p_at, p_at, p_value, p_value);
  else
    update public.telemetry_alerts
       set severity = v_level,
           last_value = p_value,
           peak = greatest(peak, p_value),
           last_seen_at = p_at,
           repeats = repeats + 1,
           -- A rise from warning to critical is a new thing to tell the admins (RS-23).
           notified_at = case when a.severity = 'warning' and v_level = 'critical' then null
                              else notified_at end,
           acknowledged_at = case when a.severity = 'warning' and v_level = 'critical' then null
                                  else acknowledged_at end,
           acknowledged_by = case when a.severity = 'warning' and v_level = 'critical' then null
                                  else acknowledged_by end
     where id = a.id;
  end if;
  return v_level;
end
$$;

/** Several readings at once: [{ "metric": "…", "value": 123 }] (the telemetry job). */
create function public.record_readings(p_readings jsonb) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  r jsonb;
  n integer := 0;
begin
  if jsonb_typeof(p_readings) <> 'array' or jsonb_array_length(p_readings) > 100 then
    raise exception 'give at most 100 readings as a list' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_readings) loop
    perform public.record_reading(r ->> 'metric', (r ->> 'value')::numeric);
    n := n + 1;
  end loop;
  return n;
end
$$;

/** Figures the database can give about itself (the telemetry job adds them to its readings). */
create function public.telemetry_db_figures()
returns table (metric text, value numeric)
language sql stable security definer
set search_path = ''
as $$
  select 'supabase.db_size', pg_catalog.pg_database_size(pg_catalog.current_database())::numeric
  union all
  select 'supabase.connections', count(*)::numeric from pg_catalog.pg_stat_activity
   where datname = pg_catalog.current_database()
  union all
  select 'security.new_admin_role', count(*)::numeric from public.audit_log
   where action in ('role.grant', 'role.bootstrap') and at > now() - interval '1 hour'
$$;

/** Readings and cleared alerts older than 90 days go (RS-26); the job runs it daily. */
create function public.telemetry_prune() returns void
language sql security definer
set search_path = ''
as $$
  delete from public.telemetry_readings where at < now() - interval '90 days';
  delete from public.telemetry_alerts where cleared_at < now() - interval '90 days';
$$;

/** The capacity view (RS-5, RS-26): each figure's latest value against its watermarks. Owners. */
create function public.telemetry_now()
returns table (metric text, source text, unit text, about text, quota numeric, warning_pct numeric,
               critical_pct numeric, security boolean, value numeric, at timestamptz, level text,
               alert_id bigint, alert_severity text, acknowledged boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select m.id, m.source, m.unit, m.about, m.quota, m.warning_pct, m.critical_pct, m.security,
           r.value, r.at,
           case when r.value is null then 'none' else public.telemetry_level(m, r.value) end,
           a.id, a.severity, a.acknowledged_at is not null
      from public.telemetry_metrics m
      left join lateral (select x.value, x.at from public.telemetry_readings x
                          where x.metric = m.id order by x.at desc limit 1) r on true
      left join public.telemetry_alerts a on a.metric = m.id and a.cleared_at is null
     order by m.source, m.id;
end
$$;

/** Alerts of the last p_days days, open first (RS-26). Owners. */
create function public.telemetry_alerts_list(p_days integer default 90)
returns table (id bigint, metric text, severity text, opened_at timestamptz, last_seen_at timestamptz,
               cleared_at timestamptz, last_value numeric, peak numeric, repeats integer,
               acknowledged_at timestamptz, acknowledged_by_email text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select a.id, a.metric, a.severity, a.opened_at, a.last_seen_at, a.cleared_at, a.last_value,
           a.peak, a.repeats, a.acknowledged_at, u.email::text
      from public.telemetry_alerts a
      left join auth.users u on u.id = a.acknowledged_by
     where a.opened_at > now() - make_interval(days => least(greatest(p_days, 1), 90))
     order by (a.cleared_at is null) desc, a.opened_at desc;
end
$$;

/** Set a figure's quota and watermarks (RS-22). Owners, with a reason; in the audit log. */
create function public.set_telemetry_watermark(p_metric text, p_quota numeric, p_warning_pct numeric,
                                               p_critical_pct numeric, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare m public.telemetry_metrics;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes watermarks' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select * into m from public.telemetry_metrics where id = p_metric;
  if m.id is null then raise exception 'no such figure' using errcode = '22023'; end if;
  update public.telemetry_metrics
     set quota = p_quota, warning_pct = coalesce(p_warning_pct, 80),
         critical_pct = coalesce(p_critical_pct, 100), updated_by = auth.uid(), updated_at = now()
   where id = m.id;
  perform public.write_audit('telemetry.watermark', 'metric:' || m.id,
    jsonb_build_object('quota', m.quota, 'warning_pct', m.warning_pct, 'critical_pct', m.critical_pct),
    jsonb_build_object('quota', p_quota, 'warning_pct', coalesce(p_warning_pct, 80),
                       'critical_pct', coalesce(p_critical_pct, 100)),
    btrim(p_reason));
end
$$;

/** Acknowledge an open alert: someone is on it (RS-25, RS-26). Owners; in the audit log. */
create function public.acknowledge_telemetry_alert(p_alert bigint) returns void
language plpgsql security definer
set search_path = ''
as $$
declare a public.telemetry_alerts;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner acknowledges alerts' using errcode = '42501';
  end if;
  update public.telemetry_alerts set acknowledged_at = now(), acknowledged_by = auth.uid()
   where id = p_alert and cleared_at is null and acknowledged_at is null
   returning * into a;
  if a.id is null then
    raise exception 'no open alert to acknowledge' using errcode = '22023';
  end if;
  perform public.write_audit('telemetry.acknowledge', 'alert:' || a.id::text, null,
    jsonb_build_object('metric', a.metric, 'severity', a.severity), null);
end
$$;

revoke all on function public.telemetry_level(public.telemetry_metrics, numeric),
  public.record_reading(text, numeric, timestamptz), public.record_readings(jsonb),
  public.telemetry_db_figures(), public.telemetry_prune(), public.telemetry_now(),
  public.telemetry_alerts_list(integer),
  public.set_telemetry_watermark(text, numeric, numeric, numeric, text),
  public.acknowledge_telemetry_alert(bigint) from public, anon;
revoke all on function public.record_reading(text, numeric, timestamptz), public.record_readings(jsonb),
  public.telemetry_db_figures(), public.telemetry_prune() from authenticated;
grant execute on function public.record_reading(text, numeric, timestamptz),
  public.record_readings(jsonb), public.telemetry_db_figures(), public.telemetry_prune()
  to service_role;
grant execute on function public.telemetry_now(), public.telemetry_alerts_list(integer),
  public.set_telemetry_watermark(text, numeric, numeric, numeric, text),
  public.acknowledge_telemetry_alert(bigint) to authenticated;
