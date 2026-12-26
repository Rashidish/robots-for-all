-- Open designs OD-b1 (docs/specs/open-designs.md OD-15 to OD-18, OD-20, OD-21; acceptance 4 and 6;
-- private): the finder's side of the register. A run every 30 days, behind the legal switch
-- open_designs_finder (off until the lawyer has seen each source's terms, lawyer review §3.19),
-- with a cost cap per run. The sources (OD-16) are listed with how we read them (an official API
-- or feed), a link to their terms, a note on what the terms allow and the date checked; a source
-- is used only once an owner has recorded its terms and switched it on. Reading the sources is the
-- next step (OD-b2, the helper service); here the database decides what a run may save:
--   * the licence (OD-3): only CC BY, BY-SA, BY-NC or BY-NC-SA with the evidence of where it was
--     read; the finder never saves a find on "permission" (only a person can record that),
--   * duplicates: the same link (ignoring case of the host, www., the query, the fragment and a
--     trailing slash) already in the register, or twice in the run,
--   * off-topic: nothing in the title or summary says robot, mechanism or maker project.
-- It never rejects for material, controller, safety or cost (that is the adapt phase, OD-13).
-- What it saves are candidate cards, at most 20 a run, ranked by how close each is to cardboard,
-- our controllers and low cost (OD-18). Skipped finds are counted on the run, never kept.
-- Recheck (OD-20): each run checks every adapted find's link and licence and flags changes for a
-- person, who clears the flag once they have looked.
-- No call is made while the switch is off (acceptance 6): the start gives nothing back and closes
-- any run still open. Nothing here stores anything about a learner.

insert into public.legal_switches (key, about, review_ref) values
  ('open_designs_finder',
   'Open designs finder: every 30 days, reads listed sources through their official APIs or feeds for cardboard designs under open licences, saving candidates for a person to review (open designs OD-15 to OD-18).',
   'Open designs library (lawyer review §3.19)');

alter table public.open_design_settings
  add column finder_run_cap_cents int not null default 500
    check (finder_run_cap_cents between 0 and 100000),
  add column finder_month_target smallint not null default 5
    check (finder_month_target between 0 and 50),
  add column finder_keywords text[] not null default array['cardboard robot',
    'cardboard automaton', 'cardboard mechanism', 'cardboard servo', 'paper robot',
    'recycled robot']::text[]
    check (cardinality(finder_keywords) between 1 and 20);

create table public.open_design_sources (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 60),
  home_url text not null check (home_url ~ '^https://[^\s]+$'),
  access text not null check (access in ('api', 'feed')),
  terms_url text check (terms_url ~ '^https://[^\s]+$' and char_length(terms_url) <= 500),
  terms_note text check (char_length(terms_note) between 10 and 500),
  terms_checked_on date,
  in_use boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  -- OD-16: never used before its terms are recorded.
  check (not in_use or (terms_url is not null and terms_note is not null
    and terms_checked_on is not null))
);
alter table public.open_design_sources enable row level security;
revoke all on public.open_design_sources from public, anon, authenticated;

-- The sources the spec names, all off until an owner records their terms.
insert into public.open_design_sources (id, name, home_url, access) values
  ('printables', 'Printables', 'https://www.printables.com', 'api'),
  ('thingiverse', 'Thingiverse', 'https://www.thingiverse.com', 'api'),
  ('hackaday-io', 'Hackaday.io', 'https://hackaday.io', 'api'),
  ('instructables', 'Instructables', 'https://www.instructables.com', 'feed'),
  ('github', 'GitHub', 'https://github.com', 'api'),
  ('oer-commons', 'OER Commons', 'https://oercommons.org', 'api');

