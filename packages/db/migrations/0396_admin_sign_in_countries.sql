-- Resilience and security RS-b2b (docs/specs/resilience-security.md RS-18, acceptance 5): a
-- back-office sign-in from a country that person has not signed in from before raises a critical
-- alert. The back office (a Cloudflare Worker) reads the country Cloudflare gives the request
-- (request.cf.country, two letters, never the address) right after the second step (MFA) and calls
-- admin_sign_in_country(). The first country a person signs in from sets their baseline and alerts
-- nobody; any later new country is written to the audit log as 'auth.new_country' (who and which
-- country, for the owner to read) and counted, without who, as security.admin_new_country in the
-- database's figures, so it opens a critical alert on the next five-minute run (RS-g3a sends it).
--
-- Kept: per back-office person, the two-letter countries they signed in from and when last; a
-- country not seen for a year is forgotten. Legal basis: legitimate interest in keeping the back
-- office, which can reach children's data, safe (spec RS-18 threat notes). No address, no city.

create table public.admin_sign_in_countries (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Cloudflare's code: ISO 3166-1 alpha-2, 'XX' unknown, 'T1' Tor.
  country text not null check (country ~ '^[A-Z][A-Z0-9]$'),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, country)
);

alter table public.admin_sign_in_countries enable row level security;
revoke all on public.admin_sign_in_countries from public, anon, authenticated;

/**
 * The signed-in back-office person's sign-in country (after MFA). Returns true when it is new for
 * them and they had signed in from somewhere before: the audit log then holds 'auth.new_country'.
 * Countries not seen for a year are forgotten first, so a long-unused one counts as new again.
 */
create function public.admin_sign_in_country(p_country text, p_now timestamptz default now())
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_known int;
begin
  if not public.is_admin() then
    raise exception 'only back-office users with MFA' using errcode = '42501';
  end if;
  if v_country !~ '^[A-Z][A-Z0-9]$' then
    raise exception 'a two-letter country code' using errcode = '22023';
  end if;
  delete from public.admin_sign_in_countries
   where user_id = auth.uid() and last_seen < p_now - interval '365 days';
  update public.admin_sign_in_countries set last_seen = p_now
   where user_id = auth.uid() and country = v_country;
  if found then return false; end if;
  select count(*) into v_known from public.admin_sign_in_countries where user_id = auth.uid();
  insert into public.admin_sign_in_countries (user_id, country, first_seen, last_seen)
    values (auth.uid(), v_country, p_now, p_now);
  if v_known = 0 then return false; end if;
  perform public.write_audit('auth.new_country', v_country, null, null, null);
  return true;
end
$$;

revoke all on function public.admin_sign_in_country(text, timestamptz) from public, anon;
grant execute on function public.admin_sign_in_country(text, timestamptz) to authenticated;

/** The database's figures (0260), with security.admin_new_country from the audit log. */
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
  select 'security.admin_new_country', count(*)::numeric from public.audit_log
   where action = 'auth.new_country' and at > now() - interval '1 hour'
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
