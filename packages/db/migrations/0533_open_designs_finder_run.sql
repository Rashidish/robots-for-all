-- Open designs OD-b3 (open designs spec OD-15; the owner chose option 1 for scheduled back-office
-- jobs on 2026-12-27, funders register §12a): the finder runs on its own every 30 days, built as
-- the funders register's weekly read (FR-b2c1, migration 0528). A database role of its own,
-- od_finder, with no login, can run only the od_run_ wrappers below. Its key is a long-lived token
-- for that role, made once by the owner (docs/deploy.md §5 step 12) and set on the admin Worker as
-- OPEN_DESIGNS_RUN_KEY; a leaked key can only add candidate cards and recheck results, which a
-- person still reviews (OD-18, OD-20). The back office's cron asks every day; a run starts only
-- while the legal switch open_designs_finder is on and no run (a person's or its own) started in
-- the last 30 days. What the run saves has no person: started_by, found_by and the audit rows'
-- user are empty, and the run's own audit row says "open-designs-finder". No AI calls.
-- Private class (the back office's open designs register, docs/split-classes.json).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'od_finder') then
    create role od_finder nologin;
  end if;
  -- Supabase's API connects as authenticator and switches to the role in the token.
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant od_finder to authenticator;
  end if;
end
$$;
grant usage on schema public to od_finder;

/**
 * The register's check (0487), now also passing inside one of the finder run's wrappers: those
 * set od.finder_run for their own transaction, and only a token for od_finder reaches them.
 */
create or replace function public.od_register_require() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if current_setting('od.finder_run', true) = 'on'
      and coalesce(auth.jwt() ->> 'role', '') = 'od_finder' then
    return null;
  end if;
  if not (public.has_role('content_editor') or public.has_role('owner')) then
    raise exception 'the register needs a content editor or owner' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

/** Inside a wrapper: the caller's token must be od_finder's; then the register's check passes. */
create function public.od_run_begin() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'od_finder' then
    raise exception 'only the finder''s own run runs this' using errcode = '42501';
  end if;
  perform set_config('od.finder_run', 'on', true);
end
$$;
revoke all on function public.od_run_begin() from public, anon, authenticated;

/**
 * The daily check: records the heartbeat (the cron is alive), then starts a run only when one is
 * due (the switch on, no run started in the last 30 days); otherwise gives back null and nothing
 * else happens.
 */
create function public.od_run_start() returns uuid
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  perform public.telemetry_heartbeat('open_designs_finder', now());
  if not public.legal_switch_on('open_designs_finder') then
    return null;
  end if;
  if exists (select 1 from public.open_design_finder_runs
              where started_at > now() - interval '30 days') then
    return null;
  end if;
  return public.od_finder_start();
end
$$;

/** The owner's caps (sources and pages a run). */
create function public.od_run_caps() returns public.open_design_finder_caps
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  return public.od_finder_caps();
end
$$;

/** The sources that are on, as the page's run reads them. */
create function public.od_run_sources() returns setof public.open_design_sources
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  return query select * from public.od_sources() s where s.is_on;
end
$$;

create function public.od_run_source_read(p_run uuid, p_source uuid, p_status text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  perform public.od_finder_source_read(p_run, p_source, p_status);
end
$$;

create function public.od_run_known(p_urls text[]) returns setof text
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  return query select u from public.od_finder_known(p_urls) u;
end
$$;

create function public.od_run_save(p_run uuid, p_title text, p_maker text, p_url text,
  p_licence text, p_evidence text, p_rank integer) returns text
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  return public.od_finder_save(p_run, p_title, p_maker, p_url, p_licence, p_evidence, p_rank);
end
$$;

create function public.od_run_recheck_save(p_run uuid, p_lesson text, p_url text,
  p_licence text, p_outcome text, p_found text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.od_run_begin();
  perform public.od_recheck_save(p_run, p_lesson, p_url, p_licence, p_outcome, p_found);
end
$$;

/** Closes the run with its counts, plus one audit row saying the run was the finder's own. */
create function public.od_run_finish(p_run uuid, p_sources integer, p_items integer,
  p_pages integer, p_no_licence integer, p_duplicates integer, p_off_topic integer,
  p_cap boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.open_design_finder_runs;
begin
  perform public.od_run_begin();
  perform public.od_finder_finish(p_run, p_sources, p_items, p_pages, p_no_licence,
    p_duplicates, p_off_topic, p_cap);
  select * into r from public.open_design_finder_runs where id = p_run;
  perform public.write_audit('opendesigns.finder_scheduled', 'open_design_finder_run:' || p_run,
    null, jsonb_build_object('actor', 'open-designs-finder', 'saved', r.saved,
      'sources', r.sources_read, 'pages', r.pages_read, 'cap', r.cap_reached), null);
end
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array['od_run_start()', 'od_run_caps()', 'od_run_sources()',
      'od_run_source_read(uuid, uuid, text)', 'od_run_known(text[])',
      'od_run_save(uuid, text, text, text, text, text, integer)',
      'od_run_recheck_save(uuid, text, text, text, text, text)',
      'od_run_finish(uuid, integer, integer, integer, integer, integer, integer, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to od_finder', fn);
  end loop;
end
$$;