create table public.open_design_finder_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'done', 'failed', 'switched_off')),
  cap_cents int not null check (cap_cents >= 0),
  cost_cents int not null default 0 check (cost_cents >= 0),
  over_cap boolean not null default false,
  seen int not null default 0 check (seen >= 0),
  saved int not null default 0 check (saved between 0 and 20),
  skipped_licence int not null default 0,
  skipped_duplicate int not null default 0,
  skipped_off_topic int not null default 0,
  skipped_over_limit int not null default 0,
  rechecked int not null default 0,
  flagged int not null default 0,
  failure text check (failure in ('source', 'cap', 'error')),
  check ((status = 'running') = (finished_at is null)),
  check ((status = 'failed') = (failure is not null))
);
create unique index open_design_finder_runs_one on public.open_design_finder_runs ((true))
  where status = 'running';
alter table public.open_design_finder_runs enable row level security;
revoke all on public.open_design_finder_runs from public, anon, authenticated;

alter table public.open_design_finds
  add column source_id text references public.open_design_sources (id) on delete set null,
  add column run_id uuid references public.open_design_finder_runs (id) on delete set null,
  add column summary text check (char_length(summary) <= 500),
  add column rank smallint check (rank between 0 and 10),
  add column recheck text check (recheck in ('gone', 'licence_changed')),
  add column recheck_seen text check (char_length(recheck_seen) <= 120),
  add column rechecked_at timestamptz;

/** A link as the finder compares it: host lower case, no www., no query, fragment or end slash. */
create function public.od_link_key(p_url text) returns text
language sql immutable
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(
      lower(substring(btrim(p_url) from '^https?://([^/?#]+)')),
      '^www\.', '') ||
    coalesce(substring(btrim(p_url) from '^https?://[^/?#]+(/[^?#]*)'), ''),
    '/+$', '')
$$;

create index open_design_finds_link_key on public.open_design_finds (public.od_link_key(url));

/** Off-topic (OD-17): true when nothing says robot, mechanism or maker project. */
create function public.od_off_topic(p_text text) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p_text, '') !~* '(robot|automat(on|a)|mechanism|linkage|gear|crank|\mcams?\M|servo|motor|kinetic|machine|walker|gripper|\marm\M|maker|hydraulic|pneumatic)'
$$;

/** The rank (OD-18), 0 to 10: close to cardboard, our controllers and low cost. */
create function public.od_finder_rank(p_text text) returns smallint
language sql immutable
set search_path = ''
as $$
  select least(10,
      (case when coalesce(p_text, '') ~* '(cardboard|carton|paper|card stock|cereal box)' then 4 else 0 end)
    + (case when coalesce(p_text, '') ~* '(micro:?bit|raspberry pi pico|\mpico\M|esp32)' then 3 else 0 end)
    + (case when coalesce(p_text, '') ~* '(recycled|low[- ]cost|cheap|household|straws?|popsicle|craft sticks?|skewers?|bottle caps?)' then 2 else 0 end)
    + (case when coalesce(p_text, '') ~* '(servo|motor|crank|gear|linkage)' then 1 else 0 end)
  )::smallint
$$;

