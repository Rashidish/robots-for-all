-- Partners and funders register FR-b1 (docs/specs/funders-register.md v0.2, private; FR-11,
-- FR-12, FR-14): the feeds and watched pages the collectors read, the kind keywords, the items
-- already seen, the weekly "low match" list, and the one call that turns a matched item into a
-- "to check" card. The back office fetches and matches (apps/admin/src/lib/funder-collect.ts);
-- the database only stores and enforces. New funding calls found for an organisation already kept
-- wait as "new calls" in the approval queue until a person keeps them (FR-18). No AI calls (FR-27);
-- nothing is sent. The funding inbox (FR-13), links and uploads (FR-15), the weekly run on its own
-- and platform sign-ups (FR-16) come with FR-b2 and FR-b3.

-- --- Kind keywords (FR-14), edited in the back office ---------------------------------------

create table public.fr_kind_keywords (
  kind text primary key check (kind in ('corporate_csi', 'foundation_trust', 'government',
    'international', 'university', 'nonprofit', 'in_kind')),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 40)
);
insert into public.fr_kind_keywords (kind, keywords) values
  ('corporate_csi', array['csi', 'corporate social investment', 'social investment', 'b-bbee']),
  ('foundation_trust', array['foundation', 'trust', 'endowment']),
  ('government', array['department of', 'lottery', 'nlc', 'seta', 'national treasury',
    'municipality', 'provincial government']),
  ('international', array['usaid', 'unesco', 'unicef', 'european union', 'british council',
    'giz', 'embassy']),
  ('university', array['university', 'research chair', 'faculty of']),
  ('nonprofit', array['npc', 'non-profit', 'nonprofit', 'ngo']),
  ('in_kind', array['donated devices', 'in-kind', 'cloud credits', 'free data', 'printing']);
alter table public.fr_kind_keywords enable row level security;
revoke all on public.fr_kind_keywords from public, anon, authenticated;

-- --- Sources the collectors read (FR-11, FR-12) ----------------------------------------------

/**
 * A feed (RSS or Atom) or a watched page. A page always names the organisation it belongs to, so
 * a change becomes a card for it; a feed may name one (a funder's own feed) or not (an aggregator
 * or news feed, where the organisation is found in each item). Public pages only: https, no
 * login, no paid or members-only directories (FR-12; the back office checks robots rules).
 */
create table public.fr_collectors (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('feed', 'page')),
  url text not null unique check (char_length(url) <= 500 and url ~ '^https://[^/@\s]+(/|$)'),
  label text not null check (char_length(label) between 2 and 120),
  funder_name text check (char_length(funder_name) between 2 and 160),
  active boolean not null default true,
  last_checked_at timestamptz,
  last_status text check (char_length(last_status) <= 200),
  -- A watched page's text when last read (FR-12), to show what changed.
  last_text text check (char_length(last_text) <= 200000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  check (kind <> 'page' or funder_name is not null)
);
alter table public.fr_collectors enable row level security;
revoke all on public.fr_collectors from public, anon, authenticated;

/** Items a feed has already given (a hash of the item's id or link), so each counts once. */
create table public.fr_seen (
  collector_id uuid not null references public.fr_collectors (id) on delete cascade,
  item_key text not null check (item_key ~ '^[0-9a-f]{64}$'),
  seen_on date not null default current_date,
  primary key (collector_id, item_key)
);
alter table public.fr_seen enable row level security;
revoke all on public.fr_seen from public, anon, authenticated;

