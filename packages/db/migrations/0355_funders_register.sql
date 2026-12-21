-- Partners and funders register (docs/specs/funders-register.md v0.2, private; FR-a: FR-1 to
-- FR-10, FR-17 to FR-19, FR-26). Organisations interested in STEM education in South Africa,
-- their funding calls, role-based contacts and every touch, for the owner and a new fundraising
-- role only. Business data only: a contact is a role (for example "CSI manager") with a business
-- email or form link, never a named person (lawyer review §3.11). Every fact keeps its source
-- link and dates. New entries arrive as "to check" cards and enter the register's lists only once
-- a person keeps them (FR-18); nothing is ever sent from here (FR-19). No AI calls (FR-27).
-- The collectors (FR-b), the mailing list (FR-d) and upkeep and reminders (FR-c) come later.

alter type public.admin_role add value if not exists 'fundraising';

/** An owner or someone with the fundraising role (with MFA), else an error. */
create function public.fr_require() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('fundraising') or public.has_role('owner')) then
    raise exception 'the register needs the fundraising or owner role' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;
revoke all on function public.fr_require() from public, anon;

-- --- Labels ---------------------------------------------------------------------------------

/** Fit tags (FR-7), edited in the back office; keywords are for the collectors' rules (FR-14). */
create table public.fr_fit_tags (
  id text primary key check (id ~ '^[a-z]+(_[a-z]+)*$' and char_length(id) <= 40),
  label text not null check (char_length(label) between 2 and 60),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 40),
  sort smallint not null default 0
);
insert into public.fr_fit_tags (id, label, keywords, sort) values
  ('foundation_phase_coding', 'Foundation Phase coding',
   array['foundation phase', 'grade r', 'early coding', 'coding'], 1),
  ('robotics_kits', 'Robotics kits', array['robotics', 'robot kits', 'kits'], 2),
  ('teacher_training', 'Teacher training',
   array['teacher training', 'teacher development', 'educator'], 3),
  ('events_competitions', 'Events and competitions',
   array['competition', 'olympiad', 'hackathon', 'events'], 4),
  ('ai_digital_skills', 'AI and digital skills',
   array['artificial intelligence', 'digital skills', 'ict', 'ai'], 5),
  ('rural_township', 'Rural and township schools',
   array['rural', 'township', 'quintile', 'no-fee'], 6),
  ('girls_stem', 'Girls in STEM', array['girls', 'women in stem', 'gender'], 7),
  ('disability_inclusion', 'Disability inclusion',
   array['disability', 'inclusion', 'special needs'], 8);
alter table public.fr_fit_tags enable row level security;
revoke all on public.fr_fit_tags from public, anon, authenticated;