/** The finder at a glance, for the back office: the switch, the settings and when it runs next. */
create function public.od_finder_status(out switch_on boolean, out run_cap_cents int,
  out month_target int, out keywords text[], out last_run timestamptz, out next_due date,
  out sources_in_use int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  switch_on := public.legal_switch_on('open_designs_finder');
  select s.finder_run_cap_cents, s.finder_month_target, s.finder_keywords
    into run_cap_cents, month_target, keywords
    from public.open_design_settings s where s.id = 1;
  select max(r.started_at) into last_run from public.open_design_finder_runs r
   where r.status in ('running', 'done');
  next_due := coalesce((last_run + interval '30 days')::date, current_date);
  select count(*)::int into sources_in_use from public.open_design_sources where in_use;
end
$$;

/** The sources and their terms (OD-16). */
create function public.od_sources() returns setof public.open_design_sources
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query select * from public.open_design_sources order by name;
end
$$;

/** The latest runs. */
create function public.od_finder_runs() returns setof public.open_design_finder_runs
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query select * from public.open_design_finder_runs order by started_at desc limit 12;
end
$$;

/** An owner records a source's terms and whether it is used (audited). */
create function public.od_source_set(p_id text, p_access text, p_terms_url text, p_terms_note text,
  p_checked_on date, p_in_use boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records a source''s terms' using errcode = '42501';
  end if;
  if p_checked_on is not null and p_checked_on > current_date then
    raise exception 'the date checked is today or earlier' using errcode = '22023';
  end if;
  if coalesce(p_in_use, false) and (nullif(btrim(p_terms_url), '') is null
      or char_length(btrim(coalesce(p_terms_note, ''))) < 10 or p_checked_on is null) then
    raise exception 'record the terms (link, what they allow, the date checked) before using a source'
      using errcode = '22023';
  end if;
  update public.open_design_sources
     set access = p_access, terms_url = nullif(btrim(p_terms_url), ''),
         terms_note = nullif(btrim(p_terms_note), ''), terms_checked_on = p_checked_on,
         in_use = coalesce(p_in_use, false), updated_at = now(), updated_by = auth.uid()
   where id = p_id;
  if not found then
    raise exception 'no such source' using errcode = 'P0002';
  end if;
  perform public.write_audit('opendesigns.source_set', 'open_design_source:' || p_id, null,
    jsonb_build_object('access', p_access, 'terms_url', nullif(btrim(p_terms_url), ''),
      'checked_on', p_checked_on, 'in_use', coalesce(p_in_use, false)), null);
end
$$;

/** An owner sets the cost cap per run, the monthly adaptations target and the keywords (audited). */
create function public.od_finder_settings(p_cap_cents int, p_target int, p_keywords text[])
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  kw text[] := array(select distinct btrim(k) from unnest(coalesce(p_keywords, '{}')) k
                      where char_length(btrim(k)) between 3 and 60);
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets the finder' using errcode = '42501';
  end if;
  if p_cap_cents is null or p_cap_cents not between 0 and 100000 then
    raise exception 'the cap is R0 to R1000 a run' using errcode = '22023';
  end if;
  if p_target is null or p_target not between 0 and 50 then
    raise exception 'the target is 0 to 50 adaptations a month' using errcode = '22023';
  end if;
  if cardinality(kw) not between 1 and 20 then
    raise exception 'give 1 to 20 keywords' using errcode = '22023';
  end if;
  update public.open_design_settings
     set finder_run_cap_cents = p_cap_cents, finder_month_target = p_target,
         finder_keywords = kw, updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('opendesigns.finder_settings', 'open_design_settings', null,
    jsonb_build_object('cap_cents', p_cap_cents, 'target', p_target, 'keywords', kw), null);
end
$$;

/** A person has looked at a recheck flag (OD-20) and clears it (audited). */
create function public.od_recheck_clear(p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  was text;
begin
  perform public.od_register_require();
  select recheck into was from public.open_design_finds where id = p_id for update;
  if was is null then
    raise exception 'this find has no recheck flag' using errcode = '22023';
  end if;
  update public.open_design_finds set recheck = null, recheck_seen = null, updated_at = now()
   where id = p_id;
  perform public.write_audit('opendesigns.recheck_clear', 'open_design_find:' || p_id, null,
    jsonb_build_object('was', was), null);
end
$$;

/**
 * The helper starts a run: only while the switch is on, 30 days after the last run that finished
 * or is still going (a failed run is tried again the next day), with at least one source in use.
 * It gives back the run, its cost cap, the keywords, the sources in use, and the adapted finds to
 * recheck. While the switch is off it gives back nothing and closes any open run (acceptance 6).
 */
create function public.od_finder_start(out run_id uuid, out cap_cents int, out keywords text[],
  out sources jsonb, out recheck jsonb)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s public.open_design_settings;
begin
  if not public.legal_switch_on('open_designs_finder') then
    update public.open_design_finder_runs set status = 'switched_off', finished_at = now()
     where status = 'running';
    return;
  end if;
  -- A run that never finished within six hours failed.
  update public.open_design_finder_runs set status = 'failed', failure = 'error',
         finished_at = now()
   where status = 'running' and started_at < now() - interval '6 hours';
  if exists (select 1 from public.open_design_finder_runs r
              where (r.status in ('running', 'done') and r.started_at > now() - interval '30 days')
                 or (r.status = 'failed' and r.started_at > now() - interval '1 day')) then
    return;
  end if;
  select jsonb_agg(jsonb_build_object('id', o.id, 'access', o.access) order by o.id)
    into sources from public.open_design_sources o where o.in_use;
  if sources is null then
    return;
  end if;
  select * into s from public.open_design_settings where id = 1;
  insert into public.open_design_finder_runs (cap_cents) values (s.finder_run_cap_cents)
    returning id into run_id;
  cap_cents := s.finder_run_cap_cents;
  keywords := s.finder_keywords;
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'licence', f.licence)
           order by f.found_at), '[]'::jsonb)
    into recheck from public.open_design_finds f
   where f.status = 'adapted' and f.licence is not null;
