-- Growth engine GE-a1 (docs/specs/growth-engine.md GE-1, GE-2, GE-4, GE-5; private): the story in
-- the facts library, the drafting switches, drafts labelled "AI draft" until a person approves
-- them, and the claims check that blocks approval.
--   * The story (GE-1): five fields (the problem, who we serve, how we do it, proof, the ask), each
--     versioned. Anyone who writes for the register or the newsletter proposes a version; only the
--     owner approves one. Drafts and templates take the latest approved version only.
--   * Drafting switches (GE-2): funders_ai, newsletter_ai and social_ai, off until the owner turns
--     one on (audited). ge_switch_on is what the server checks before any AI call (GE-a2).
--   * Drafts (GE-4): a proposal, letter, newsletter issue, social post or event follow-up. An AI
--     draft keeps its label until a person approves it; approving records who and when (audit
--     log); editing an approved draft takes it back to a draft. The final text comes only from an
--     approved draft (ge_draft_final). Nothing is sent from here: a person copies and sends it.
--   * Claims check (GE-5): every save checks the text against the approved claims list (each claim
--     built, in development or planned), the numbers we may use (the story, the facts library, the
--     live impact counts, the draft's own sources) and the partners and funders we may name. A
--     flag blocks approval until the text is edited.
-- No AI call is made here; the drafting path through the helper service is GE-a2.

/** Who writes drafts: the owner, fundraising (proposals and letters) or communications. */
create function public.ge_can(p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('owner')
    or (p_kind in ('proposal', 'letter') and public.has_role('fundraising'))
    or (p_kind in ('newsletter', 'social', 'event_followup') and public.has_role('communications'))
    or (p_kind = 'any' and (public.has_role('fundraising') or public.has_role('communications')))
$$;
revoke all on function public.ge_can(text) from public, anon;

create function public.ge_require(p_kind text) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.ge_can(p_kind) then
    raise exception 'drafts need the owner, fundraising or communications role'
      using errcode = '42501';
  end if;
  return auth.uid();
end
$$;
revoke all on function public.ge_require(text) from public, anon;

-- --- The story (GE-1) --------------------------------------------------------------------------

create table public.ge_story (
  field text not null check (field in ('problem', 'who_we_serve', 'how_we_do_it', 'proof',
    'the_ask')),
  version int not null check (version > 0),
  value text not null check (char_length(value) between 2 and 2000),
  proposed_by uuid references auth.users (id) on delete set null,
  proposed_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  primary key (field, version),
  check ((approved_by is null) = (approved_at is null))
);
alter table public.ge_story enable row level security;
revoke all on public.ge_story from public, anon, authenticated;

/** The latest approved value of each field (internal: drafts and checks read it). */
create function public.ge_story_approved() returns table (field text, value text, version int)
language sql stable security definer
set search_path = ''
as $$
  select distinct on (s.field) s.field, s.value, s.version
    from public.ge_story s where s.approved_at is not null
   order by s.field, s.version desc
$$;
revoke all on function public.ge_story_approved() from public, anon, authenticated;

/** Every version of every field, newest first, for the back office. */
create function public.ge_story_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return coalesce((select jsonb_agg(jsonb_build_object('field', s.field, 'version', s.version,
      'value', s.value, 'proposed_at', s.proposed_at, 'approved_at', s.approved_at,
      'approved', s.approved_at is not null) order by s.field, s.version desc)
    from public.ge_story s), '[]'::jsonb);
end
$$;
revoke all on function public.ge_story_read() from public, anon;
grant execute on function public.ge_story_read() to authenticated;

/** Proposes a new version of one field; it waits for the owner. */
create function public.ge_story_propose(p_field text, p_value text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v int;
begin
  perform public.ge_require('any');
  v := coalesce((select max(s.version) from public.ge_story s where s.field = p_field), 0) + 1;
  insert into public.ge_story (field, version, value, proposed_by)
    values (p_field, v, btrim(p_value), auth.uid());
  perform public.write_audit('growth.story_proposed', 'ge_story:' || p_field, null,
    jsonb_build_object('version', v), null);
  return v;
end
$$;
revoke all on function public.ge_story_propose(text, text) from public, anon;
grant execute on function public.ge_story_propose(text, text) to authenticated;

/** The owner approves one version (GE-1: the owner approves every version). */
create function public.ge_story_approve(p_field text, p_version int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner approves the story' using errcode = '42501';
  end if;
  update public.ge_story s set approved_by = auth.uid(), approved_at = now()
   where s.field = p_field and s.version = p_version and s.approved_at is null;
  if not found then
    raise exception 'no such version waiting' using errcode = 'P0002';
  end if;
  perform public.write_audit('growth.story_approved', 'ge_story:' || p_field, null,
    jsonb_build_object('version', p_version), null);
end
$$;
revoke all on function public.ge_story_approve(text, int) from public, anon;
grant execute on function public.ge_story_approve(text, int) to authenticated;

-- --- Drafting switches (GE-2) ------------------------------------------------------------------

create table public.ge_switches (
  key text primary key check (key in ('funders_ai', 'newsletter_ai', 'social_ai')),
  on_now boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.ge_switches (key) values ('funders_ai'), ('newsletter_ai'), ('social_ai');
alter table public.ge_switches enable row level security;
revoke all on public.ge_switches from public, anon, authenticated;

/** The switch for a kind of draft: proposals and letters funders_ai, issues newsletter_ai... */
create function public.ge_switch_for(p_kind text) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_kind in ('proposal', 'letter') then 'funders_ai'
              when p_kind in ('newsletter', 'event_followup') then 'newsletter_ai'
              when p_kind = 'social' then 'social_ai' end
$$;

/** Whether AI may draft this kind now (the server checks this before any AI call). */
create function public.ge_switch_on(p_kind text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select w.on_now from public.ge_switches w
                    where w.key = public.ge_switch_for(p_kind)), false)
$$;
revoke all on function public.ge_switch_on(text) from public, anon;
grant execute on function public.ge_switch_on(text) to authenticated;

create function public.ge_switches_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return (select jsonb_object_agg(w.key, w.on_now) from public.ge_switches w);
end
$$;
revoke all on function public.ge_switches_read() from public, anon;
grant execute on function public.ge_switches_read() to authenticated;

/** Only the owner turns a drafting switch on or off (audited). */
create function public.ge_switch_set(p_key text, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner turns AI drafting on or off' using errcode = '42501';
  end if;
  update public.ge_switches w set on_now = coalesce(p_on, false), updated_at = now(),
    updated_by = auth.uid() where w.key = p_key;
  if not found then
    raise exception 'no such switch' using errcode = 'P0002';
  end if;
  perform public.write_audit('growth.switch', 'ge_switch:' || p_key, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;
revoke all on function public.ge_switch_set(text, boolean) from public, anon;
grant execute on function public.ge_switch_set(text, boolean) to authenticated;

-- --- The approved claims list and who we may name (GE-5) ---------------------------------------

/** Things we talk about, with their status as in the marketing brief. */
create table public.ge_claims (
  name text primary key check (char_length(name) between 3 and 80),
  status text not null check (status in ('built', 'in_development', 'planned')),
  note text not null default '' check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.ge_claims (name, status, note) values
  ('A cyber-safe school in one term', 'planned', 'Outcome package OP-5, once the Cyber books are final'),
  ('live session recording', 'planned', 'Waits for the lawyer; only the coach is recorded'),
  ('live help sessions', 'in_development', 'Live sessions spec'),
  ('testimonials', 'planned', 'Behind the testimonials legal switch (GE-13)');
alter table public.ge_claims enable row level security;
revoke all on public.ge_claims from public, anon, authenticated;

create function public.ge_claims_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'status', c.status,
    'note', c.note) order by c.status, c.name) from public.ge_claims c), '[]'::jsonb);
end
$$;
revoke all on function public.ge_claims_read() from public, anon;
grant execute on function public.ge_claims_read() to authenticated;

/** The owner or communications add or change a claim (audited). */
create function public.ge_claim_save(p_name text, p_status text, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('communications')) then
    raise exception 'only the owner or communications keep the claims list' using errcode = '42501';
  end if;
  insert into public.ge_claims (name, status, note, updated_by)
    values (btrim(p_name), p_status, btrim(coalesce(p_note, '')), auth.uid())
    on conflict (name) do update set status = excluded.status, note = excluded.note,
      updated_at = now(), updated_by = auth.uid();
  perform public.write_audit('growth.claim', 'ge_claim:' || btrim(p_name), null,
    jsonb_build_object('status', p_status), null);
end
$$;
revoke all on function public.ge_claim_save(text, text, text) from public, anon;
grant execute on function public.ge_claim_save(text, text, text) to authenticated;

create function public.ge_claim_remove(p_name text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('communications')) then
    raise exception 'only the owner or communications keep the claims list' using errcode = '42501';
  end if;
  delete from public.ge_claims c where c.name = p_name;
  if not found then
    raise exception 'no such claim' using errcode = 'P0002';
  end if;
  perform public.write_audit('growth.claim_removed', 'ge_claim:' || p_name, null, null, null);
end
$$;
revoke all on function public.ge_claim_remove(text) from public, anon;
grant execute on function public.ge_claim_remove(text) to authenticated;

/** A partner or funder in the register may be named in what we write only with permission. */
alter table public.fr_organisations add column may_name boolean not null default false;

create function public.fr_set_may_name(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_organisations o set may_name = coalesce(p_on, false), updated_at = now(),
    updated_by = auth.uid() where o.id = p_org;
  if not found then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.may_name', 'fr_organisation:' || p_org, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;
revoke all on function public.fr_set_may_name(uuid, boolean) from public, anon;
grant execute on function public.fr_set_may_name(uuid, boolean) to authenticated;

create function public.fr_may_name(p_org uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return coalesce((select o.may_name from public.fr_organisations o where o.id = p_org), false);
end
$$;
revoke all on function public.fr_may_name(uuid) from public, anon;
grant execute on function public.fr_may_name(uuid) to authenticated;

-- --- Live counts without the register's role check (internal) ---------------------------------

/** The live impact counts (as fr_live_facts), for the claims check and drafts. Internal. */
create function public.ge_live_counts() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int := coalesce((select r.min_group from public.report_settings r limit 1), 10);
  v_from date := current_date - 365;
  v_last date := (select max(d.day) from public.stats_daily d where d.measure = 'learners_enrolled');
  v jsonb;
begin
  select jsonb_build_object(
    'learners_enrolled', (select sum(d.value) from public.stats_daily d
      where d.measure = 'learners_enrolled' and d.day = v_last),
    'schools_and_clubs', (select sum(d.value) from public.stats_daily d
      where d.measure = 'organisations' and d.kind in ('school', 'club')
        and d.day = (select max(x.day) from public.stats_daily x where x.measure = 'organisations')),
    'lessons_taught', (select sum(d.value) from public.stats_daily d
      where d.measure = 'lessons_taught' and d.day >= v_from),
    'answer_sheets', (select sum(d.value) from public.stats_daily d
      where d.measure = 'answer_sheets_returned' and d.day >= v_from),
    'badges_awarded', (select sum(d.value) from public.stats_daily d
      where d.measure = 'badges_awarded' and d.day >= v_from))
  into v;
  return coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(v) e
    where e.value <> 'null'::jsonb and (e.value #>> '{}')::bigint >= v_min), '{}'::jsonb);
end
$$;
revoke all on function public.ge_live_counts() from public, anon, authenticated;

-- --- The claims check (GE-5) -------------------------------------------------------------------

/** The numbers in a text, separators taken out ("50 000" and "50,000" are both 50000). */
create function public.ge_numbers(p_text text) returns text[]
language sql immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct regexp_replace(m[1], '[ ,]', '', 'g')), '{}')
    from regexp_matches(coalesce(p_text, ''), '([0-9]+(?:[ ,][0-9]{3})*(?:\.[0-9]+)?)', 'g') m
$$;

/**
 * The flags for a draft's text: a claim not yet built described without saying so, a number that
 * isn't from the story, the facts library, the live impact counts or the draft's own sources, and
 * a partner or funder named without permission (the organisation the draft is for may be named).
 * Small numbers (0 to 12: grades, steps) and years (1900 to 2099) are allowed.
 */
create function public.ge_check(p_text text, p_org uuid, p_sources jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_flags jsonb := '[]'::jsonb;
  v_known text[];
  v_n text;
  c record;
  s text;
  o record;
begin
  -- Claims not yet built, in a sentence that doesn't say so.
  for c in select g.name, g.status from public.ge_claims g where g.status <> 'built' loop
    foreach s in array regexp_split_to_array(coalesce(p_text, ''), '[.!?\n]+') loop
      if position(lower(c.name) in lower(s)) > 0 and lower(s) !~
         '(planned|in development|coming|will |soon|from 20[0-9]{2}|pilot|later)' then
        v_flags := v_flags || jsonb_build_object('kind', 'claim', 'text',
          format('"%s" is %s: say so, or take it out', c.name,
            replace(c.status, '_', ' ')));
        exit;
      end if;
    end loop;
  end loop;
  -- Numbers we can't source.
  v_known := public.ge_numbers(concat_ws(' ',
    (select string_agg(a.value, ' ') from public.ge_story_approved() a),
    (select string_agg(f.value, ' ') from public.fr_facts f),
    (select string_agg(e.value #>> '{}', ' ') from jsonb_each(public.ge_live_counts()) e),
    (select string_agg(x #>> '{}', ' ') from jsonb_array_elements(
      case when jsonb_typeof(p_sources) = 'array' then p_sources else '[]'::jsonb end) x)));
  foreach v_n in array public.ge_numbers(p_text) loop
    if v_n ~ '^[0-9]+$' and (v_n::numeric <= 12 or v_n::numeric between 1900 and 2099) then
      continue;
    end if;
    if not v_n = any (v_known) then
      v_flags := v_flags || jsonb_build_object('kind', 'number', 'text',
        format('%s is not from impact reporting or a source: add its source or take it out', v_n));
    end if;
  end loop;
  -- Partners and funders named without permission.
  for o in select r.name from public.fr_organisations r
            where r.card = 'kept' and not r.may_name and r.id is distinct from p_org
              and char_length(r.name) >= 4 loop
    if coalesce(p_text, '') ~* ('\m' || regexp_replace(o.name, '([.^$*+?()\[\]{}|\\])', '\\\1',
        'g') || '\M') then
      v_flags := v_flags || jsonb_build_object('kind', 'name', 'text',
        format('%s is named without their permission', o.name));
    end if;
  end loop;
  return v_flags;
end
$$;
revoke all on function public.ge_check(text, uuid, jsonb) from public, anon, authenticated;

-- --- Drafts (GE-4) -----------------------------------------------------------------------------

create table public.ge_drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('proposal', 'letter', 'newsletter', 'social',
    'event_followup')),
  title text not null check (char_length(title) between 2 and 160),
  body text not null check (char_length(body) between 1 and 30000),
  -- The organisation it is written to (proposals and letters); it may be named.
  organisation_id uuid references public.fr_organisations (id) on delete set null,
  -- Every fact's source: [{ "fact": "...", "source": "..." }] (GE-5).
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  ai boolean not null default false,
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  check ((status = 'approved') = (approved_at is not null))
);
create index ge_drafts_status on public.ge_drafts (status, updated_at desc);
alter table public.ge_drafts enable row level security;
revoke all on public.ge_drafts from public, anon, authenticated;

/** The sources as plain text, each "fact: source". */
create function public.ge_source_texts(p_sources jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(concat_ws(' ', x ->> 'fact', x ->> 'source')), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_sources) = 'array' then p_sources
                                   else '[]'::jsonb end) x
$$;

/**
 * Saves a draft (a new one when p_id is null) and checks it. p_ai marks a new draft as written by
 * AI; the label stays until a person approves it. Saving an approved draft takes it back to draft.
 */
create function public.ge_draft_save(
  p_id uuid, p_kind text, p_title text, p_body text, p_org uuid, p_sources jsonb, p_ai boolean
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
  v_id uuid := p_id;
  v_sources jsonb := coalesce(p_sources, '[]'::jsonb);
  v_flags jsonb;
begin
  if v_id is not null then
    select * into v from public.ge_drafts d where d.id = v_id;
    if not found then
      raise exception 'no such draft' using errcode = 'P0002';
    end if;
    perform public.ge_require(v.kind);
  else
    perform public.ge_require(p_kind);
  end if;
  if jsonb_typeof(v_sources) <> 'array' or exists (
       select 1 from jsonb_array_elements(v_sources) x
        where jsonb_typeof(x) <> 'object' or coalesce(btrim(x ->> 'fact'), '') = ''
           or coalesce(btrim(x ->> 'source'), '') = '') then
    raise exception 'each source needs a fact and where it comes from' using errcode = '22023';
  end if;
  v_flags := public.ge_check(p_body, p_org, public.ge_source_texts(v_sources));
  if v_id is null then
    insert into public.ge_drafts (kind, title, body, organisation_id, sources, ai, flags,
      created_by)
    values (p_kind, btrim(p_title), p_body, p_org, v_sources, coalesce(p_ai, false), v_flags,
      auth.uid()) returning id into v_id;
    perform public.write_audit('growth.draft', 'ge_draft:' || v_id, null,
      jsonb_build_object('kind', p_kind, 'ai', coalesce(p_ai, false)), null);
  else
    update public.ge_drafts d set title = btrim(p_title), body = p_body, organisation_id = p_org,
      sources = v_sources, flags = v_flags, status = 'draft', approved_by = null,
      approved_at = null, updated_at = now()
     where d.id = v_id;
    perform public.write_audit('growth.draft_edited', 'ge_draft:' || v_id, null,
      jsonb_build_object('was', v.status), null);
  end if;
  return v_id;
end
$$;
revoke all on function public.ge_draft_save(uuid, text, text, text, uuid, jsonb, boolean)
  from public, anon;
grant execute on function public.ge_draft_save(uuid, text, text, text, uuid, jsonb, boolean)
  to authenticated;

/** A person approves a draft: refused while the claims check has flags (GE-4, GE-5). */
create function public.ge_draft_approve(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
  v_flags jsonb;
begin
  select * into v from public.ge_drafts d where d.id = p_id for update;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(v.kind);
  -- Checked again now: the claims list, facts or permissions may have changed since the save.
  v_flags := public.ge_check(v.body, v.organisation_id, public.ge_source_texts(v.sources));
  update public.ge_drafts d set flags = v_flags where d.id = p_id;
  if jsonb_array_length(v_flags) > 0 then
    raise exception 'the claims check flagged this draft: edit it first' using errcode = '22023';
  end if;
  update public.ge_drafts d set status = 'approved', approved_by = auth.uid(),
    approved_at = now() where d.id = p_id;
  perform public.write_audit('growth.draft_approved', 'ge_draft:' || p_id, null,
    jsonb_build_object('kind', v.kind, 'ai', v.ai), null);
end
$$;
revoke all on function public.ge_draft_approve(uuid) from public, anon;
grant execute on function public.ge_draft_approve(uuid) to authenticated;

create function public.ge_draft_json(d public.ge_drafts) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'title', d.title, 'body', d.body,
    'organisation_id', d.organisation_id,
    'organisation', (select o.name from public.fr_organisations o where o.id = d.organisation_id),
    'sources', d.sources, 'ai', d.ai, 'label', case when d.ai and d.status <> 'approved'
      then 'AI draft' end, 'flags', d.flags, 'status', d.status, 'created_at', d.created_at,
    'updated_at', d.updated_at, 'approved_at', d.approved_at)
$$;
revoke all on function public.ge_draft_json(public.ge_drafts) from public, anon, authenticated;

/** The drafts the caller may write, newest first (drafts waiting first). */
create function public.ge_drafts_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return coalesce((select jsonb_agg(public.ge_draft_json(d) - 'body' - 'sources'
      order by d.status, d.updated_at desc)
    from public.ge_drafts d where public.ge_can(d.kind)), '[]'::jsonb);
end
$$;
revoke all on function public.ge_drafts_list() from public, anon;
grant execute on function public.ge_drafts_list() to authenticated;

create function public.ge_draft(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
begin
  select * into v from public.ge_drafts d where d.id = p_id;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(v.kind);
  return public.ge_draft_json(v);
end
$$;
revoke all on function public.ge_draft(uuid) from public, anon;
grant execute on function public.ge_draft(uuid) to authenticated;

/** The final text, to copy and send: only from an approved draft (acceptance 2). Audited. */
create function public.ge_draft_final(p_id uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
begin
  select * into v from public.ge_drafts d where d.id = p_id;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(v.kind);
  if v.status <> 'approved' then
    raise exception 'a person approves a draft before it is used' using errcode = '22023';
  end if;
  perform public.write_audit('growth.draft_taken', 'ge_draft:' || p_id, null, null, null);
  return v.body;
end
$$;
revoke all on function public.ge_draft_final(uuid) from public, anon;
grant execute on function public.ge_draft_final(uuid) to authenticated;

create function public.ge_draft_remove(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
begin
  select * into v from public.ge_drafts d where d.id = p_id;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(v.kind);
  delete from public.ge_drafts d where d.id = p_id;
  perform public.write_audit('growth.draft_removed', 'ge_draft:' || p_id, null, null, null);
end
$$;
revoke all on function public.ge_draft_remove(uuid) from public, anon;
grant execute on function public.ge_draft_remove(uuid) to authenticated;
