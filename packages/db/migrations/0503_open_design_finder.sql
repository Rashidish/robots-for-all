-- Open designs OD-b1 (docs/specs/open-designs.md OD-15 to OD-18, OD-21; private): the finder.
-- A content editor or owner presses *Run the finder* in the back office (once every 30 days; an
-- owner may run it sooner). The back office reads the listed sources (feeds only, each with the
-- site's terms recorded, OD-16), checks only the licence (with evidence), duplicates and
-- off-topic (OD-17), and saves at most 20 ranked candidates a run into the register (OD-18).
-- Behind the legal switch open_designs_finder (off): while it is off nothing can be started or
-- saved. The finder uses simple rules only, never an AI call. The run on its own (every 30 days
-- without the button) waits for the owner's choice of a service identity (funders register §12a).
-- Nothing here stores anything about a child; makers' names come from public design pages.

insert into public.legal_switches (key, about, review_ref) values
  ('open_designs_finder',
   'Open designs finder: reads listed design sites'' feeds every 30 days, where their terms allow, for designs under licences we may adapt (open designs OD-15 to OD-17).',
   'Open designs library (lawyer review §3.19)');

/** The sources the finder reads, each with the site's terms (OD-16). */
create table public.open_design_sources (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 2 and 80),
  url text not null unique check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  terms_url text not null check (terms_url ~ '^https://[^\s]+$' and char_length(terms_url) <= 500),
  terms_note text not null check (char_length(terms_note) between 10 and 300),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 20),
  is_on boolean not null default true,
  last_read_at timestamptz,
  last_status text check (char_length(last_status) <= 200),
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now()
);
alter table public.open_design_sources enable row level security;
revoke all on public.open_design_sources from public, anon, authenticated;