end
$$;

/**
 * The helper hands in what a run found and what the recheck saw, and the run ends. Each candidate
 * is { source, title, maker, url, licence, evidence, summary }; each recheck is
 * { id, state: 'ok' | 'gone' | 'licence', seen }. Only the 20 best ranked candidates that pass the
 * licence, duplicate and off-topic checks are saved (acceptance 4); the rest are counted.
 */
create function public.od_finder_finish(p_run uuid, p_candidates jsonb, p_recheck jsonb,
  p_cost_cents int, p_failure text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r public.open_design_finder_runs;
  c jsonb;
  seen_keys text[] := '{}';
  k text;
  txt text;
  lic text;
  n_seen int := 0;
  n_licence int := 0;
  n_dup int := 0;
  n_off int := 0;
  n_saved int := 0;
  n_over int := 0;
  n_re int := 0;
  n_flag int := 0;
  cost int := greatest(coalesce(p_cost_cents, 0), 0);
begin
  select * into r from public.open_design_finder_runs where id = p_run for update;
  if r.id is null or r.status <> 'running' then
    return;
  end if;
  if not public.legal_switch_on('open_designs_finder') then
    update public.open_design_finder_runs set status = 'switched_off', finished_at = now(),
           cost_cents = cost where id = p_run;
    return;
  end if;
  drop table if exists pg_temp.od_pass;
  create temporary table od_pass (src text, title text, maker text, url text, licence text,
    evidence text, summary text, rank smallint) on commit drop;
  for c in select value from jsonb_array_elements(
      case when jsonb_typeof(p_candidates) = 'array' then p_candidates else '[]'::jsonb end)
  loop
    n_seen := n_seen + 1;
    lic := btrim(coalesce(c ->> 'licence', ''));
    k := public.od_link_key(coalesce(c ->> 'url', ''));
    txt := coalesce(c ->> 'title', '') || ' ' || coalesce(c ->> 'summary', '');
    if lic !~ '^CC BY(-SA|-NC|-NC-SA)? (2\.0|2\.5|3\.0|4\.0)$'
       or char_length(btrim(coalesce(c ->> 'evidence', ''))) not between 10 and 300 then
      n_licence := n_licence + 1;
    elsif coalesce(c ->> 'url', '') !~ '^https://[^\s]+$' or char_length(c ->> 'url') > 500
       or char_length(btrim(coalesce(c ->> 'title', ''))) not between 2 and 120
       or char_length(btrim(coalesce(c ->> 'maker', ''))) not between 2 and 120
       or not exists (select 1 from public.open_design_sources o
                       where o.id = c ->> 'source' and o.in_use) then
      -- Not a usable card (no link, title or maker, or a source not in use): counted as off-topic.
      n_off := n_off + 1;
    elsif k = any (seen_keys)
       or exists (select 1 from public.open_design_finds f where public.od_link_key(f.url) = k)
    then
      n_dup := n_dup + 1;
    elsif public.od_off_topic(txt) then
      n_off := n_off + 1;
    else
      seen_keys := seen_keys || k;
      insert into pg_temp.od_pass values (c ->> 'source', btrim(c ->> 'title'), btrim(c ->> 'maker'),
        btrim(c ->> 'url'), lic, btrim(c ->> 'evidence'),
        nullif(left(btrim(coalesce(c ->> 'summary', '')), 500), ''), public.od_finder_rank(txt));
    end if;
  end loop;

  insert into public.open_design_finds (title, maker, url, licence, licence_evidence, checked_on,
    source_id, run_id, summary, rank)
  select p.title, p.maker, p.url, p.licence, p.evidence, current_date, p.src, p_run, p.summary,
         p.rank
    from pg_temp.od_pass p
   order by p.rank desc, p.title
   limit 20;
  get diagnostics n_saved = row_count;
  select count(*)::int - n_saved into n_over from pg_temp.od_pass;

  -- Recheck (OD-20): flag adapted finds whose source is gone or whose licence changed.
  for c in select value from jsonb_array_elements(
      case when jsonb_typeof(p_recheck) = 'array' then p_recheck else '[]'::jsonb end)
  loop
    if not exists (select 1 from public.open_design_finds f
                    where f.id::text = c ->> 'id' and f.status = 'adapted') then
      continue;
    end if;
    n_re := n_re + 1;
    if c ->> 'state' in ('gone', 'licence') then
      n_flag := n_flag + 1;
      update public.open_design_finds
         set recheck = case when c ->> 'state' = 'gone' then 'gone' else 'licence_changed' end,
             recheck_seen = left(nullif(btrim(coalesce(c ->> 'seen', '')), ''), 120),
             rechecked_at = now()
       where id::text = c ->> 'id';
    else
      update public.open_design_finds set rechecked_at = now() where id::text = c ->> 'id';
    end if;
  end loop;

  update public.open_design_finder_runs
     set status = case when p_failure in ('source', 'cap', 'error') then 'failed' else 'done' end,
         failure = case when p_failure in ('source', 'cap', 'error') then p_failure end,
         finished_at = now(), cost_cents = cost, over_cap = cost > r.cap_cents,
         seen = n_seen, saved = n_saved, skipped_licence = n_licence, skipped_duplicate = n_dup,
         skipped_off_topic = n_off, skipped_over_limit = n_over, rechecked = n_re,
         flagged = n_flag
   where id = p_run;
  perform public.write_audit('opendesigns.finder_run', 'open_design_finder_run:' || p_run, null,
    jsonb_build_object('saved', n_saved, 'seen', n_seen, 'flagged', n_flag, 'cost_cents', cost),
    null);
end
$$;

revoke all on function public.od_link_key(text), public.od_off_topic(text),
  public.od_finder_rank(text) from public, anon;
grant execute on function public.od_link_key(text), public.od_off_topic(text),
  public.od_finder_rank(text) to authenticated, service_role;
revoke all on function public.od_finder_status(), public.od_sources(), public.od_finder_runs(),
  public.od_source_set(text, text, text, text, date, boolean),
  public.od_finder_settings(int, int, text[]), public.od_recheck_clear(uuid),
  public.od_finder_start(), public.od_finder_finish(uuid, jsonb, jsonb, int, text)
  from public, anon;
grant execute on function public.od_finder_status(), public.od_sources(), public.od_finder_runs(),
  public.od_source_set(text, text, text, text, date, boolean),
  public.od_finder_settings(int, int, text[]), public.od_recheck_clear(uuid) to authenticated;
revoke all on function public.od_finder_start(),
  public.od_finder_finish(uuid, jsonb, jsonb, int, text) from authenticated;
grant execute on function public.od_finder_start(),
  public.od_finder_finish(uuid, jsonb, jsonb, int, text) to service_role;
