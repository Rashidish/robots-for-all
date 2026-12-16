-- Resilience and security RS-g2a (docs/specs/resilience-security.md RS-5, RS-21, RS-22): the
-- figures the database already holds about our services, recorded every five minutes with the
-- others (telemetry_record_db, called by the notify Worker), so they need no API tokens.
--
-- services.queue_length: parent messages waiting to go, plus foundation report emails unsent.
-- services.ai_spend: the AI helper's estimated spend this month (helper_month), in rand.
-- services.message_spend: WhatsApp, SMS and email spend this month (channel_month), in rand.
-- supabase.auth_events: sign-ins and sign-ups in the last hour, from Supabase Auth's own audit
--   log where it exists (on the hosted database; not in a bare Postgres).
--
-- services.refused_calls and the Cloudflare figures come from the telemetry job (RS-g2b). Counts
-- only, never who.

/** Sign-ins and sign-ups in the last hour, from Supabase Auth's audit log (0 where it's absent). */
create function public.telemetry_auth_events() returns numeric
language plpgsql stable security definer
set search_path = ''
as $$
declare v numeric := 0;
begin
  if pg_catalog.to_regclass('auth.audit_log_entries') is null then
    return 0;
  end if;
  execute $q$
    select count(*)::numeric from auth.audit_log_entries
     where created_at > now() - interval '1 hour'
       and payload ->> 'action' in ('login', 'user_signedup', 'token_refreshed_with_password')
  $q$ into v;
  return coalesce(v, 0);
end
$$;
revoke all on function public.telemetry_auth_events() from public, anon, authenticated;

create or replace function public.telemetry_db_figures()
returns table (metric text, value numeric)
language sql stable security definer
set search_path = ''
as $$
  select 'supabase.db_size', pg_catalog.pg_database_size(pg_catalog.current_database())::numeric
  union all
  select 'supabase.connections', count(*)::numeric from pg_catalog.pg_stat_activity
   where datname = pg_catalog.current_database()
  union all
  select 'supabase.auth_events', public.telemetry_auth_events()
  union all
  select 'security.new_admin_role', count(*)::numeric from public.audit_log
   where action in ('role.grant', 'role.bootstrap') and at > now() - interval '1 hour'
  union all
  select 'security.bulk_reads', count(*)::numeric from (
    select a.user_id from public.audit_log a
     where a.action = any (public.bulk_read_actions()) and a.at > now() - interval '1 hour'
     group by a.user_id having count(*) > 10
  ) heavy
  union all
  select 'intake.' || k.kind, count(i.id)::numeric
    from (values ('critical'), ('warning'), ('unrecognised')) k (kind)
    left join public.alert_intake i on i.kind = k.kind and i.at > now() - interval '1 hour'
   group by k.kind
  union all
  select 'services.queue_length',
    (select count(*) from public.parent_deliveries where status = 'queued')::numeric
    + (select count(*) from public.foundation_report_mails where sent_at is null)::numeric
  union all
  select 'services.ai_spend',
    coalesce((select m.spend_cents from public.helper_month m
               where m.month = date_trunc('month', public.helper_today())::date), 0)::numeric / 100
  union all
  select 'services.message_spend',
    coalesce((select sum(c.spend_cents) from public.channel_month() c), 0)::numeric / 100
$$;