/** The caps the owner sets: sources and design pages read per run (the cost cap, OD-15). */
create table public.open_design_finder_caps (
  one boolean primary key default true check (one),
  sources_per_run integer not null default 10 check (sources_per_run between 1 and 30),
  pages_per_run integer not null default 60 check (pages_per_run between 1 and 200),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.open_design_finder_caps (one) values (true);
alter table public.open_design_finder_caps enable row level security;
revoke all on public.open_design_finder_caps from public, anon, authenticated;

create table public.open_design_finder_runs (
  id uuid primary key default gen_random_uuid(),
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  sources_read integer not null default 0,
  items_seen integer not null default 0,
  pages_read integer not null default 0,
  saved integer not null default 0,
  no_licence integer not null default 0,
  duplicates integer not null default 0,
  off_topic integer not null default 0,
  cap_reached boolean not null default false
);
alter table public.open_design_finder_runs enable row level security;
revoke all on public.open_design_finder_runs from public, anon, authenticated;

alter table public.open_design_finds
  add column run_id uuid references public.open_design_finder_runs (id) on delete set null,
  add column rank integer check (rank between 0 and 100);

/** Every source, for the back office. */
create function public.od_sources() returns setof public.open_design_sources
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query select * from public.open_design_sources order by label;
end
$$;
revoke all on function public.od_sources() from public, anon;
grant execute on function public.od_sources() to authenticated;

/** Adds a source (p_id null) or changes one; the terms are required (OD-16). */
create function public.od_source_save(p_id uuid, p_label text, p_url text, p_terms_url text,
  p_terms_note text, p_keywords text[], p_on boolean) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  kw text[] := array(select distinct lower(trim(k)) from unnest(coalesce(p_keywords, '{}')) k
                      where char_length(trim(k)) between 2 and 40);
  sid uuid;
begin
  if p_id is null then
    insert into public.open_design_sources (label, url, terms_url, terms_note, keywords, is_on,
      added_by)
    values (trim(p_label), trim(p_url), trim(p_terms_url), trim(p_terms_note), kw,
      coalesce(p_on, true), me)
    returning id into sid;
  else
    update public.open_design_sources set label = trim(p_label), url = trim(p_url),
      terms_url = trim(p_terms_url), terms_note = trim(p_terms_note), keywords = kw,
      is_on = coalesce(p_on, is_on)
     where id = p_id
    returning id into sid;
    if sid is null then
      raise exception 'no such source' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('opendesigns.source_save', 'open_design_source:' || sid, null,
    jsonb_build_object('label', trim(p_label), 'url', trim(p_url), 'terms', trim(p_terms_url),
      'on', coalesce(p_on, true)), null);
  return sid;
end
$$;
revoke all on function public.od_source_save(uuid, text, text, text, text, text[], boolean)
  from public, anon;
grant execute on function public.od_source_save(uuid, text, text, text, text, text[], boolean)
  to authenticated;

/** The caps, for everyone who may run the finder. */
create function public.od_finder_caps() returns public.open_design_finder_caps
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.open_design_finder_caps;
begin
  perform public.od_register_require();
  select * into c from public.open_design_finder_caps;
  return c;
end
$$;
revoke all on function public.od_finder_caps() from public, anon;
grant execute on function public.od_finder_caps() to authenticated;

/** Owners set the caps (OD-15). */
create function public.od_finder_set_caps(p_sources integer, p_pages integer) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets the finder''s caps' using errcode = '42501';
  end if;
  update public.open_design_finder_caps set sources_per_run = p_sources, pages_per_run = p_pages,
    updated_by = auth.uid(), updated_at = now();
  perform public.write_audit('opendesigns.finder_caps', 'open_design_finder', null,
    jsonb_build_object('sources', p_sources, 'pages', p_pages), null);
end
$$;
revoke all on function public.od_finder_set_caps(integer, integer) from public, anon;
grant execute on function public.od_finder_set_caps(integer, integer) to authenticated;

/** The last twelve runs. */
create function public.od_finder_runs() returns setof public.open_design_finder_runs
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query select * from public.open_design_finder_runs order by started_at desc limit 12;
end
$$;
revoke all on function public.od_finder_runs() from public, anon;
grant execute on function public.od_finder_runs() to authenticated;

/**
 * Starts a run (OD-15): only while open_designs_finder is on, once every 30 days (an owner may
 * run it sooner), and never while another run of the last hour is unfinished. Returns the run.
 */
create function public.od_finder_start() returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  last public.open_design_finder_runs;
  rid uuid;
begin
  if not public.legal_switch_on('open_designs_finder') then
    raise exception 'the finder is switched off (legal switch open_designs_finder)'
      using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('open_design_finder'));
  select * into last from public.open_design_finder_runs order by started_at desc limit 1;
  if found and last.finished_at is null and last.started_at > now() - interval '1 hour' then
    raise exception 'a finder run is still going' using errcode = '55P03';
  end if;
  if found and last.started_at > now() - interval '30 days' and not public.has_role('owner') then
    raise exception 'the finder runs once every 30 days (the next run from %)',
      to_char((last.started_at + interval '30 days') at time zone 'Africa/Johannesburg',
        'YYYY-MM-DD')
      using errcode = '55P03';
  end if;
  insert into public.open_design_finder_runs (started_by) values (me) returning id into rid;
  perform public.write_audit('opendesigns.finder_start', 'open_design_finder_run:' || rid, null,
    null, null);
  return rid;
end
$$;
revoke all on function public.od_finder_start() from public, anon;
grant execute on function public.od_finder_start() to authenticated;

/** The run must be open, the caller's, and the switch still on. */
create function public.od_finder_open_run(p_run uuid) returns public.open_design_finder_runs
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r public.open_design_finder_runs;
begin
  if not public.legal_switch_on('open_designs_finder') then
    raise exception 'the finder is switched off (legal switch open_designs_finder)'
      using errcode = '42501';
  end if;
  select * into r from public.open_design_finder_runs where id = p_run for update;
  if not found or r.finished_at is not null or r.started_by is distinct from auth.uid()
    or r.started_at < now() - interval '1 hour' then
    raise exception 'no open finder run of yours' using errcode = 'P0002';
  end if;
  return r;
end
$$;
revoke all on function public.od_finder_open_run(uuid) from public, anon, authenticated;

/**
 * Links already in the register (any status), so the finder never reads a known design again.
 * Links are compared as the back office normalises them (https, no www, no query or trailing /).
 */
