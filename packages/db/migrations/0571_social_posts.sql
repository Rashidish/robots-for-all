-- Social posts SOC-a (docs/specs/social-posts.md SOC-1 to SOC-8, SOC-14, SOC-15; private): text
-- drafts per platform from a source the growth engine holds, checked before anyone sees them.
--   * Sources (SOC-1): an idea starts only from a facts-library entry, a published lesson or
--     Nugget (the back office checks it is published in the repository), an event with public
--     results or open to the public, a published STEM Brief issue, a live impact count (minimum
--     group 10), an approved testimonial with consent for social media (the quote only, never the
--     name, while the testimonials legal switch is on), or the owner's checked note. The owner's
--     voice note (SOC-3) is typed for now: recording and transcription come later. No source, no
--     idea, so no draft; the source is kept with the idea and shown on every draft.
--   * The founder's two hats (SOC-4): an idea is for the Robots For All accounts or the founder's
--     own LinkedIn (owner only). Founder drafts are checked against a block list the owner keeps
--     (the employer's names and work topics); the list lives here, never in code or a prompt.
--   * Platforms (SOC-5 to SOC-8): media, rhythm (posts a week, days, times, quiet days), length,
--     hashtags (at most 3) and whether the link must end the post, all settings. One idea is cut
--     once per platform. LinkedIn (company and founder), Instagram, TikTok, YouTube Shorts and the
--     WhatsApp Channel start on; Facebook and X off.
--   * Pre-checks (SOC-14): source, claims (GE-5's check plus SOC-2: no prices, partners named
--     only with social permission, no invented numbers, no ranking of learners, the trademark and
--     "micro:bit" rules, planned features said as planned), the employer check, the voice
--     profile's ban list and the platform format. The helper service revises a failing draft
--     once; a draft that still fails shows the failed checks and can't be approved.
--   * Voice profile (SOC-15): tone, examples, ban list and rules, versioned; each draft records
--     the version used.
--   * The weekly batch (SOC-16, stored now): ideas belong to the week they are for (the Monday);
--     the batch is made on a day and time set here (default Sunday 16:00). The approval queue on
--     a phone is SOC-b.
-- AI drafting goes through the helper service (/helper/social, prompt social-v1) behind the
-- social_ai switch with GE-3's caps. Nothing is posted from here: there is no posting at all yet.

-- --- Settings -----------------------------------------------------------------------------------

create table public.soc_settings (
  id int primary key default 1 check (id = 1),
  -- The weekly batch (SOC-16): 0 Sunday to 6 Saturday, South African time.
  batch_dow int not null default 0 check (batch_dow between 0 and 6),
  batch_time time not null default '16:00',
  -- The founder's block list (SOC-4): owner only, never shown to anyone else or sent to the AI.
  founder_block_names text[] not null default '{}' check (cardinality(founder_block_names) <= 40),
  founder_block_topics text[] not null default array['banking', 'bank', 'banks',
    'financial services', 'information security', 'security operations', 'my employer',
    'my day job'] check (cardinality(founder_block_topics) <= 80),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.soc_settings (id) values (1);
alter table public.soc_settings enable row level security;
revoke all on public.soc_settings from public, anon, authenticated;

create table public.soc_platforms (
  key text primary key check (key in ('linkedin_company', 'linkedin_founder', 'instagram',
    'tiktok', 'youtube_shorts', 'whatsapp_channel', 'facebook', 'x')),
  label text not null,
  account text not null check (account in ('company', 'founder')),
  on_now boolean not null default false,
  -- What a draft is (text only in SOC-a: a picture or carousel is its text and a brief).
  media text[] not null check (cardinality(media) >= 1
    and media <@ array['text', 'picture', 'document', 'carousel', 'video_script']),
  per_week_min int not null check (per_week_min between 0 and 14),
  per_week_max int not null check (per_week_max between 0 and 14),
  -- Preferred days (0 Sunday to 6 Saturday) and times (HH:MM, South African time).
  days int[] not null check (days <@ array[0, 1, 2, 3, 4, 5, 6]),
  times text[] not null check (cardinality(times) between 1 and 4),
  max_chars int not null check (max_chars between 100 and 5000),
  max_hashtags int not null check (max_hashtags between 0 and 3),
  needs_link boolean not null default false,
  -- Posted by hand from the approved draft (the WhatsApp Channel, SOC-22).
  by_hand boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (per_week_min <= per_week_max),
  check (account = 'founder' or key <> 'linkedin_founder')
);
insert into public.soc_platforms (key, label, account, on_now, media, per_week_min, per_week_max,
  days, times, max_chars, max_hashtags, needs_link, by_hand, sort) values
  ('linkedin_company', 'LinkedIn (company page)', 'company', true,
   array['picture', 'document', 'video_script'], 3, 3, array[2, 3, 4], array['08:00'], 3000, 3,
   false, false, 1),
  ('linkedin_founder', 'LinkedIn (founder)', 'founder', true, array['text', 'picture'], 2, 2,
   array[2, 4], array['07:30'], 3000, 3, false, false, 2),
  ('instagram', 'Instagram', 'company', true, array['video_script', 'carousel'], 3, 4,
   array[1, 3, 5, 6], array['18:00'], 2200, 3, false, false, 3),
  ('tiktok', 'TikTok', 'company', true, array['video_script'], 4, 5, array[1, 2, 3, 4, 5],
   array['17:00'], 2200, 3, false, false, 4),
  ('youtube_shorts', 'YouTube Shorts', 'company', true, array['video_script'], 3, 4,
   array[2, 4, 6], array['17:00'], 1000, 3, false, false, 5),
  ('whatsapp_channel', 'WhatsApp Channel', 'company', true, array['text', 'picture'], 2, 2,
   array[2, 5], array['12:00'], 500, 0, true, true, 6),
  ('facebook', 'Facebook', 'company', false, array['picture', 'video_script'], 3, 3,
   array[2, 4, 6], array['18:00'], 2000, 3, false, false, 7),
  ('x', 'X', 'company', false, array['text'], 3, 3, array[1, 3, 5], array['12:00'], 280, 2,
   false, false, 8);
alter table public.soc_platforms enable row level security;
revoke all on public.soc_platforms from public, anon, authenticated;

/** Quiet days (SOC-7): exam weeks, public holidays. Nothing is placed on them. */
create table public.soc_quiet_days (
  day date primary key,
  reason text not null check (char_length(reason) between 2 and 120)
);
alter table public.soc_quiet_days enable row level security;
revoke all on public.soc_quiet_days from public, anon, authenticated;

/** The brand voice profile (SOC-15), versioned: the latest version is the one used. */
create table public.soc_voice (
  version int primary key check (version > 0),
  tone text not null check (char_length(tone) between 10 and 2000),
  examples text[] not null default '{}' check (cardinality(examples) <= 12),
  ban text[] not null default '{}' check (cardinality(ban) <= 200),
  rules text[] not null default '{}' check (cardinality(rules) <= 60),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
insert into public.soc_voice (version, tone, ban, rules) values (1,
  'Warm, plain, confident, never hype. Short sentences in plain South African English. Show what happened and what a teacher, parent or learner can do next.',
  array['game-changer', 'game changer', 'in today''s fast-paced world', 'fast-paced world',
    'delve', 'unlock', 'unleash', 'revolutionise', 'revolutionize', 'revolutionary',
    'cutting-edge', 'cutting edge', 'seamless', 'seamlessly', 'empower', 'synergy',
    'leverage', 'next-level', 'supercharge', 'elevate', 'paradigm', 'moreover', 'furthermore',
    'in conclusion', 'in a world where', 'look no further', 'it''s not just', 'buckle up'],
  array['Every post rests on its one source: say what it says, nothing more.',
    'Say "brick-system compatible", never the trademark; write "micro:bit" as a word.',
    'Never a price, never a ranking of learners, never a child''s name or a school''s name.']);
alter table public.soc_voice enable row level security;
revoke all on public.soc_voice from public, anon, authenticated;

/** The current voice version. */
create function public.soc_voice_now() returns int
language sql stable security definer
set search_path = ''
as $$
  select max(v.version) from public.soc_voice v
$$;
revoke all on function public.soc_voice_now() from public, anon, authenticated;

/** A partner may be named on social media only with its own permission (SOC-2). */
alter table public.fr_organisations add column may_post boolean not null default false;

-- --- Owner's notes (SOC-3, typed for now) --------------------------------------------------------

create table public.soc_notes (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 10 and 4000),
  -- The owner confirms: no other people's, schools' or children's names, unless already public.
  checked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.soc_notes enable row level security;
revoke all on public.soc_notes from public, anon, authenticated;

-- --- Ideas and drafts ---------------------------------------------------------------------------

create table public.soc_ideas (
  id uuid primary key default gen_random_uuid(),
  source_kind text not null check (source_kind in ('fact', 'lesson', 'nugget', 'event', 'brief',
    'impact', 'testimonial', 'note')),
  source_ref text not null check (char_length(source_ref) between 1 and 80),
  -- The source as the drafter saw it (shown on every draft).
  source_title text not null check (char_length(source_title) between 1 and 200),
  source_text text not null check (char_length(source_text) between 1 and 6000),
  account text not null check (account in ('company', 'founder')),
  -- The Monday of the week the drafts are for (the weekly batch, SOC-16).
  week date not null check (extract(isodow from week) = 1),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index soc_ideas_week on public.soc_ideas (week desc, created_at);
alter table public.soc_ideas enable row level security;
revoke all on public.soc_ideas from public, anon, authenticated;

create table public.soc_drafts (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.soc_ideas (id) on delete cascade,
  platform text not null references public.soc_platforms (key),
  media text not null check (media in ('text', 'picture', 'document', 'carousel',
    'video_script')),
  body text not null check (char_length(body) between 1 and 12000),
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 10),
  post_at timestamptz,
  voice_version int not null references public.soc_voice (version),
  prompt text check (prompt is null or prompt ~ '^[a-z]+-v[0-9]+$'),
  ai boolean not null default false,
  -- The AI's one revision after a failed check has been used (SOC-14).
  revised boolean not null default false,
  -- The failed checks: [{ "check": "...", "text": "..." }]; empty when it passes.
  checks jsonb not null default '[]'::jsonb check (jsonb_typeof(checks) = 'array'),
  status text not null check (status in ('ready', 'failed', 'approved')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  -- One idea, cut once per platform (SOC-6).
  unique (idea_id, platform),
  check ((status = 'approved') = (approved_at is not null)),
  check (status <> 'failed' or jsonb_array_length(checks) > 0),
  check (status = 'failed' or jsonb_array_length(checks) = 0)
);
create index soc_drafts_platform_at on public.soc_drafts (platform, post_at);
alter table public.soc_drafts enable row level security;
revoke all on public.soc_drafts from public, anon, authenticated;

-- --- Who may do what ----------------------------------------------------------------------------

/** Owner or communications draft company posts; only the owner (the founder) his own (SOC-4). */
create function public.soc_require(p_account text) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_account = 'founder' then
    if not public.has_role('owner') then
      raise exception 'only the founder drafts his own posts' using errcode = '42501';
    end if;
  else
    perform public.ge_require('social');
  end if;
  return auth.uid();
end
$$;
revoke all on function public.soc_require(text) from public, anon, authenticated;

create function public.soc_require_owner() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner changes the social settings' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.soc_require_owner() from public, anon, authenticated;

-- --- Sources (SOC-1) ----------------------------------------------------------------------------

create function public.soc_live_label(p_key text) returns text
language sql immutable
set search_path = ''
as $$
  select case p_key
    when 'learners_enrolled' then 'Learners enrolled'
    when 'schools_and_clubs' then 'Schools and clubs'
    when 'lessons_taught' then 'Lessons taught in the last 12 months'
    when 'answer_sheets' then 'Answer sheets returned in the last 12 months'
    when 'badges_awarded' then 'Badges earned in the last 12 months' end
$$;

/** An event a post may be about: public results confirmed, or open to the public now. */
create function public.soc_event_ok(c public.competitions) returns boolean
language sql stable
set search_path = ''
as $$
  select public.ge_event_ok(c)
      or ((c.official or c.visibility = 'public') and c.hidden_at is null and not c.needs_check
          and c.status = 'open' and c.closes_at > now())
$$;
revoke all on function public.soc_event_ok(public.competitions) from public, anon, authenticated;

/**
 * A source as it stands now: { title, text } or null when there is none (or it is no longer
 * usable: withdrawn, unpublished, under the minimum group). Lessons and Nuggets live in the
 * repository: the back office checks they are published and gives their title and words
 * (p_given). Internal.
 */
create function public.soc_source(p_kind text, p_ref text, p_given text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_kind = 'fact' then
    select jsonb_build_object('title', 'Facts library: ' || f.label, 'text', f.value) into v
      from public.fr_facts f where f.key = p_ref;
  elsif p_kind = 'impact' then
    select jsonb_build_object('title', 'Impact reporting: ' || public.soc_live_label(e.key),
        'text', format('%s: %s (impact reporting, counted only in groups of at least 10)',
          public.soc_live_label(e.key), e.value #>> '{}')) into v
      from jsonb_each(public.ge_live_counts()) e
     where e.key = p_ref and public.soc_live_label(e.key) is not null;
  elsif p_kind = 'brief' then
    if p_ref ~ '^[0-9a-f-]{36}$' then
      select jsonb_build_object('title', 'The STEM Brief ' || i.month || ': '
          || btrim(b.brief ->> 'title'),
          'text', concat_ws(E'\n', btrim(b.brief ->> 'title'),
            nullif(public.ge_cut(public.ge_brief_insight(b.brief), 1500), ''),
            'Read it at robotsforall.org.za/stem-brief/' || i.month || '/')) into v
        from public.newsletter_issues i
        cross join lateral (select coalesce(i.partners -> 'en', (select e.value
          from jsonb_each(i.partners) e order by e.key limit 1)) as brief) b
       where i.id = p_ref::uuid and i.status = 'published'
         and coalesce(btrim(b.brief ->> 'title'), '') <> '';
    end if;
  elsif p_kind = 'event' then
    if p_ref ~ '^[0-9a-f-]{36}$' then
      -- The event's name, kind and dates only: never a place, a team, a school or a learner.
      select jsonb_build_object('title', 'Event: ' || c.name, 'text', concat_ws(E'\n',
          'Event: ' || c.name,
          case when c.official then 'An official Robots For All competition' end,
          'Kind: ' || c.format,
          'Opens: ' || (c.opens_at at time zone 'Africa/Johannesburg')::date,
          'Closes: ' || (c.closes_at at time zone 'Africa/Johannesburg')::date,
          case when c.results_confirmed_at is not null
            then 'Results confirmed and public on the event''s results page' end)) into v
        from public.competitions c where c.id = p_ref::uuid and public.soc_event_ok(c);
    end if;
  elsif p_kind = 'testimonial' then
    -- The quote only, never who gave it (GE-3: no personal data to the AI).
    if p_ref ~ '^[0-9a-f-]{36}$' and public.legal_switch_on('testimonials') then
      select jsonb_build_object('title', 'Testimonial from a ' || t.giver_kind,
          'text', format('A %s said: "%s"', t.giver_kind, t.quote)) into v
        from public.ge_testimonials t
       where t.id = p_ref::uuid and t.withdrawn_at is null and t.quote is not null
         and 'social' = any (t.uses);
    end if;
  elsif p_kind = 'note' then
    if p_ref ~ '^[0-9a-f-]{36}$' then
      select jsonb_build_object('title', 'The owner''s note of '
          || to_char(n.created_at at time zone 'Africa/Johannesburg', 'YYYY-MM-DD'),
          'text', n.body) into v
        from public.soc_notes n where n.id = p_ref::uuid and n.checked_at is not null;
    end if;
  elsif p_kind in ('lesson', 'nugget') then
    if p_ref ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(btrim(coalesce(p_given, ''))) > 0 then
      v := jsonb_build_object('title', case when p_kind = 'lesson' then 'Published lesson: '
          else 'Published Nugget: ' end || p_ref, 'text', left(btrim(p_given), 3000));
    end if;
  end if;
  return v;
end
$$;
revoke all on function public.soc_source(text, text, text) from public, anon, authenticated;

/** What may be picked as a source now (lessons and Nuggets come from the repository). */
create function public.soc_sources() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_owner boolean := public.has_role('owner');
begin
  perform public.ge_require('social');
  return jsonb_build_object(
    'facts', coalesce((select jsonb_agg(jsonb_build_object('ref', f.key, 'title', f.label)
      order by f.sort, f.key) from public.fr_facts f), '[]'::jsonb),
    'impact', coalesce((select jsonb_agg(jsonb_build_object('ref', e.key,
        'title', public.soc_live_label(e.key) || ': ' || (e.value #>> '{}')) order by e.key)
      from jsonb_each(public.ge_live_counts()) e
     where public.soc_live_label(e.key) is not null), '[]'::jsonb),
    'briefs', coalesce((select jsonb_agg(jsonb_build_object('ref', i.id,
        'title', 'The STEM Brief ' || i.month) order by i.month desc)
      from public.newsletter_issues i
     where i.status = 'published' and public.soc_source('brief', i.id::text, null) is not null),
      '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('ref', c.id, 'title', c.name)
      order by c.closes_at desc) from public.competitions c where public.soc_event_ok(c)),
      '[]'::jsonb),
    'testimonials', case when public.legal_switch_on('testimonials') then
      coalesce((select jsonb_agg(jsonb_build_object('ref', t.id,
          'title', 'A ' || t.giver_kind || ': ' || left(t.quote, 60)) order by t.recorded_at desc)
        from public.ge_testimonials t
       where t.withdrawn_at is null and t.quote is not null and 'social' = any (t.uses)),
        '[]'::jsonb) else '[]'::jsonb end,
    'notes', case when v_owner then
      coalesce((select jsonb_agg(jsonb_build_object('ref', n.id, 'title', left(n.body, 80),
          'body', n.body, 'checked', n.checked_at is not null) order by n.created_at desc)
        from public.soc_notes n), '[]'::jsonb) else '[]'::jsonb end);
end
$$;
revoke all on function public.soc_sources() from public, anon;
grant execute on function public.soc_sources() to authenticated;

-- --- The owner's notes --------------------------------------------------------------------------

/** Saves a typed note (a new one when p_id is null); changing it takes back the check. */
create function public.soc_note_save(p_id uuid, p_body text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform public.soc_require_owner();
  if v_id is null then
    insert into public.soc_notes (body, created_by) values (btrim(p_body), auth.uid())
      returning id into v_id;
  else
    update public.soc_notes n set body = btrim(p_body), checked_at = null, updated_at = now()
     where n.id = v_id;
    if not found then
      raise exception 'no such note' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('social.note', 'soc_note:' || v_id, null, null, null);
  return v_id;
end
$$;
revoke all on function public.soc_note_save(uuid, text) from public, anon;
grant execute on function public.soc_note_save(uuid, text) to authenticated;

/** The owner confirms the note's text: only a checked note can be a source (SOC-3). */
create function public.soc_note_check(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.soc_require_owner();
  update public.soc_notes n set checked_at = now() where n.id = p_id;
  if not found then
    raise exception 'no such note' using errcode = 'P0002';
  end if;
  perform public.write_audit('social.note_checked', 'soc_note:' || p_id, null, null, null);
end
$$;
revoke all on function public.soc_note_check(uuid) from public, anon;
grant execute on function public.soc_note_check(uuid) to authenticated;

create function public.soc_note_remove(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.soc_require_owner();
  delete from public.soc_notes n where n.id = p_id;
  if not found then
    raise exception 'no such note' using errcode = 'P0002';
  end if;
  perform public.write_audit('social.note_removed', 'soc_note:' || p_id, null, null, null);
end
$$;
revoke all on function public.soc_note_remove(uuid) from public, anon;
grant execute on function public.soc_note_remove(uuid) to authenticated;

-- --- The checks (SOC-2, SOC-4, SOC-14, SOC-15) ----------------------------------------------------

/** p_text contains p_term as whole words, ignoring case (internal). */
create function public.soc_has_term(p_text text, p_term text) returns boolean
language sql immutable
set search_path = ''
as $$
  select char_length(btrim(coalesce(p_term, ''))) > 0 and coalesce(p_text, '') ~* ('(^|[^[:alnum:]])'
    || regexp_replace(btrim(p_term), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g')
    || '($|[^[:alnum:]])')
$$;

/**
 * The failed checks for a post's text, as [{ check, text }] (empty when it passes). The source
 * comes from the idea; numbers may come only from it, the story, the facts library or the live
 * counts (GE-5). Internal.
 */
create function public.soc_check(
  p_platform text, p_media text, p_account text, p_body text, p_hashtags text[],
  p_source text, p_voice int
) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  f jsonb := '[]'::jsonb;
  p public.soc_platforms;
  s public.soc_settings;
  v public.soc_voice;
  g jsonb;
  t text;
  o record;
  v_body text := coalesce(p_body, '');
  v_tags int;
  v_emoji int;
begin
  select * into p from public.soc_platforms x where x.key = p_platform;
  select * into s from public.soc_settings where id = 1;
  select * into v from public.soc_voice x where x.version = p_voice;

  -- Fact linked (SOC-1).
  if coalesce(btrim(p_source), '') = '' then
    f := f || jsonb_build_object('check', 'source', 'text', 'The post has no source: no source, no post');
  end if;

  -- The claims check (GE-5): claims not yet built, numbers without a source. Partners are
  -- checked below against their social permission instead of may_name.
  for g in select x from jsonb_array_elements(public.ge_check(v_body, null,
      jsonb_build_array(coalesce(p_source, '')))) x loop
    if g ->> 'kind' in ('claim', 'number') then
      f := f || jsonb_build_object('check', 'claims', 'text', g ->> 'text');
    end if;
  end loop;
  for o in select r.name from public.fr_organisations r
            where r.card = 'kept' and not r.may_post and char_length(r.name) >= 4 loop
    if public.soc_has_term(v_body, o.name) then
      f := f || jsonb_build_object('check', 'claims', 'text',
        format('%s is named without their permission for social media', o.name));
    end if;
  end loop;

  -- SOC-2: no prices.
  if v_body ~* '(\mR ?[0-9]|\mZAR\M|\mrands?\M|\$ ?[0-9]|\mprices?\M|\mpriced\M|\mper month\M|\mdiscount)' then
    f := f || jsonb_build_object('check', 'claims', 'text', 'A price: posts never give prices');
  end if;
  -- SOC-2: no ranking of learners.
  if v_body ~* '(\mtop [0-9]+\M|\mtop (learners?|students?|kids|children|pupils)\M|\mbest (learners?|students?|kids|pupils)\M|\mranked\M|\mranking\M|\mleaderboard\M|\mnumber one\M|\m(first|second|third) place\M|\mwinners?\M|#1\M)' then
    f := f || jsonb_build_object('check', 'claims', 'text', 'A ranking of learners: posts never rank learners');
  end if;
  -- SOC-2: the trademark, and micro:bit as a word.
  if v_body ~* '\mlego\M' then
    f := f || jsonb_build_object('check', 'claims', 'text', 'Say "brick-system compatible", never the trademark');
  end if;
  if v_body ~* 'micro[ _-]?bit' or (v_body ~* 'micro:bit' and v_body ~ 'Micro:|MICRO:|micro:B|micro:BIT') then
    f := f || jsonb_build_object('check', 'claims', 'text', 'Write "micro:bit" as one lowercase word with its colon');
  end if;

  -- SOC-4: the founder's two hats.
  if p_account = 'founder' then
    foreach t in array s.founder_block_names || s.founder_block_topics loop
      if public.soc_has_term(v_body, t) or exists (select 1 from unnest(coalesce(p_hashtags,
          '{}')) h where public.soc_has_term(h, t)) then
        f := f || jsonb_build_object('check', 'employer', 'text',
          'Names the founder''s employer or a work topic: founder posts stay off his day job');
        exit;
      end if;
    end loop;
  end if;

  -- SOC-15: the voice profile's ban list, and no emoji walls.
  if v.version is not null then
    foreach t in array v.ban loop
      if position(lower(t) in lower(v_body)) > 0 then
        f := f || jsonb_build_object('check', 'voice', 'text',
          format('"%s" is on the voice profile''s ban list', t));
      end if;
    end loop;
  end if;
  v_emoji := (select count(*) from regexp_matches(v_body,
    '[\U0001F300-\U0001FAFF\u2600-\u27BF]', 'g'));
  if v_emoji > 3 then
    f := f || jsonb_build_object('check', 'voice', 'text', format('%s emoji: at most 3', v_emoji));
  end if;

  -- Platform format (SOC-14).
  if p.key is null then
    f := f || jsonb_build_object('check', 'format', 'text', 'No such platform');
  else
    if not (p_media = any (p.media)) then
      f := f || jsonb_build_object('check', 'format', 'text',
        format('%s is not a media type for %s', replace(p_media, '_', ' '), p.label));
    end if;
    if char_length(v_body) > p.max_chars then
      f := f || jsonb_build_object('check', 'format', 'text',
        format('%s characters: %s allows %s', char_length(v_body), p.label, p.max_chars));
    end if;
    v_tags := coalesce(cardinality(p_hashtags), 0)
      + (select count(*) from regexp_matches(v_body, '(^|\s)#[[:alnum:]_]+', 'g'));
    if v_tags > least(p.max_hashtags, 3) then
      f := f || jsonb_build_object('check', 'format', 'text',
        format('%s hashtags: %s allows %s', v_tags, p.label, least(p.max_hashtags, 3)));
    end if;
    -- SOC-8: videos and pictures end on the link, and platforms that need it carry it.
    if (p.needs_link or p_media in ('video_script', 'picture', 'carousel'))
       and position('robotsforall.org.za' in lower(v_body)) = 0 then
      f := f || jsonb_build_object('check', 'format', 'text', 'End on the link robotsforall.org.za');
    end if;
  end if;
  return f;
end
$$;
revoke all on function public.soc_check(text, text, text, text, text[], text, int)
  from public, anon, authenticated;

-- --- The weekly batch and the rhythm (SOC-7, SOC-16) ---------------------------------------------

/** The Monday of the week the next batch is for: the coming week, South African time. */
create function public.soc_batch_week() returns date
language sql stable
set search_path = ''
as $$
  select date_trunc('week', (now() at time zone 'Africa/Johannesburg'))::date + 7
$$;

/**
 * The first free slot for a platform in a week: its preferred days and times, skipping quiet
 * days and slots taken by its other drafts; null when the week's rhythm (per_week_max) is full.
 */
create function public.soc_next_slot(p_platform text, p_week date, p_except uuid)
returns timestamptz
language plpgsql stable security definer
set search_path = ''
as $$
declare
  p public.soc_platforms;
  d date;
  t text;
  v_at timestamptz;
  v_taken int;
begin
  select * into p from public.soc_platforms x where x.key = p_platform;
  if not found then
    return null;
  end if;
  select count(*) into v_taken from public.soc_drafts s join public.soc_ideas i on i.id = s.idea_id
   where s.platform = p_platform and i.week = p_week and s.id is distinct from p_except;
  if v_taken >= p.per_week_max then
    return null;
  end if;
  for d in select p_week + n from generate_series(0, 6) n loop
    continue when not (extract(dow from d)::int = any (p.days));
    continue when exists (select 1 from public.soc_quiet_days q where q.day = d);
    foreach t in array p.times loop
      v_at := (d + t::time) at time zone 'Africa/Johannesburg';
      if not exists (select 1 from public.soc_drafts s where s.platform = p_platform
                      and s.post_at = v_at and s.id is distinct from p_except) then
        return v_at;
      end if;
    end loop;
  end loop;
  return null;
end
$$;
revoke all on function public.soc_next_slot(text, date, uuid) from public, anon, authenticated;

-- --- Ideas (SOC-1, SOC-6) -----------------------------------------------------------------------

/**
 * An idea from one source for the coming week's batch. No source, no idea (acceptance 1): an
 * unknown or unusable source is refused. Founder ideas are the owner's only.
 */
create function public.soc_idea_create(p_kind text, p_ref text, p_given text, p_account text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_src jsonb;
  v_id uuid;
begin
  if p_account not in ('company', 'founder') then
    raise exception 'a post is for the company accounts or the founder' using errcode = '22023';
  end if;
  perform public.soc_require(p_account);
  v_src := public.soc_source(p_kind, p_ref, p_given);
  if v_src is null or coalesce(btrim(v_src ->> 'text'), '') = '' then
    raise exception 'no source, no draft: pick a source the growth engine holds'
      using errcode = '22023';
  end if;
  insert into public.soc_ideas (source_kind, source_ref, source_title, source_text, account,
    week, created_by)
  values (p_kind, p_ref, left(v_src ->> 'title', 200), left(v_src ->> 'text', 6000), p_account,
    public.soc_batch_week(), auth.uid())
  returning id into v_id;
  perform public.write_audit('social.idea', 'soc_idea:' || v_id, null,
    jsonb_build_object('source', p_kind, 'ref', p_ref, 'account', p_account), null);
  return v_id;
end
$$;
revoke all on function public.soc_idea_create(text, text, text, text) from public, anon;
grant execute on function public.soc_idea_create(text, text, text, text) to authenticated;

create function public.soc_idea_remove(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.soc_ideas;
begin
  select * into i from public.soc_ideas x where x.id = p_id;
  if not found then
    raise exception 'no such idea' using errcode = 'P0002';
  end if;
  perform public.soc_require(i.account);
  delete from public.soc_ideas x where x.id = p_id;
  perform public.write_audit('social.idea_removed', 'soc_idea:' || p_id, null, null, null);
end
$$;
revoke all on function public.soc_idea_remove(uuid) from public, anon;
grant execute on function public.soc_idea_remove(uuid) to authenticated;

/** The platforms an idea is cut for: on, for its account (internal). */
create function public.soc_platforms_for(p_account text) returns setof public.soc_platforms
language sql stable security definer
set search_path = ''
as $$
  select * from public.soc_platforms p where p.on_now and p.account = p_account order by p.sort
$$;
revoke all on function public.soc_platforms_for(text) from public, anon, authenticated;

-- --- Drafts (SOC-6, SOC-14) ---------------------------------------------------------------------

/**
 * Saves a post's draft and checks it (SOC-14). A new one (p_id null) is cut for one platform of
 * the idea; saving again (a person's edit, or the AI's one revision with p_revised) checks it
 * again and takes back an approval. Returns { id, status, checks }. Audited.
 */
create function public.soc_draft_save(
  p_id uuid, p_idea uuid, p_platform text, p_media text, p_body text, p_hashtags text[],
  p_ai boolean, p_revised boolean, p_prompt text
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.soc_ideas;
  d public.soc_drafts;
  p public.soc_platforms;
  v_id uuid := p_id;
  v_tags text[];
  v_voice int := public.soc_voice_now();
  v_checks jsonb;
  v_platform text;
  v_media text;
begin
  if v_id is not null then
    select * into d from public.soc_drafts x where x.id = v_id for update;
    if not found then
      raise exception 'no such draft' using errcode = 'P0002';
    end if;
    select * into i from public.soc_ideas x where x.id = d.idea_id;
    v_platform := d.platform;
    v_media := coalesce(p_media, d.media);
  else
    select * into i from public.soc_ideas x where x.id = p_idea;
    if not found then
      raise exception 'no source, no draft: a post is cut from an idea' using errcode = '22023';
    end if;
    v_platform := p_platform;
    v_media := p_media;
  end if;
  perform public.soc_require(i.account);
  select * into p from public.soc_platforms x where x.key = v_platform;
  if not found or not p.on_now or p.account <> i.account then
    raise exception 'that platform is off or not for this account' using errcode = '22023';
  end if;
  if not (v_media = any (p.media)) then
    raise exception '% is not a media type for %', v_media, p.label using errcode = '22023';
  end if;
  -- A revision or an edit without hashtags keeps the draft's own.
  v_tags := coalesce((select array_agg(distinct '#' || regexp_replace(h, '^#+|[^[:alnum:]_]', '', 'g'))
    from unnest(coalesce(p_hashtags, case when v_id is not null then d.hashtags end, '{}')) h
    where regexp_replace(h, '^#+|[^[:alnum:]_]', '', 'g') <> ''), '{}');
  v_checks := public.soc_check(v_platform, v_media, i.account, p_body, v_tags, i.source_text,
    v_voice);
  if v_id is null then
    insert into public.soc_drafts (idea_id, platform, media, body, hashtags, post_at,
      voice_version, prompt, ai, revised, checks, status, created_by)
    values (i.id, v_platform, v_media, btrim(p_body), v_tags,
      public.soc_next_slot(v_platform, i.week, null), v_voice, p_prompt, coalesce(p_ai, false),
      false, v_checks, case when jsonb_array_length(v_checks) > 0 then 'failed' else 'ready' end,
      auth.uid())
    returning id into v_id;
    perform public.write_audit('social.draft', 'soc_draft:' || v_id, null,
      jsonb_build_object('idea', i.id, 'platform', v_platform, 'media', v_media,
        'ai', coalesce(p_ai, false), 'voice', v_voice, 'prompt', p_prompt,
        'failed', jsonb_array_length(v_checks)), null);
  else
    update public.soc_drafts x set media = v_media, body = btrim(p_body), hashtags = v_tags,
      voice_version = v_voice, prompt = coalesce(p_prompt, x.prompt),
      revised = x.revised or coalesce(p_revised, false), checks = v_checks,
      status = case when jsonb_array_length(v_checks) > 0 then 'failed' else 'ready' end,
      approved_by = null, approved_at = null, updated_at = now()
     where x.id = v_id;
    perform public.write_audit(case when coalesce(p_revised, false) then 'social.draft_revised'
        else 'social.draft_edited' end, 'soc_draft:' || v_id, null,
      jsonb_build_object('was', d.status, 'voice', v_voice,
        'failed', jsonb_array_length(v_checks)), null);
  end if;
  return jsonb_build_object('id', v_id, 'checks', v_checks,
    'status', case when jsonb_array_length(v_checks) > 0 then 'failed' else 'ready' end);
end
$$;
revoke all on function public.soc_draft_save(uuid, uuid, text, text, text, text[], boolean,
  boolean, text) from public, anon;
grant execute on function public.soc_draft_save(uuid, uuid, text, text, text, text[], boolean,
  boolean, text) to authenticated;

/**
 * The owner approves a post (SOC-20 v0.1). Checked again now; refused while any check fails
 * (acceptance 3). Approval posts nothing: the queue and posting come with SOC-b and SOC-e.
 */
create function public.soc_draft_approve(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.soc_drafts;
  i public.soc_ideas;
  v_checks jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner approves social posts' using errcode = '42501';
  end if;
  select * into d from public.soc_drafts x where x.id = p_id for update;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  select * into i from public.soc_ideas x where x.id = d.idea_id;
  v_checks := public.soc_check(d.platform, d.media, i.account, d.body, d.hashtags,
    i.source_text, d.voice_version);
  if jsonb_array_length(v_checks) > 0 then
    update public.soc_drafts x set checks = v_checks, status = 'failed', approved_by = null,
      approved_at = null, updated_at = now() where x.id = p_id;
    perform public.write_audit('social.approve_refused', 'soc_draft:' || p_id, null,
      jsonb_build_object('failed', jsonb_array_length(v_checks)), null);
    return;
  end if;
  update public.soc_drafts x set checks = '[]'::jsonb, status = 'approved',
    approved_by = auth.uid(), approved_at = now() where x.id = p_id;
  perform public.write_audit('social.draft_approved', 'soc_draft:' || p_id, null,
    jsonb_build_object('platform', d.platform, 'ai', d.ai), null);
end
$$;
revoke all on function public.soc_draft_approve(uuid) from public, anon;
grant execute on function public.soc_draft_approve(uuid) to authenticated;

create function public.soc_draft_remove(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.soc_ideas;
begin
  select x.* into i from public.soc_ideas x join public.soc_drafts d on d.idea_id = x.id
   where d.id = p_id;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.soc_require(i.account);
  delete from public.soc_drafts d where d.id = p_id;
  perform public.write_audit('social.draft_removed', 'soc_draft:' || p_id, null, null, null);
end
$$;
revoke all on function public.soc_draft_remove(uuid) from public, anon;
grant execute on function public.soc_draft_remove(uuid) to authenticated;

/**
 * A week's batch (SOC-16): its ideas, each with its source and its drafts per platform (as they
 * will look, their checks and "post at" time). Founder ideas only for the owner.
 */
create function public.soc_batch(p_week date) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_week date := coalesce(p_week, public.soc_batch_week());
  v_owner boolean := public.has_role('owner');
begin
  perform public.ge_require('social');
  return jsonb_build_object('week', v_week, 'ideas', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'account', i.account, 'source_kind', i.source_kind, 'source_ref', i.source_ref,
      'source_title', i.source_title, 'source_text', i.source_text, 'created_at', i.created_at,
      'drafts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id,
          'platform', d.platform, 'label', p.label, 'media', d.media, 'body', d.body,
          'hashtags', d.hashtags, 'post_at', d.post_at, 'voice_version', d.voice_version,
          'ai', d.ai, 'revised', d.revised, 'checks', d.checks, 'status', d.status,
          'by_hand', p.by_hand) order by p.sort)
        from public.soc_drafts d join public.soc_platforms p on p.key = d.platform
       where d.idea_id = i.id), '[]'::jsonb),
      'missing', coalesce((select jsonb_agg(p.key order by p.sort)
        from public.soc_platforms_for(i.account) p
       where not exists (select 1 from public.soc_drafts d where d.idea_id = i.id
                          and d.platform = p.key)), '[]'::jsonb))
      order by i.created_at)
    from public.soc_ideas i
   where i.week = v_week and (i.account = 'company' or v_owner)), '[]'::jsonb));
end
$$;
revoke all on function public.soc_batch(date) from public, anon;
grant execute on function public.soc_batch(date) to authenticated;

-- --- Settings: read and change (owner only) -----------------------------------------------------

/** The social settings for the page; the founder's block list only for the owner. */
create function public.soc_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.soc_settings;
  v public.soc_voice;
  v_owner boolean := public.has_role('owner');
begin
  perform public.ge_require('social');
  select * into s from public.soc_settings where id = 1;
  select * into v from public.soc_voice x where x.version = public.soc_voice_now();
  return jsonb_build_object(
    'switch_on', public.ge_switch_on('social'),
    'batch_dow', s.batch_dow, 'batch_time', to_char(s.batch_time, 'HH24:MI'),
    'week', public.soc_batch_week(),
    'founder_block_names', case when v_owner then to_jsonb(s.founder_block_names) end,
    'founder_block_topics', case when v_owner then to_jsonb(s.founder_block_topics) end,
    'platforms', (select jsonb_agg(jsonb_build_object('key', p.key, 'label', p.label,
        'account', p.account, 'on', p.on_now, 'media', p.media, 'per_week_min', p.per_week_min,
        'per_week_max', p.per_week_max, 'days', p.days, 'times', p.times,
        'max_chars', p.max_chars, 'max_hashtags', p.max_hashtags, 'needs_link', p.needs_link,
        'by_hand', p.by_hand) order by p.sort) from public.soc_platforms p),
    'quiet_days', coalesce((select jsonb_agg(jsonb_build_object('day', q.day,
        'reason', q.reason) order by q.day) from public.soc_quiet_days q
       where q.day >= current_date - 7), '[]'::jsonb),
    'voice', jsonb_build_object('version', v.version, 'tone', v.tone, 'examples', v.examples,
      'ban', v.ban, 'rules', v.rules, 'created_at', v.created_at),
    'voice_versions', (select count(*) from public.soc_voice));
end
$$;
revoke all on function public.soc_settings_read() from public, anon;
grant execute on function public.soc_settings_read() to authenticated;

create function public.soc_settings_save(p_dow int, p_time text, p_names text[],
  p_topics text[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.soc_require_owner();
  update public.soc_settings set batch_dow = p_dow, batch_time = p_time::time,
    founder_block_names = coalesce((select array_agg(distinct btrim(x)) from unnest(p_names) x
      where btrim(x) <> ''), '{}'),
    founder_block_topics = coalesce((select array_agg(distinct btrim(x)) from unnest(p_topics) x
      where btrim(x) <> ''), '{}'),
    updated_at = now(), updated_by = auth.uid() where id = 1;
  -- The audit records that the list changed, never its words.
  perform public.write_audit('social.settings', 'soc_settings', null, jsonb_build_object(
    'batch_dow', p_dow, 'batch_time', p_time, 'names', cardinality(p_names),
    'topics', cardinality(p_topics)), null);
end
$$;
revoke all on function public.soc_settings_save(int, text, text[], text[]) from public, anon;
grant execute on function public.soc_settings_save(int, text, text[], text[]) to authenticated;

/** A platform's settings (SOC-5 to SOC-7). */
create function public.soc_platform_save(p_key text, p jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.soc_require_owner();
  update public.soc_platforms x set
    on_now = coalesce((p ->> 'on')::boolean, x.on_now),
    media = coalesce((select array_agg(m) from jsonb_array_elements_text(p -> 'media') m),
      x.media),
    per_week_min = coalesce((p ->> 'per_week_min')::int, x.per_week_min),
    per_week_max = coalesce((p ->> 'per_week_max')::int, x.per_week_max),
    days = coalesce((select array_agg(distinct d::int) from jsonb_array_elements_text(p -> 'days') d),
      case when p ? 'days' then '{}'::int[] end, x.days),
    times = coalesce((select array_agg(t order by t) from jsonb_array_elements_text(p -> 'times') t
      where t ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), x.times),
    max_chars = coalesce((p ->> 'max_chars')::int, x.max_chars),
    max_hashtags = coalesce((p ->> 'max_hashtags')::int, x.max_hashtags),
    needs_link = coalesce((p ->> 'needs_link')::boolean, x.needs_link),
    updated_at = now(), updated_by = auth.uid()
   where x.key = p_key;
  if not found then
    raise exception 'no such platform' using errcode = 'P0002';
  end if;
  perform public.write_audit('social.platform', 'soc_platform:' || p_key, null, p, null);
end
$$;
revoke all on function public.soc_platform_save(text, jsonb) from public, anon;
grant execute on function public.soc_platform_save(text, jsonb) to authenticated;

create function public.soc_quiet_set(p_day date, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.soc_require_owner();
  if p_reason is null then
    delete from public.soc_quiet_days q where q.day = p_day;
  else
    insert into public.soc_quiet_days (day, reason) values (p_day, btrim(p_reason))
      on conflict (day) do update set reason = excluded.reason;
  end if;
  perform public.write_audit('social.quiet_day', 'soc_quiet:' || p_day, null,
    jsonb_build_object('quiet', p_reason is not null), null);
end
$$;
revoke all on function public.soc_quiet_set(date, text) from public, anon;
grant execute on function public.soc_quiet_set(date, text) to authenticated;

/** A new version of the voice profile (SOC-15); drafts made from now use it. */
create function public.soc_voice_save(p_tone text, p_examples text[], p_ban text[],
  p_rules text[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v int := coalesce(public.soc_voice_now(), 0) + 1;
begin
  perform public.soc_require_owner();
  insert into public.soc_voice (version, tone, examples, ban, rules, created_by)
  values (v, btrim(p_tone),
    coalesce((select array_agg(btrim(x)) from unnest(p_examples) x where btrim(x) <> ''), '{}'),
    coalesce((select array_agg(distinct lower(btrim(x))) from unnest(p_ban) x
      where btrim(x) <> ''), '{}'),
    coalesce((select array_agg(btrim(x)) from unnest(p_rules) x where btrim(x) <> ''), '{}'),
    auth.uid());
  perform public.write_audit('social.voice', 'soc_voice:' || v, null, null, null);
  return v;
end
$$;
revoke all on function public.soc_voice_save(text, text[], text[], text[]) from public, anon;
grant execute on function public.soc_voice_save(text, text[], text[], text[]) to authenticated;

/** A partner's permission to be named on social media (SOC-2), kept in the register. */
create function public.fr_set_may_post(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_organisations o set may_post = coalesce(p_on, false), updated_at = now(),
    updated_by = auth.uid() where o.id = p_org;
  if not found then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.may_post', 'fr_organisation:' || p_org, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;
revoke all on function public.fr_set_may_post(uuid, boolean) from public, anon;
grant execute on function public.fr_set_may_post(uuid, boolean) to authenticated;

create function public.fr_may_post(p_org uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return coalesce((select o.may_post from public.fr_organisations o where o.id = p_org), false);
end
$$;
revoke all on function public.fr_may_post(uuid) from public, anon;
grant execute on function public.fr_may_post(uuid) to authenticated;

-- --- The drafting path (through the helper service) ----------------------------------------------

/**
 * Before the helper service asks the AI to cut an idea for its platforms (called as the writer):
 * the role, the social_ai switch (off: { reason: 'off' } and no AI call, acceptance 2), GE-3's
 * monthly cap and the helper budget. The idea's source is read again (gone: 'no_source'). With
 * p_revise, the platforms of its failed drafts not yet revised; else those without a draft
 * ('done' when none). Returns the only inputs the prompt may use: the source, the platforms'
 * formats, the voice profile, the story and the facts library. Never the block list, a contact
 * or a learner.
 */
create function public.soc_take(p_idea uuid, p_revise boolean) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  i public.soc_ideas;
  s public.ge_settings;
  v public.soc_voice;
  v_month date := date_trunc('month', now())::date;
  v_spent int;
  v_platforms jsonb;
  v_src jsonb;
begin
  select * into i from public.soc_ideas x where x.id = p_idea;
  if not found then
    raise exception 'no source, no draft: a post is cut from an idea' using errcode = '22023';
  end if;
  perform public.soc_require(i.account);
  if not public.ge_switch_on('social') then
    return jsonb_build_object('reason', 'off');
  end if;
  if i.source_kind not in ('lesson', 'nugget') then
    v_src := public.soc_source(i.source_kind, i.source_ref, null);
    if v_src is null then
      return jsonb_build_object('reason', 'no_source');
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('platform', p.key, 'label', p.label,
      'media', p.media, 'max_chars', p.max_chars, 'max_hashtags', least(p.max_hashtags, 3),
      'needs_link', p.needs_link, 'by_hand', p.by_hand,
      'draft', d.id, 'failed', d.checks) order by p.sort), '[]'::jsonb)
    into v_platforms
    from public.soc_platforms_for(i.account) p
    left join public.soc_drafts d on d.idea_id = i.id and d.platform = p.key
   where case when coalesce(p_revise, false) then d.status = 'failed' and not d.revised
              else d.id is null end;
  if jsonb_array_length(v_platforms) = 0 then
    return jsonb_build_object('reason', 'done');
  end if;
  select * into s from public.ge_settings where id = 1;
  v_spent := coalesce((select g.spend_cents from public.ge_month g where g.month = v_month), 0);
  if v_spent + s.draft_cap_cents > s.month_cap_cents then
    return jsonb_build_object('reason', 'month_cap');
  end if;
  if coalesce((select m.spend_cents from public.helper_month m where m.month = v_month), 0)
     >= coalesce((select h.month_budget_cents from public.helper_settings h where h.id = 1), 0) then
    return jsonb_build_object('reason', 'budget');
  end if;
  insert into public.ge_month as g (month, drafts) values (v_month, 1)
  on conflict (month) do update set drafts = g.drafts + 1;
  select * into v from public.soc_voice x where x.version = public.soc_voice_now();
  return jsonb_build_object('reason', null, 'idea', i.id, 'max_tokens', s.max_tokens,
    'inputs', jsonb_build_object(
      'account', i.account,
      'source', jsonb_build_object('kind', i.source_kind, 'title', i.source_title,
        'text', i.source_text),
      'platforms', v_platforms,
      'voice', jsonb_build_object('version', v.version, 'tone', v.tone, 'examples', v.examples,
        'ban', v.ban, 'rules', v.rules),
      'story', coalesce((select jsonb_object_agg(a.field, a.value)
        from public.ge_story_approved() a), '{}'::jsonb),
      'facts', coalesce((select jsonb_object_agg(f.label, f.value) from public.fr_facts f),
        '{}'::jsonb)));
end
$$;
revoke all on function public.soc_take(uuid, boolean) from public, anon;
grant execute on function public.soc_take(uuid, boolean) to authenticated;