/** What we already have (FR-8), so lists show "ready now" or "after registration". */
create table public.fr_settings (
  id int primary key default 1 check (id = 1),
  have text[] not null default '{}'
    check (have <@ array['pbo_18a', 'npo', 'bbbee', 'audited']::text[]),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.fr_settings (id) values (1);
alter table public.fr_settings enable row level security;
revoke all on public.fr_settings from public, anon, authenticated;

-- --- Records --------------------------------------------------------------------------------

/** The website's domain (no scheme, www., port or path), for finding duplicates (FR-17). */
create function public.fr_domain(p_website text) returns text
language sql immutable
set search_path = ''
as $$
  select nullif(split_part(split_part(split_part(regexp_replace(regexp_replace(
    lower(btrim(coalesce(p_website, ''))), '^[a-z]+://', ''), '^www\.', ''), '/', 1), '?', 1),
    ':', 1), '')
$$;

/** A name reduced for matching: letters and digits only, without "the", "(Pty) Ltd", "NPC"... */
create function public.fr_name_key(p_name text) returns text
language sql immutable
set search_path = ''
as $$
  select regexp_replace(regexp_replace(lower(coalesce(p_name, '')),
    '\m(the|pty|ltd|limited|npc|inc|nfp)\M', '', 'g'), '[^a-z0-9]', '', 'g')
$$;

/** FR-1, FR-5 to FR-10: one organisation. Cards to check, kept, rejected or snoozed (FR-18). */
create table public.fr_organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  website text check (char_length(website) <= 300 and website ~ '^https?://'),
  domain text generated always as (public.fr_domain(website)) stored,
  name_key text generated always as (public.fr_name_key(name)) stored,
  kind text check (kind in ('corporate_csi', 'foundation_trust', 'government', 'international',
    'university', 'nonprofit', 'in_kind')),
  gives text[] not null default '{}' check (gives <@ array['grants', 'sponsorship', 'in_kind',
    'volunteers', 'distribution', 'endorsement']::text[]),
  fit_tags text[] not null default '{}',
  regions text[] not null default '{}' check (regions <@ array['EC', 'FS', 'GP', 'KZN', 'LP',
    'MP', 'NC', 'NW', 'WC', 'national', 'africa', 'global']::text[]),
  needs text[] not null default '{}'
    check (needs <@ array['pbo_18a', 'npo', 'bbbee', 'audited']::text[]),
  how_to_apply text not null default '' check (char_length(how_to_apply) <= 2000),
  gives_to_similar boolean not null default false,
  stage text not null default 'to_check' check (stage in ('to_check', 'researched', 'contacted',
    'meeting', 'proposal_sent', 'funded', 'reporting', 'renewal', 'declined')),
  declined_reason text check (char_length(declined_reason) between 2 and 300),
  try_again_on date,
  -- The owner can override any part of the priority score (FR-10).
  fit_set smallint check (fit_set between 1 and 5),
  size_set smallint check (size_set between 1 and 5),
  likelihood_set smallint check (likelihood_set between 1 and 5),
  card text not null default 'to_check' check (card in ('to_check', 'kept', 'rejected', 'snoozed')),
  card_reason text check (char_length(card_reason) between 2 and 300),
  snoozed_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (stage <> 'declined' or declined_reason is not null),
  check (card <> 'rejected' or card_reason is not null),
  check (card <> 'snoozed' or snoozed_until is not null),
  check (card <> 'kept' or kind is not null)
);
create index fr_organisations_domain on public.fr_organisations (domain);
create index fr_organisations_name_key on public.fr_organisations (name_key);
alter table public.fr_organisations enable row level security;
revoke all on public.fr_organisations from public, anon, authenticated;

/** Every fact's source link, the date it was found and last checked (FR-1). */
create table public.fr_sources (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.fr_organisations (id) on delete cascade,
  fact text not null check (char_length(fact) between 2 and 300),
  url text not null check (char_length(url) <= 500 and url ~ '^https?://'),
  found_on date not null default current_date,
  checked_on date not null default current_date
);
create index fr_sources_org on public.fr_sources (organisation_id);
alter table public.fr_sources enable row level security;
revoke all on public.fr_sources from public, anon, authenticated;

/** FR-2: one funding call or sponsorship chance. Amounts in whole rand. */
create table public.fr_opportunities (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.fr_organisations (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  amount_min integer check (amount_min between 0 and 1000000000),
  amount_max integer check (amount_max between 0 and 1000000000),
  deadline date,
  pays_for text not null default '' check (char_length(pays_for) <= 500),
  eligibility text not null default '' check (char_length(eligibility) <= 500),
  link text check (char_length(link) <= 500 and link ~ '^https?://'),
  status text not null default 'open'
    check (status in ('open', 'closed', 'applied', 'won', 'lost')),
  updated_at timestamptz not null default now(),
  check (amount_min is null or amount_max is null or amount_min <= amount_max)
);
create index fr_opportunities_org on public.fr_opportunities (organisation_id);
alter table public.fr_opportunities enable row level security;
revoke all on public.fr_opportunities from public, anon, authenticated;

/** FR-3: role-based contacts only, a business email or a form link. */
create table public.fr_contacts (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.fr_organisations (id) on delete cascade,
  role text not null check (char_length(role) between 2 and 80),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 120),
  form_link text check (char_length(form_link) <= 500 and form_link ~ '^https?://'),
  check (email is not null or form_link is not null)
);
create index fr_contacts_org on public.fr_contacts (organisation_id);
alter table public.fr_contacts enable row level security;
revoke all on public.fr_contacts from public, anon, authenticated;