create function public.od_finder_known(p_urls text[]) returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    select u from unnest(coalesce(p_urls, '{}')) u
     where exists (
       select 1 from public.open_design_finds f
        where lower(regexp_replace(regexp_replace(regexp_replace(f.url, '[?#].*$', ''),
                '/+$', ''), '^https://www\.', 'https://'))
            = lower(regexp_replace(regexp_replace(regexp_replace(u, '[?#].*$', ''),
                '/+$', ''), '^https://www\.', 'https://')));
end
$$;
revoke all on function public.od_finder_known(text[]) from public, anon;
grant execute on function public.od_finder_known(text[]) to authenticated;

/**
 * Saves one candidate from a run (OD-17, OD-18): an allowed CC licence with its evidence (the
 * finder never saves a permission-only find), not a duplicate, at most 20 a run. Gives back
 * 'saved', 'duplicate' or 'full'; a licence we don't allow is refused outright.
 */
create function public.od_finder_save(p_run uuid, p_title text, p_maker text, p_url text,
  p_licence text, p_evidence text, p_rank integer) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  r public.open_design_finder_runs := public.od_finder_open_run(p_run);
  new_id uuid;
begin
  if p_licence is null
     or p_licence !~ '^CC BY(-SA|-NC|-NC-SA)? (2\.0|2\.5|3\.0|4\.0)$' then
    raise exception 'the finder saves only a licence we may adapt (OD-3)' using errcode = '22023';
  end if;
  if r.saved >= 20 then
    return 'full';
  end if;
  if exists (select 1 from public.od_finder_known(array[trim(p_url)])) then
    update public.open_design_finder_runs set duplicates = duplicates + 1 where id = p_run;
    return 'duplicate';
  end if;
  insert into public.open_design_finds (title, maker, url, licence, licence_evidence, checked_on,
    found_by, run_id, rank)
  values (left(trim(p_title), 120), left(trim(p_maker), 120), trim(p_url), p_licence,
    left(trim(p_evidence), 300), current_date, me, p_run, greatest(0, least(100, p_rank)))
  returning id into new_id;
  update public.open_design_finder_runs set saved = saved + 1 where id = p_run;
  perform public.write_audit('opendesigns.finder_save', 'open_design_find:' || new_id, null,
    jsonb_build_object('run', p_run, 'url', trim(p_url), 'licence', p_licence), null);
  return 'saved';
end
$$;
revoke all on function public.od_finder_save(uuid, text, text, text, text, text, integer)
  from public, anon;
grant execute on function public.od_finder_save(uuid, text, text, text, text, text, integer)
  to authenticated;

/** A source read in a run: its status for the back office. */
create function public.od_finder_source_read(p_run uuid, p_source uuid, p_status text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  perform public.od_finder_open_run(p_run);
  update public.open_design_sources set last_read_at = now(), last_status = left(p_status, 200)
   where id = p_source;
end
$$;
revoke all on function public.od_finder_source_read(uuid, uuid, text) from public, anon;
grant execute on function public.od_finder_source_read(uuid, uuid, text) to authenticated;

/** Closes a run with its counts (the duplicates the database found are kept). */
create function public.od_finder_finish(p_run uuid, p_sources integer, p_items integer,
  p_pages integer, p_no_licence integer, p_duplicates integer, p_off_topic integer,
  p_cap boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r public.open_design_finder_runs;
begin
  perform public.od_register_require();
  r := public.od_finder_open_run(p_run);
  update public.open_design_finder_runs set finished_at = now(),
    sources_read = greatest(0, p_sources), items_seen = greatest(0, p_items),
    pages_read = greatest(0, p_pages), no_licence = greatest(0, p_no_licence),
    duplicates = duplicates + greatest(0, p_duplicates), off_topic = greatest(0, p_off_topic),
    cap_reached = coalesce(p_cap, false)
   where id = p_run;
  perform public.write_audit('opendesigns.finder_finish', 'open_design_finder_run:' || p_run,
    null, jsonb_build_object('saved', r.saved, 'pages', p_pages, 'cap', coalesce(p_cap, false)),
    null);
end
$$;
revoke all on function public.od_finder_finish(uuid, integer, integer, integer, integer, integer,
  integer, boolean) from public, anon;
grant execute on function public.od_finder_finish(uuid, integer, integer, integer, integer,
  integer, integer, boolean) to authenticated;