/** FR-14: items no keyword matched, kept for a weekly look rather than the queue (60 days). */
create table public.fr_low_match (
  id uuid primary key default gen_random_uuid(),
  collector_id uuid references public.fr_collectors (id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  url text not null check (char_length(url) <= 500 and url ~ '^https?://'),
  excerpt text not null default '' check (char_length(excerpt) <= 2000),
  found_on date not null default current_date
);
create index fr_low_match_found on public.fr_low_match (found_on);
alter table public.fr_low_match enable row level security;
revoke all on public.fr_low_match from public, anon, authenticated;

-- What was found with a source (an item's summary or a page's changed text), shown on the card.
alter table public.fr_sources add column excerpt text not null default ''
  check (char_length(excerpt) <= 2000);
-- A funding call a collector found waits for a person before it counts (FR-18).
alter table public.fr_opportunities add column pending boolean not null default false;

-- --- The register's rows and queue, now with new calls -------------------------------------

/** As in 0355, with pending calls left out of the next deadline, and the latest finding. */
create or replace function public.fr_row(o public.fr_organisations)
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
      where p.organisation_id = o.id and p.status in ('open', 'applied') and not p.pending
        and p.deadline >= current_date),
    'report_due', (select min(a.happened_on) from public.fr_activities a
      where a.organisation_id = o.id and a.kind = 'report_due'
        and a.happened_on >= current_date - 30),
    'sources', (select count(*) from public.fr_sources x where x.organisation_id = o.id),
    'found', (select x.url from public.fr_sources x where x.organisation_id = o.id
      order by x.found_on desc, x.id limit 1),
    'found_excerpt', (select x.excerpt from public.fr_sources x
      where x.organisation_id = o.id and x.excerpt <> ''
      order by x.found_on desc, x.id limit 1),
    'pending_calls', (select count(*) from public.fr_opportunities p
      where p.organisation_id = o.id and p.pending))
  from public.fr_score(o.id) s
$$;
revoke all on function public.fr_row(public.fr_organisations) from public, anon, authenticated;

/** FR-18: cards to check, snoozed ones that are due, and kept ones with new calls found. */
create or replace function public.fr_queue()
returns setof jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select r from (
    select public.fr_row(o) r from public.fr_organisations o
    where o.card = 'to_check' or (o.card = 'snoozed' and o.snoozed_until <= current_date)
      or (o.card = 'kept' and exists (select 1 from public.fr_opportunities p
        where p.organisation_id = o.id and p.pending))) x
    order by (r ->> 'score')::int desc, r ->> 'name';
end
$$;

/**
 * FR-18, as in 0355: keep, reject (with a reason) or snooze. Keeping also accepts the calls the
 * collectors found. For an organisation already kept that has new calls, reject removes only those
 * calls (the organisation stays kept), and snooze is refused.
 */
create or replace function public.fr_decide(p_id uuid, p_decision text, p_reason text, p_until date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_kind text;
  v_card text;
  v_pending int;
begin
  perform public.fr_require();
  select o.kind, o.card into v_kind, v_card from public.fr_organisations o where o.id = p_id;
  if not found then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  select count(*) into v_pending from public.fr_opportunities p
    where p.organisation_id = p_id and p.pending;
  if v_card = 'kept' and v_pending > 0 then
    if p_decision = 'keep' then
      update public.fr_opportunities set pending = false
        where organisation_id = p_id and pending;
    elsif p_decision = 'reject' then
      if v_reason is null then
        raise exception 'give a reason, so the rules can be tuned' using errcode = '22023';
      end if;
      delete from public.fr_opportunities where organisation_id = p_id and pending;
    else
      raise exception 'keep or reject the new funding calls' using errcode = '22023';
    end if;
    perform public.write_audit('funders.calls_' || p_decision, 'fr_organisation:' || p_id, null,
      jsonb_build_object('calls', v_pending, 'reason', v_reason), null);
    return;
  end if;
  if p_decision = 'keep' then
    if v_kind is null then
      raise exception 'choose the kind of organisation before keeping it' using errcode = '22023';
    end if;
    update public.fr_organisations o set card = 'kept', card_reason = null, snoozed_until = null,
      stage = case when o.stage = 'to_check' then 'researched' else o.stage end
      where o.id = p_id;
    update public.fr_opportunities set pending = false where organisation_id = p_id and pending;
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

-- --- Reading for the collectors --------------------------------------------------------------

/** Every feed and watched page, without the stored page text. */
create function public.fr_collectors()
returns setof jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select to_jsonb(c) - 'last_text' from public.fr_collectors c
    order by c.kind, c.label;
end
$$;
revoke all on function public.fr_collectors() from public, anon;
grant execute on function public.fr_collectors() to authenticated;

/**
 * What a run needs: the active sources not read in the last six days (all active ones when
 * forced), oldest first, at most p_limit; the rules (fit tags and kind keywords); and the
 * register's names and domains, to find organisations in items (FR-15's matching).
 */
create function public.fr_collect_plan(p_force boolean, p_limit int)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'sources', coalesce((select jsonb_agg(to_jsonb(c) order by c.last_checked_at nulls first)
      from (select * from public.fr_collectors c where c.active
        and (p_force or c.last_checked_at is null or c.last_checked_at < now() - interval '6 days')
        order by c.last_checked_at nulls first
        limit least(greatest(coalesce(p_limit, 10), 1), 25)) c), '[]'),
    'fit_tags', coalesce((select jsonb_agg(jsonb_build_object('id', t.id,
      'keywords', to_jsonb(t.keywords)) order by t.sort) from public.fr_fit_tags t), '[]'),
    'kinds', coalesce((select jsonb_object_agg(k.kind, to_jsonb(k.keywords))
      from public.fr_kind_keywords k), '{}'),
    'names', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'website', o.website))
      from public.fr_organisations o where char_length(o.name_key) >= 4), '[]'));