/** FR-4: every touch, with its date and a note. A report_due date in the future is a report owed. */
create table public.fr_activities (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.fr_organisations (id) on delete cascade,
  kind text not null check (kind in ('email_sent', 'meeting', 'proposal_sent', 'report_due',
    'decision', 'note')),
  happened_on date not null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index fr_activities_org on public.fr_activities (organisation_id);
alter table public.fr_activities enable row level security;
revoke all on public.fr_activities from public, anon, authenticated;

-- --- The priority score (FR-10) -------------------------------------------------------------

/** The size part from a rand amount: none 1, under R50 000 2, under R250 000 3, under R1m 4, else 5. */
create function public.fr_size(p_amount integer) returns smallint
language sql immutable
set search_path = ''
as $$
  select (case when p_amount is null then 1 when p_amount < 50000 then 2
    when p_amount < 250000 then 3 when p_amount < 1000000 then 4 else 5 end)::smallint
$$;

/**
 * The score's parts by rules, each overridable: fit = 1 + matching fit tags (at most 5); size from
 * the biggest amount among calls not closed or lost; likelihood = 1, +2 when we already have what
 * they need, +1 for a past touch, +1 when they gave to similar groups (at most 5).
 */
create function public.fr_score(p_id uuid)
returns table (fit smallint, size smallint, likelihood smallint, ready boolean)
language sql stable security definer
set search_path = ''
as $$
  with o as (select * from public.fr_organisations where id = p_id),
  have as (select s.have from public.fr_settings s where s.id = 1),
  parts as (
    select
      coalesce(o.fit_set, least(5, 1 + cardinality(o.fit_tags)))::smallint as fit,
      coalesce(o.size_set, public.fr_size((select max(coalesce(p.amount_max, p.amount_min))
        from public.fr_opportunities p
        where p.organisation_id = o.id and p.status not in ('closed', 'lost'))))::smallint as size,
      o.needs <@ (select have from have) as ready,
      o.likelihood_set, o.gives_to_similar, o.id
    from o
  )
  select p.fit, p.size,
    coalesce(p.likelihood_set, least(5, 1 + (case when p.ready then 2 else 0 end)
      + (case when exists (select 1 from public.fr_activities a where a.organisation_id = p.id)
          then 1 else 0 end)
      + (case when p.gives_to_similar then 1 else 0 end)))::smallint,
    p.ready
  from parts p
$$;
revoke all on function public.fr_score(uuid) from public, anon, authenticated;

/** One organisation's row for the lists, with its score, next deadline and next report owed. */
create function public.fr_row(o public.fr_organisations)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'name', o.name, 'website', o.website, 'domain', o.domain, 'kind', o.kind,
    'gives', to_jsonb(o.gives), 'fit_tags', to_jsonb(o.fit_tags), 'regions', to_jsonb(o.regions),
    'needs', to_jsonb(o.needs), 'stage', o.stage, 'declined_reason', o.declined_reason,
    'try_again_on', o.try_again_on, 'card', o.card, 'card_reason', o.card_reason,
    'snoozed_until', o.snoozed_until, 'updated_at', o.updated_at,
    'fit', s.fit, 'size', s.size, 'likelihood', s.likelihood,
    'score', s.fit * s.size * s.likelihood, 'ready', s.ready,
    'next_deadline', (select min(p.deadline) from public.fr_opportunities p
      where p.organisation_id = o.id and p.status in ('open', 'applied')
        and p.deadline >= current_date),
    'report_due', (select min(a.happened_on) from public.fr_activities a
      where a.organisation_id = o.id and a.kind = 'report_due'
        and a.happened_on >= current_date - 30),
    'sources', (select count(*) from public.fr_sources x where x.organisation_id = o.id),
    'found', (select x.url from public.fr_sources x where x.organisation_id = o.id
      order by x.found_on desc, x.id limit 1))
  from public.fr_score(o.id) s
$$;
revoke all on function public.fr_row(public.fr_organisations) from public, anon, authenticated;

-- --- Reading ---------------------------------------------------------------------------------

/** FR-26: every kept organisation, highest score first (the page filters the views). */
create function public.fr_register()
returns setof jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select r from (
    select public.fr_row(o) r from public.fr_organisations o where o.card = 'kept') x
    order by (r ->> 'score')::int desc, r ->> 'name';
end
$$;
revoke all on function public.fr_register() from public, anon;
grant execute on function public.fr_register() to authenticated;

