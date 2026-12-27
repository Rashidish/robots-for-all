-- Open designs OD-b3 (docs/specs/open-designs.md OD-15; owner chose option 1 for scheduled
-- back-office jobs on 2026-12-27, funders register §12a): the finder's run on its own, every 30
-- days, without the button. The same pattern as the funders register's weekly read (FR-b2c1,
-- migration 0528): a database role of its own, od_finder, with no login, that can run only the
-- wrappers below. Its key is a long-lived token for that role, made once by the owner
-- (docs/deploy.md §5 step 12) and set on the admin Worker as OPEN_DESIGNS_RUN_KEY; a leaked key can
-- only add candidates and rechecks, which a person still reviews (OD-18, OD-20).
--   * The admin Worker's cron asks every day (02:30 SAST); od_run_start gives back nothing unless
--     the legal switch open_designs_finder is on, no run is going and the last run started 30 days
--     ago or more, so the run comes every 30 days and never sooner (an owner's button run counts).
--   * What the run saves has no person: started_by, found_by and the audit rows' user are empty,
--     and the run's own audit row says "open-designs-finder-run".
--   * Its heartbeat open_designs_finder; Capacity warns after 31 days without one while the switch
--     is on.
-- Simple rules only, no AI call (acceptance 6); nothing is sent. Nothing about a child.
-- Private class (the back office's register, docs/split-classes.json).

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
 * The register's check (OD-21), now also passing inside one of the finder run's wrappers: those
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
revoke all on function public.od_register_require() from public, anon;

/** Inside a wrapper: the caller's token must be od_finder's; then the register's check passes. */
create function public.od_run_begin() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'od_finder' then
    raise exception 'only the finder''s run on its own runs this' using errcode = '42501';
  end if;
  perform set_config('od.finder_run', 'on', true);
end
$$;
revoke all on function public.od_run_begin() from public, anon, authenticated;

/**
 * Starts a run when one is due (OD-15): the switch on, no run going, the last run 30 days ago or
 * more. Gives back { run, sources, pages_per_run } (the sources switched on, at most the owner's
 * cap) or null when no run is due, so the daily ask is quiet.
 */
create function public.od_run_start() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  last public.open_design_finder_runs;
  caps public.open_design_finder_caps;
  rid uuid;
begin
  perform public.od_run_begin();
  if not public.legal_switch_on('open_designs_finder') then
    return null;
  end if;
  select * into last from public.open_design_finder_runs order by started_at desc limit 1;
  if found and (last.started_at > now() - interval '30 days'
      or (last.finished_at is null and last.started_at > now() - interval '1 hour')) then
    return null;
  end if;
  rid := public.od_finder_start();
  select * into caps from public.open_design_finder_caps;
  perform public.write_audit('opendesigns.finder_run', 'open_design_finder_run:' || rid, null,
    jsonb_build_object('actor', 'open-designs-finder-run', 'step', 'start'), null);
  return jsonb_build_object(
    'run', rid,
    'pages_per_run', caps.pages_per_run,
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'url', s.url,
               'keywords', to_jsonb(s.keywords)) order by s.label)
        from (select * from public.open_design_sources where is_on
               order by label limit caps.sources_per_run) s), '[]'::jsonb));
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

/**
 * Closes the run with its counts, records its heartbeat (RS-25; Capacity warns after 31 days while
 * the switch is on) and one audit row with what it did.
 */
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
  perform public.od_finder_finish(p_run, p_sources, p_items, p_pages, p_no_licence, p_duplicates,
    p_off_topic, p_cap);
  select * into r from public.open_design_finder_runs where id = p_run;
  perform public.telemetry_heartbeat('open_designs_finder', now());
  perform public.write_audit('opendesigns.finder_run', 'open_design_finder_run:' || p_run, null,
    jsonb_build_object('actor', 'open-designs-finder-run', 'step', 'finish',
      'sources', r.sources_read, 'pages', r.pages_read, 'saved', r.saved,
      'cap', r.cap_reached), null);
end
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array['od_run_start()', 'od_run_source_read(uuid, uuid, text)',
      'od_run_known(text[])',
      'od_run_save(uuid, text, text, text, text, text, integer)',
      'od_run_recheck_save(uuid, text, text, text, text, text)',
      'od_run_finish(uuid, integer, integer, integer, integer, integer, integer, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to od_finder', fn);
  end loop;
end
$$;