end
$$;
revoke all on function public.fr_collect_plan(boolean, int) from public, anon;
grant execute on function public.fr_collect_plan(boolean, int) to authenticated;

/** Of a feed's item keys, the ones not seen before. */
create function public.fr_unseen(p_collector uuid, p_keys text[])
returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select distinct k from unnest(coalesce(p_keys, '{}')) k
    where not exists (select 1 from public.fr_seen s
      where s.collector_id = p_collector and s.item_key = k);
end
$$;
revoke all on function public.fr_unseen(uuid, text[]) from public, anon;
grant execute on function public.fr_unseen(uuid, text[]) to authenticated;

-- --- Writing from the collectors -------------------------------------------------------------

/** Marks feed items as seen without making cards (a new feed's older items, FR-11). */
create function public.fr_mark_seen(p_collector uuid, p_keys text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  insert into public.fr_seen (collector_id, item_key)
    select p_collector, k from unnest(coalesce(p_keys, '{}')) k
    on conflict do nothing;
end
$$;
revoke all on function public.fr_mark_seen(uuid, text[]) from public, anon;
grant execute on function public.fr_mark_seen(uuid, text[]) to authenticated;

/**
 * A matched item becomes a "to check" card (FR-11, FR-12, FR-14), or joins the organisation with
 * the same website domain or name (FR-17), keeping the source and what was found. A card still to
 * check takes the matched fit tags and, if it has none, the matched kind; a kept, snoozed or
 * rejected one keeps its labels. A deadline or rand amount found adds a funding call that waits for
 * a person (pending), except on a rejected organisation, which only gains the source. p:
 * { collector_id, item_key?, name, website?, fact, url, excerpt?, fit_tags[], kind?, title?,
 *   deadline?, amount? }. Returns the organisation's id.
 */
create function public.fr_collect_card(p jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_collector uuid := (p ->> 'collector_id')::uuid;
  v_name text := left(btrim(coalesce(p ->> 'name', '')), 160);
  v_website text := nullif(btrim(coalesce(p ->> 'website', '')), '');
  v_domain text := public.fr_domain(p ->> 'website');
  v_tags text[] := array(select t from jsonb_array_elements_text(coalesce(p -> 'fit_tags', '[]')) t
    where t in (select id from public.fr_fit_tags));
  v_kind text := nullif(p ->> 'kind', '');
  v_id uuid;
  v_card text;
begin
  perform public.fr_require();
  if not exists (select 1 from public.fr_collectors c where c.id = v_collector) then
    raise exception 'no such feed or page' using errcode = 'P0002';
  end if;
  if p ? 'item_key' then
    insert into public.fr_seen (collector_id, item_key) values (v_collector, p ->> 'item_key')
      on conflict do nothing;
  end if;
  select o.id, o.card into v_id, v_card from public.fr_organisations o
    where (v_domain is not null and o.domain = v_domain)
       or (o.name_key <> '' and o.name_key = public.fr_name_key(v_name))
    order by (o.card = 'kept') desc, o.created_at limit 1;
  if v_id is null then
    insert into public.fr_organisations (name, website, kind, fit_tags, updated_by)
      values (v_name, v_website, v_kind, v_tags, auth.uid())
      returning id, card into v_id, v_card;
    perform public.write_audit('funders.card_collected', 'fr_organisation:' || v_id, null,
      jsonb_build_object('name', v_name, 'collector', v_collector, 'url', p ->> 'url'), null);
  else
    update public.fr_organisations o set
      website = coalesce(o.website, v_website),
      fit_tags = case when o.card = 'to_check'
        then array(select distinct unnest(o.fit_tags || v_tags)) else o.fit_tags end,
      kind = case when o.card = 'to_check' then coalesce(o.kind, v_kind) else o.kind end,
      updated_at = now()
      where o.id = v_id;
    perform public.write_audit('funders.card_joined', 'fr_organisation:' || v_id, null,
      jsonb_build_object('collector', v_collector, 'url', p ->> 'url'), null);
  end if;
  insert into public.fr_sources (organisation_id, fact, url, excerpt)
    values (v_id, left(btrim(coalesce(nullif(btrim(p ->> 'fact'), ''), 'Found here')), 300),
      btrim(p ->> 'url'), left(btrim(coalesce(p ->> 'excerpt', '')), 2000));
  if v_card <> 'rejected' and (nullif(p ->> 'deadline', '') is not null
      or nullif(p ->> 'amount', '') is not null) then
    insert into public.fr_opportunities (organisation_id, title, amount_max, deadline, link,
      pending)
    values (v_id, left(btrim(coalesce(nullif(btrim(p ->> 'title'), ''), v_name)), 200),
      nullif(p ->> 'amount', '')::integer, nullif(p ->> 'deadline', '')::date,
      btrim(p ->> 'url'), true);
  end if;
  return v_id;
end
$$;
revoke all on function public.fr_collect_card(jsonb) from public, anon;
grant execute on function public.fr_collect_card(jsonb) to authenticated;

/** FR-14: an item no keyword matched goes on the low match list (and counts as seen). */
create function public.fr_collect_low(p jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_collector uuid := (p ->> 'collector_id')::uuid;
begin
  perform public.fr_require();
  if p ? 'item_key' then
    insert into public.fr_seen (collector_id, item_key) values (v_collector, p ->> 'item_key')
      on conflict do nothing;
  end if;
  insert into public.fr_low_match (collector_id, title, url, excerpt)
    values (v_collector, left(btrim(p ->> 'title'), 300), btrim(p ->> 'url'),
      left(btrim(coalesce(p ->> 'excerpt', '')), 2000));
end
$$;
revoke all on function public.fr_collect_low(jsonb) from public, anon;
grant execute on function public.fr_collect_low(jsonb) to authenticated;

/** Records a source's read: when, how it went, and a watched page's text (FR-12). */
create function public.fr_collector_checked(p_id uuid, p_status text, p_text text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_collectors c set last_checked_at = now(), last_status = left(p_status, 200),
    last_text = case when c.kind = 'page' and p_text is not null then left(p_text, 200000)
      else c.last_text end
    where c.id = p_id;
end
$$;
revoke all on function public.fr_collector_checked(uuid, text, text) from public, anon;
grant execute on function public.fr_collector_checked(uuid, text, text) to authenticated;

/** Adds (no id) or changes a feed or watched page. A changed address forgets the stored text. */
create function public.fr_save_collector(p_id uuid, p jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform public.fr_require();
  if v_id is null then
    insert into public.fr_collectors (kind, url, label, funder_name, created_by)
      values (p ->> 'kind', btrim(p ->> 'url'), btrim(p ->> 'label'),
        nullif(btrim(coalesce(p ->> 'funder_name', '')), ''), auth.uid())
      returning id into v_id;
  else
    update public.fr_collectors c set url = btrim(p ->> 'url'), label = btrim(p ->> 'label'),
      funder_name = nullif(btrim(coalesce(p ->> 'funder_name', '')), ''),
      active = coalesce((p ->> 'active')::boolean, c.active),
      last_text = case when c.url = btrim(p ->> 'url') then c.last_text end
      where c.id = v_id;
    if not found then
      raise exception 'no such feed or page' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('funders.collector', 'fr_collector:' || v_id, null, p, null);
  return v_id;
end
$$;
revoke all on function public.fr_save_collector(uuid, jsonb) from public, anon;
grant execute on function public.fr_save_collector(uuid, jsonb) to authenticated;

/** Removes a feed or watched page (its seen items go with it; low matches stay). */
create function public.fr_remove_collector(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  delete from public.fr_collectors where id = p_id;
  if not found then
    raise exception 'no such feed or page' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.collector_removed', 'fr_collector:' || p_id, null, null,
    null);
end
$$;
revoke all on function public.fr_remove_collector(uuid) from public, anon;
grant execute on function public.fr_remove_collector(uuid) to authenticated;

/** The low match list (FR-14): the last 14 days, newest first; older than 60 days are cleared. */
create function public.fr_low_matches()
returns setof jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  delete from public.fr_low_match where found_on < current_date - 60;
  return query select to_jsonb(l) || jsonb_build_object('source',
      (select c.label from public.fr_collectors c where c.id = l.collector_id))
    from public.fr_low_match l where l.found_on >= current_date - 14
    order by l.found_on desc, l.title;
end
$$;
revoke all on function public.fr_low_matches() from public, anon;
grant execute on function public.fr_low_matches() to authenticated;

/** A low match a person thinks is worth a look becomes a card (named by them); or is dismissed. */
create function public.fr_low_decide(p_id uuid, p_name text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.fr_low_match;
  v_org uuid;
begin
  perform public.fr_require();
  delete from public.fr_low_match l where l.id = p_id returning * into v;
  if v.id is null then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is not null then
    v_org := public.fr_add_card(p_name, null, left(v.title, 300), v.url);
    update public.fr_sources set excerpt = v.excerpt
      where organisation_id = v_org and url = v.url and excerpt = '';
  end if;
  return v_org;
end
$$;
revoke all on function public.fr_low_decide(uuid, text) from public, anon;
grant execute on function public.fr_low_decide(uuid, text) to authenticated;

/** Changes a kind's keywords (FR-14). */
create function public.fr_save_kind_keywords(p_kind text, p_keywords text[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_kind_keywords set keywords =
    array(select distinct lower(btrim(k)) from unnest(coalesce(p_keywords, '{}')) k
      where btrim(k) <> '')
    where kind = p_kind;
  if not found then
    raise exception 'unknown kind' using errcode = '22023';
  end if;
  perform public.write_audit('funders.kind_keywords', 'fr_kind:' || p_kind, null,
    to_jsonb(p_keywords), null);
end
$$;
revoke all on function public.fr_save_kind_keywords(text, text[]) from public, anon;
grant execute on function public.fr_save_kind_keywords(text, text[]) to authenticated;

/** The kind keywords for the labels page. */
create function public.fr_kind_keyword_list()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return coalesce((select jsonb_object_agg(k.kind, to_jsonb(k.keywords))
    from public.fr_kind_keywords k), '{}');
end
$$;
revoke all on function public.fr_kind_keyword_list() from public, anon;
grant execute on function public.fr_kind_keyword_list() to authenticated;