/** FR-18: the approval queue, cards to check and snoozed ones that are due, highest score first. */
create function public.fr_queue()
returns setof jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select r from (
    select public.fr_row(o) r from public.fr_organisations o
    where o.card = 'to_check' or (o.card = 'snoozed' and o.snoozed_until <= current_date)) x
    order by (r ->> 'score')::int desc, r ->> 'name';
end
$$;
revoke all on function public.fr_queue() from public, anon;
grant execute on function public.fr_queue() to authenticated;

/** One organisation with everything about it. */
create function public.fr_organisation(p_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public.fr_require();
  select public.fr_row(o) || jsonb_build_object(
    'how_to_apply', o.how_to_apply, 'gives_to_similar', o.gives_to_similar,
    'fit_set', o.fit_set, 'size_set', o.size_set, 'likelihood_set', o.likelihood_set,
    'source_list', coalesce((select jsonb_agg(to_jsonb(x) order by x.found_on desc, x.id)
      from public.fr_sources x where x.organisation_id = o.id), '[]'),
    'opportunities', coalesce((select jsonb_agg(to_jsonb(p) order by p.deadline nulls last, p.title)
      from public.fr_opportunities p where p.organisation_id = o.id), '[]'),
    'contacts', coalesce((select jsonb_agg(to_jsonb(c) order by c.role)
      from public.fr_contacts c where c.organisation_id = o.id), '[]'),
    'activities', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind,
        'happened_on', a.happened_on, 'note', a.note) order by a.happened_on desc, a.created_at desc)
      from public.fr_activities a where a.organisation_id = o.id), '[]'))
  into v from public.fr_organisations o where o.id = p_id;
  if v is null then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  return v;
end
$$;
revoke all on function public.fr_organisation(uuid) from public, anon;
grant execute on function public.fr_organisation(uuid) to authenticated;

/** The fit tags and what we have. */
create function public.fr_labels()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'fit_tags', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label,
      'keywords', to_jsonb(t.keywords)) order by t.sort, t.id) from public.fr_fit_tags t), '[]'),
    'have', (select to_jsonb(s.have) from public.fr_settings s where s.id = 1));
end
$$;
revoke all on function public.fr_labels() from public, anon;
grant execute on function public.fr_labels() to authenticated;

-- --- Writing ---------------------------------------------------------------------------------

/**
 * A new "to check" card (by hand now; the collectors later, FR-b). A card for a website domain or
 * a name already in the register joins that organisation instead, keeping the new source (FR-17).
 */
