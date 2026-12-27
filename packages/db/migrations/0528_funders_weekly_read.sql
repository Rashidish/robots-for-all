-- Partners and funders register FR-b2c1 (docs/specs/funders-register.md §12a; owner chose option 1
-- on 2026-12-27): the weekly read on its own. A database role of its own, fr_collector, with no
-- login, that can run only the wrappers below: the eight collector functions and the run's
-- heartbeat. Its key is a long-lived token for that role, made once by the owner (docs/deploy.md
-- §5 step 11) and set on the admin Worker as FUNDERS_RUN_KEY; a leaked key can only add cards to
-- check, which a person still approves (FR-18). What the run saves has no person: created_by and
-- the audit rows' user are empty, and the run's own audit row says "funders-weekly-read". Nothing
-- is sent and no AI is called (FR-19, FR-27).
-- Private class (the back office's register, docs/split-classes.json).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fr_collector') then
    create role fr_collector nologin;
  end if;
  -- Supabase's API connects as authenticator and switches to the role in the token.
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant fr_collector to authenticator;
  end if;
end
$$;
grant usage on schema public to fr_collector;

/**
 * The register's check (FR-26), now also passing inside one of the weekly read's wrappers: those
 * set fr.weekly_read for their own transaction, and only a token for fr_collector reaches them.
 */
create or replace function public.fr_require() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if current_setting('fr.weekly_read', true) = 'on'
      and coalesce(auth.jwt() ->> 'role', '') = 'fr_collector' then
    return null;
  end if;
  if not (public.has_role('fundraising') or public.has_role('owner')) then
    raise exception 'the register needs the fundraising or owner role' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

/** Inside a wrapper: the caller's token must be fr_collector's; then the register's check passes. */
create function public.fr_run_begin() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'fr_collector' then
    raise exception 'only the weekly read runs this' using errcode = '42501';
  end if;
  perform set_config('fr.weekly_read', 'on', true);
end
$$;
revoke all on function public.fr_run_begin() from public, anon, authenticated;

/** The plan: feeds and pages not read in six days, at most ten (as Read now). */
create function public.fr_run_plan() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  return public.fr_collect_plan(false, 10);
end
$$;

create function public.fr_run_unseen(p_collector uuid, p_keys text[]) returns setof text
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  return query select k from public.fr_unseen(p_collector, p_keys) k;
end
$$;

create function public.fr_run_mark_seen(p_collector uuid, p_keys text[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  perform public.fr_mark_seen(p_collector, p_keys);
end
$$;

create function public.fr_run_collect_card(p jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  return public.fr_collect_card(p);
end
$$;

create function public.fr_run_collect_low(p jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  perform public.fr_collect_low(p);
end
$$;

create function public.fr_run_collector_checked(p_id uuid, p_status text, p_text text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  perform public.fr_collector_checked(p_id, p_status, p_text);
end
$$;

/** The funding inbox's waiting mail, twenty at a time (as Read now). */
create function public.fr_run_inbox_waiting() returns setof jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  return query select m from public.fr_inbox_waiting(20) m;
end
$$;

create function public.fr_run_inbox_taken(p_id uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  perform public.fr_inbox_taken(p_id, p_status);
end
$$;

/**
 * The run finished: its heartbeat (RS-25; Capacity warns after eight days) and one audit row with
 * what it did. p: { checked, cards, low, problems } (numbers only).
 */
create function public.fr_run_finished(p jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_run_begin();
  perform public.telemetry_heartbeat('funders_read', now());
  perform public.write_audit('funders.weekly_read', 'fr_collectors', null,
    jsonb_build_object('actor', 'funders-weekly-read',
      'checked', coalesce((p ->> 'checked')::int, 0),
      'cards', coalesce((p ->> 'cards')::int, 0),
      'low', coalesce((p ->> 'low')::int, 0),
      'problems', coalesce((p ->> 'problems')::int, 0)), null);
end
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array['fr_run_plan()', 'fr_run_unseen(uuid, text[])',
      'fr_run_mark_seen(uuid, text[])', 'fr_run_collect_card(jsonb)', 'fr_run_collect_low(jsonb)',
      'fr_run_collector_checked(uuid, text, text)', 'fr_run_inbox_waiting()',
      'fr_run_inbox_taken(uuid, text)', 'fr_run_finished(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to fr_collector', fn);
  end loop;
end
$$;