create function public.fr_add_card(p_name text, p_website text, p_fact text, p_source_url text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_website text := nullif(btrim(coalesce(p_website, '')), '');
  v_domain text := public.fr_domain(p_website);
begin
  perform public.fr_require();
  select o.id into v_id from public.fr_organisations o
    where (v_domain is not null and o.domain = v_domain)
       or (o.name_key <> '' and o.name_key = public.fr_name_key(p_name))
    order by (o.card = 'kept') desc, o.created_at limit 1;
  if v_id is null then
    insert into public.fr_organisations (name, website, updated_by)
      values (btrim(p_name), v_website, auth.uid()) returning id into v_id;
    perform public.write_audit('funders.card_added', 'fr_organisation:' || v_id, null,
      jsonb_build_object('name', btrim(p_name), 'website', v_website), null);
  else
    update public.fr_organisations o set website = coalesce(o.website, v_website),
      updated_at = now(), updated_by = auth.uid() where o.id = v_id;
    perform public.write_audit('funders.card_joined', 'fr_organisation:' || v_id, null,
      jsonb_build_object('name', btrim(p_name), 'source', p_source_url), null);
  end if;
  insert into public.fr_sources (organisation_id, fact, url)
    values (v_id, btrim(coalesce(nullif(btrim(p_fact), ''), 'Found here')), btrim(p_source_url));
  return v_id;
end
$$;
revoke all on function public.fr_add_card(text, text, text, text) from public, anon;
grant execute on function public.fr_add_card(text, text, text, text) to authenticated;

/** FR-18: keep, reject (with a reason, to tune the rules) or snooze (default a week) a card. */
create function public.fr_decide(p_id uuid, p_decision text, p_reason text, p_until date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_kind text;
begin
  perform public.fr_require();
  select o.kind into v_kind from public.fr_organisations o where o.id = p_id;
  if not found then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  if p_decision = 'keep' then
    if v_kind is null then
      raise exception 'choose the kind of organisation before keeping it' using errcode = '22023';
    end if;
    update public.fr_organisations o set card = 'kept', card_reason = null, snoozed_until = null,
      stage = case when o.stage = 'to_check' then 'researched' else o.stage end
      where o.id = p_id;
  elsif p_decision = 'reject' then
    if v_reason is null then
      raise exception 'give a reason, so the rules can be tuned' using errcode = '22023';
    end if;
    update public.fr_organisations o set card = 'rejected', card_reason = v_reason,
      snoozed_until = null where o.id = p_id;
  elsif p_decision = 'snooze' then
    update public.fr_organisations o set card = 'snoozed', card_reason = v_reason,
      snoozed_until = greatest(coalesce(p_until, current_date + 7), current_date + 1)
      where o.id = p_id;
  else
    raise exception 'keep, reject or snooze' using errcode = '22023';
  end if;
  update public.fr_organisations o set updated_at = now(), updated_by = auth.uid()
    where o.id = p_id;
  perform public.write_audit('funders.' || p_decision, 'fr_organisation:' || p_id, null,
    jsonb_build_object('reason', v_reason, 'until', p_until), null);
end
$$;
revoke all on function public.fr_decide(uuid, text, text, date) from public, anon;
grant execute on function public.fr_decide(uuid, text, text, date) to authenticated;

/** Saves an organisation's details and score overrides (FR-1, FR-5 to FR-8, FR-10). */
create function public.fr_save_organisation(p_id uuid, p jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_tags text[] := array(select jsonb_array_elements_text(coalesce(p -> 'fit_tags', '[]')));
begin
  perform public.fr_require();
  select to_jsonb(o) - 'domain' - 'name_key' into v_before
    from public.fr_organisations o where o.id = p_id;
  if v_before is null then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  if exists (select 1 from unnest(v_tags) t where t not in (select id from public.fr_fit_tags)) then
    raise exception 'unknown fit tag' using errcode = '22023';
  end if;
  if (v_before ->> 'card') = 'kept' and nullif(p ->> 'kind', '') is null then
    raise exception 'a kept organisation needs its kind' using errcode = '22023';
  end if;
  update public.fr_organisations o set
    name = btrim(p ->> 'name'),
    website = nullif(btrim(coalesce(p ->> 'website', '')), ''),
    kind = nullif(p ->> 'kind', ''),
    gives = array(select jsonb_array_elements_text(coalesce(p -> 'gives', '[]'))),
    fit_tags = v_tags,
    regions = array(select jsonb_array_elements_text(coalesce(p -> 'regions', '[]'))),
    needs = array(select jsonb_array_elements_text(coalesce(p -> 'needs', '[]'))),
    how_to_apply = btrim(coalesce(p ->> 'how_to_apply', '')),
    gives_to_similar = coalesce((p ->> 'gives_to_similar')::boolean, false),
    fit_set = nullif(p ->> 'fit_set', '')::smallint,
    size_set = nullif(p ->> 'size_set', '')::smallint,
    likelihood_set = nullif(p ->> 'likelihood_set', '')::smallint,
    updated_at = now(), updated_by = auth.uid()
    where o.id = p_id;
  perform public.write_audit('funders.saved', 'fr_organisation:' || p_id, v_before,
    (select to_jsonb(o) - 'domain' - 'name_key' from public.fr_organisations o where o.id = p_id),
    null);
end
$$;
revoke all on function public.fr_save_organisation(uuid, jsonb) from public, anon;
grant execute on function public.fr_save_organisation(uuid, jsonb) to authenticated;

/** FR-9: moves an organisation along the pipeline; Declined needs a reason (and may set a date). */
create function public.fr_set_stage(p_id uuid, p_stage text, p_reason text, p_try_again date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  perform public.fr_require();
  select o.stage into v_before from public.fr_organisations o where o.id = p_id and o.card = 'kept';
  if not found then
    raise exception 'keep the organisation before moving it along' using errcode = 'P0002';
  end if;
  if p_stage = 'to_check' then
    raise exception 'a kept organisation is past To check' using errcode = '22023';
  end if;
  if p_stage = 'declined' and nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'give the reason it was declined' using errcode = '22023';
  end if;
  update public.fr_organisations o set stage = p_stage,
    declined_reason = case when p_stage = 'declined' then btrim(p_reason) end,
    try_again_on = case when p_stage = 'declined' then p_try_again end,
    updated_at = now(), updated_by = auth.uid()
    where o.id = p_id;
  perform public.write_audit('funders.stage', 'fr_organisation:' || p_id,
    jsonb_build_object('stage', v_before),
    jsonb_build_object('stage', p_stage, 'reason', p_reason, 'try_again_on', p_try_again), null);
end
$$;
revoke all on function public.fr_set_stage(uuid, text, text, date) from public, anon;
grant execute on function public.fr_set_stage(uuid, text, text, date) to authenticated;

/** Adds a source for a fact (FR-1). */
create function public.fr_add_source(p_id uuid, p_fact text, p_url text, p_found date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  insert into public.fr_sources (organisation_id, fact, url, found_on, checked_on)
    values (p_id, btrim(p_fact), btrim(p_url), coalesce(p_found, current_date), current_date);
  perform public.write_audit('funders.source', 'fr_organisation:' || p_id, null,
    jsonb_build_object('fact', btrim(p_fact), 'url', btrim(p_url)), null);
end
$$;
revoke all on function public.fr_add_source(uuid, text, text, date) from public, anon;
grant execute on function public.fr_add_source(uuid, text, text, date) to authenticated;

/** Adds (no id) or changes a funding call (FR-2). */
create function public.fr_save_opportunity(p_id uuid, p_org uuid, p jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform public.fr_require();
  if v_id is null then
    insert into public.fr_opportunities (organisation_id, title, amount_min, amount_max, deadline,
      pays_for, eligibility, link, status)
    values (p_org, btrim(p ->> 'title'), nullif(p ->> 'amount_min', '')::integer,
      nullif(p ->> 'amount_max', '')::integer, nullif(p ->> 'deadline', '')::date,
      btrim(coalesce(p ->> 'pays_for', '')), btrim(coalesce(p ->> 'eligibility', '')),
      nullif(btrim(coalesce(p ->> 'link', '')), ''), coalesce(nullif(p ->> 'status', ''), 'open'))
    returning id into v_id;
  else
    update public.fr_opportunities x set title = btrim(p ->> 'title'),
      amount_min = nullif(p ->> 'amount_min', '')::integer,
      amount_max = nullif(p ->> 'amount_max', '')::integer,
      deadline = nullif(p ->> 'deadline', '')::date,
      pays_for = btrim(coalesce(p ->> 'pays_for', '')),
      eligibility = btrim(coalesce(p ->> 'eligibility', '')),
      link = nullif(btrim(coalesce(p ->> 'link', '')), ''),
      status = coalesce(nullif(p ->> 'status', ''), 'open'), updated_at = now()
      where x.id = v_id and x.organisation_id = p_org;
    if not found then
      raise exception 'no such funding call' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('funders.opportunity', 'fr_opportunity:' || v_id, null, p, null);
  return v_id;
end
$$;
revoke all on function public.fr_save_opportunity(uuid, uuid, jsonb) from public, anon;
grant execute on function public.fr_save_opportunity(uuid, uuid, jsonb) to authenticated;

/** Adds a role-based contact (FR-3). */
create function public.fr_add_contact(p_org uuid, p_role text, p_email text, p_form_link text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  insert into public.fr_contacts (organisation_id, role, email, form_link)
    values (p_org, btrim(p_role), nullif(lower(btrim(coalesce(p_email, ''))), ''),
      nullif(btrim(coalesce(p_form_link, '')), ''));
  perform public.write_audit('funders.contact_added', 'fr_organisation:' || p_org, null,
    jsonb_build_object('role', btrim(p_role)), null);
end
$$;
revoke all on function public.fr_add_contact(uuid, text, text, text) from public, anon;
grant execute on function public.fr_add_contact(uuid, text, text, text) to authenticated;

/** Removes a contact. */
create function public.fr_remove_contact(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  perform public.fr_require();
  delete from public.fr_contacts c where c.id = p_id returning c.organisation_id into v_org;
  if v_org is null then
    raise exception 'no such contact' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.contact_removed', 'fr_organisation:' || v_org, null, null,
    null);
end
$$;
revoke all on function public.fr_remove_contact(uuid) from public, anon;
grant execute on function public.fr_remove_contact(uuid) to authenticated;

/** Records a touch (FR-4). */
create function public.fr_add_activity(p_org uuid, p_kind text, p_on date, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  insert into public.fr_activities (organisation_id, kind, happened_on, note, created_by)
    values (p_org, p_kind, coalesce(p_on, current_date), btrim(coalesce(p_note, '')), auth.uid());
  perform public.write_audit('funders.activity', 'fr_organisation:' || p_org, null,
    jsonb_build_object('kind', p_kind, 'on', coalesce(p_on, current_date)), null);
end
$$;
revoke all on function public.fr_add_activity(uuid, text, date, text) from public, anon;
grant execute on function public.fr_add_activity(uuid, text, date, text) to authenticated;

/** FR-17: merges one organisation into another, keeping every source, call, contact and touch. */
create function public.fr_merge(p_keep uuid, p_drop uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform public.fr_require();
  if p_keep = p_drop then
    raise exception 'choose two different organisations' using errcode = '22023';
  end if;
  select o.name into v_name from public.fr_organisations o where o.id = p_drop;
  if v_name is null or not exists (select 1 from public.fr_organisations where id = p_keep) then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  update public.fr_sources set organisation_id = p_keep where organisation_id = p_drop;
  update public.fr_opportunities set organisation_id = p_keep where organisation_id = p_drop;
  update public.fr_contacts set organisation_id = p_keep where organisation_id = p_drop;
  update public.fr_activities set organisation_id = p_keep where organisation_id = p_drop;
  update public.fr_organisations k set
    website = coalesce(k.website, d.website), kind = coalesce(k.kind, d.kind),
    gives = array(select distinct unnest(k.gives || d.gives)),
    fit_tags = array(select distinct unnest(k.fit_tags || d.fit_tags)),
    regions = array(select distinct unnest(k.regions || d.regions)),
    needs = array(select distinct unnest(k.needs || d.needs)),
    how_to_apply = case when k.how_to_apply = '' then d.how_to_apply else k.how_to_apply end,
    gives_to_similar = k.gives_to_similar or d.gives_to_similar,
    updated_at = now(), updated_by = auth.uid()
    from public.fr_organisations d where k.id = p_keep and d.id = p_drop;
  delete from public.fr_organisations where id = p_drop;
  perform public.write_audit('funders.merged', 'fr_organisation:' || p_keep, null,
    jsonb_build_object('merged', p_drop, 'name', v_name), null);
end
$$;
revoke all on function public.fr_merge(uuid, uuid) from public, anon;
grant execute on function public.fr_merge(uuid, uuid) to authenticated;

/** Adds or changes a fit tag (FR-7). */
create function public.fr_save_fit_tag(p_id text, p_label text, p_keywords text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  insert into public.fr_fit_tags (id, label, keywords, sort)
    values (p_id, btrim(p_label),
      array(select lower(btrim(k)) from unnest(coalesce(p_keywords, '{}')) k where btrim(k) <> ''),
      (select coalesce(max(sort), 0) + 1 from public.fr_fit_tags))
    on conflict (id) do update set label = excluded.label, keywords = excluded.keywords;
  perform public.write_audit('funders.fit_tag', 'fr_fit_tag:' || p_id, null,
    jsonb_build_object('label', btrim(p_label)), null);
end
$$;
revoke all on function public.fr_save_fit_tag(text, text, text[]) from public, anon;
grant execute on function public.fr_save_fit_tag(text, text, text[]) to authenticated;

/** What we already have (PBO and 18A, NPO number, B-BBEE certificate, audited statements). */
create function public.fr_set_have(p_have text[]) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text[];
begin
  perform public.fr_require();
  select s.have into v_before from public.fr_settings s where s.id = 1;
  update public.fr_settings set have = array(select distinct unnest(coalesce(p_have, '{}'))),
    updated_at = now(), updated_by = auth.uid() where id = 1;
  perform public.write_audit('funders.have', 'fr_settings', to_jsonb(v_before), to_jsonb(p_have),
    null);
end
$$;
revoke all on function public.fr_set_have(text[]) from public, anon;
grant execute on function public.fr_set_have(text[]) to authenticated;
