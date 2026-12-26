-- Growth engine GE-b1 (docs/specs/growth-engine.md GE-7; private): a monthly newsletter issue
-- drafted from the month's facts, three social posts cut from an approved issue, and pictures for
-- a post only from the approved library.
--   * Issue draft: ge_newsletter_draft(month) writes a draft issue from the month's facts
--     (newsletter_month_facts: lessons approved that month, competitions coming up and results
--     confirmed, each place by its nickname or team only), the approved story and the live impact
--     counts, every fact with its source. Not AI; with newsletter_ai on, Draft with AI writes one
--     from the same facts, without any learner's or school's name.
--   * Social cuts: ge_social_cuts(issue) makes three short posts (LinkedIn first) from an approved
--     issue draft, each a draft of its own that a person approves, copies and posts. No posting
--     API and no tracking links. With social_ai on, Draft with AI writes a post from the approved
--     issue's text. At most three posts per issue.
--   * Pictures: a post may carry pictures only from the approved library: pictures of published
--     issues of The Build marked without a face. A picture with a face is refused, as no release
--     is recorded for any learner. Checked again at approval.

alter table public.ge_drafts
  add column month text check (month is null or month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  add column parent_id uuid references public.ge_drafts (id) on delete cascade,
  add column pictures jsonb not null default '[]'::jsonb check (jsonb_typeof(pictures) = 'array');
create index ge_drafts_parent on public.ge_drafts (parent_id) where parent_id is not null;

/** This month in South Africa, as YYYY-MM. */
create function public.ge_this_month() returns text
language sql stable
set search_path = ''
as $$
  select to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM')
$$;
revoke all on function public.ge_this_month() from public, anon, authenticated;

-- --- The approved picture library (GE-7) -------------------------------------------------------

/** Pictures a post may use: from published issues, without a face. */
create function public.ge_picture_library() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('social');
  return coalesce((select jsonb_agg(jsonb_build_object('issue_id', p.issue_id, 'slot', p.slot,
      'month', i.month, 'alt', p.alt) order by i.month desc, p.slot)
    from public.newsletter_pictures p join public.newsletter_issues i on i.id = p.issue_id
   where i.status = 'published' and not p.face), '[]'::jsonb);
end
$$;
revoke all on function public.ge_picture_library() from public, anon;
grant execute on function public.ge_picture_library() to authenticated;

/** What is wrong with a post's pictures (empty: nothing). Internal. */
create function public.ge_picture_problems(p_pictures jsonb) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(case
      when p.issue_id is null then 'a picture that is not in the approved library'
      when p.face then format('the %s picture of %s shows a face, and no release is recorded',
        p.slot, i.month)
      else format('the %s picture of %s is no longer in a published issue', p.slot, i.month)
    end), '{}')
    from jsonb_array_elements(case when jsonb_typeof(p_pictures) = 'array' then p_pictures
                                   else '[]'::jsonb end) x
    left join public.newsletter_pictures p
      on p.issue_id::text = x ->> 'issue_id' and p.slot = x ->> 'slot'
    left join public.newsletter_issues i on i.id = p.issue_id
   where p.issue_id is null or p.face or i.status <> 'published'
$$;
revoke all on function public.ge_picture_problems(jsonb) from public, anon, authenticated;

/** A person chooses a social post's pictures from the library; the post goes back to a draft. */
create function public.ge_draft_pictures(p_id uuid, p_pictures jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
  v_pictures jsonb := coalesce(p_pictures, '[]'::jsonb);
  v_problems text[];
begin
  select * into v from public.ge_drafts d where d.id = p_id for update;
  if not found then
    raise exception 'no such draft' using errcode = 'P0002';
  end if;
  perform public.ge_require(v.kind);
  if v.kind <> 'social' then
    raise exception 'only a social post carries pictures' using errcode = '22023';
  end if;
  if jsonb_typeof(v_pictures) <> 'array' or jsonb_array_length(v_pictures) > 4 then
    raise exception 'at most four pictures' using errcode = '22023';
  end if;
  v_pictures := coalesce((select jsonb_agg(distinct jsonb_build_object('issue_id',
      x ->> 'issue_id', 'slot', x ->> 'slot')) from jsonb_array_elements(v_pictures) x),
    '[]'::jsonb);
  v_problems := public.ge_picture_problems(v_pictures);
  if cardinality(v_problems) > 0 then
    raise exception 'pictures only from the approved library: %', v_problems[1]
      using errcode = '22023';
  end if;
  update public.ge_drafts d set pictures = v_pictures, status = 'draft', approved_by = null,
    approved_at = null, updated_at = now() where d.id = p_id;
  perform public.write_audit('growth.draft_pictures', 'ge_draft:' || p_id, null,
    jsonb_build_object('pictures', jsonb_array_length(v_pictures)), null);
end
$$;
revoke all on function public.ge_draft_pictures(uuid, jsonb) from public, anon;
grant execute on function public.ge_draft_pictures(uuid, jsonb) to authenticated;

-- --- Saving, approving and reading drafts with an issue and posts --------------------------------

drop function public.ge_draft_save(uuid, text, text, text, uuid, jsonb, boolean);

/**
 * Saves a draft (a new one when p_id is null) and checks it (GE-a1). A newsletter issue is for
 * this month unless ge_newsletter_draft names one; a social post may be cut from an approved
 * issue (p_parent), three at most per issue.
 */
create function public.ge_draft_save(
  p_id uuid, p_kind text, p_title text, p_body text, p_org uuid, p_sources jsonb, p_ai boolean,
  p_parent uuid default null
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
    if p_parent is not null then
      if p_kind <> 'social' or not exists (select 1 from public.ge_drafts d
           where d.id = p_parent and d.kind = 'newsletter' and d.status = 'approved') then
        raise exception 'a post is cut from an approved newsletter issue' using errcode = '22023';
      end if;
      perform 1 from public.ge_drafts d where d.id = p_parent for update;
      if (select count(*) from public.ge_drafts d where d.parent_id = p_parent) >= 3 then
        raise exception 'an issue has three posts at most' using errcode = '22023';
      end if;
    end if;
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
      created_by, month, parent_id)
    values (p_kind, btrim(p_title), p_body, p_org, v_sources, coalesce(p_ai, false), v_flags,
      auth.uid(), case when p_kind = 'newsletter' then public.ge_this_month() end, p_parent)
    returning id into v_id;
    perform public.write_audit('growth.draft', 'ge_draft:' || v_id, null,
      jsonb_build_object('kind', p_kind, 'ai', coalesce(p_ai, false), 'issue', p_parent), null);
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
revoke all on function public.ge_draft_save(uuid, text, text, text, uuid, jsonb, boolean, uuid)
  from public, anon;
grant execute on function public.ge_draft_save(uuid, text, text, text, uuid, jsonb, boolean, uuid)
  to authenticated;

/** A person approves a draft: refused while the claims check or its pictures have a problem. */
create or replace function public.ge_draft_approve(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
  v_flags jsonb;
  v_problems text[];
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
  -- A picture may have been withdrawn with its issue since it was chosen (GE-7).
  v_problems := public.ge_picture_problems(v.pictures);
  if cardinality(v_problems) > 0 then
    raise exception 'pictures only from the approved library: %', v_problems[1]
      using errcode = '22023';
  end if;
  update public.ge_drafts d set status = 'approved', approved_by = auth.uid(),
    approved_at = now() where d.id = p_id;
  perform public.write_audit('growth.draft_approved', 'ge_draft:' || p_id, null,
    jsonb_build_object('kind', v.kind, 'ai', v.ai), null);
end
$$;

create or replace function public.ge_draft_json(d public.ge_drafts) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'title', d.title, 'body', d.body,
    'organisation_id', d.organisation_id,
    'organisation', (select o.name from public.fr_organisations o where o.id = d.organisation_id),
    'sources', d.sources, 'ai', d.ai, 'label', case when d.ai and d.status <> 'approved'
      then 'AI draft' end, 'flags', d.flags, 'status', d.status, 'created_at', d.created_at,
    'updated_at', d.updated_at, 'approved_at', d.approved_at, 'month', d.month,
    'parent_id', d.parent_id,
    'parent', (select p.title from public.ge_drafts p where p.id = d.parent_id),
    'pictures', coalesce((select jsonb_agg(jsonb_build_object('issue_id', x ->> 'issue_id',
        'slot', x ->> 'slot', 'month', i.month, 'alt', p.alt))
      from jsonb_array_elements(d.pictures) x
      left join public.newsletter_pictures p
        on p.issue_id::text = x ->> 'issue_id' and p.slot = x ->> 'slot'
      left join public.newsletter_issues i on i.id = p.issue_id), '[]'::jsonb),
    'posts', case when d.kind = 'newsletter' then coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title, 'status', c.status) order by c.created_at)
      from public.ge_drafts c where c.parent_id = d.id), '[]'::jsonb) end)
$$;
revoke all on function public.ge_draft_json(public.ge_drafts) from public, anon, authenticated;

-- --- The month's facts (GE-7) --------------------------------------------------------------------

/**
 * The month's facts for an issue as lines and their sources (internal): lessons approved that
 * month, competitions coming up, results confirmed with places 1 to 3 by nickname or team only
 * (never a school or an organisation). p_names false leaves the places out (for the AI).
 */
create function public.ge_month_lines(p_month text, p_names boolean) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  f jsonb := public.newsletter_month_facts(p_month);
  v_lessons text;
  v_coming text;
  v_results text;
  v_sources jsonb := '[]'::jsonb;
begin
  select string_agg('- ' || (x #>> '{}'), E'\n' order by x #>> '{}') into v_lessons
    from jsonb_array_elements(f -> 'lessons') x;
  select string_agg(format('- %s%s, open until %s', x ->> 'name',
      case when (x ->> 'official')::boolean then ' (an official competition)' else '' end,
      to_char((x ->> 'closes_at')::timestamptz at time zone 'Africa/Johannesburg',
        'FMDD FMMonth YYYY')), E'\n') into v_coming
    from jsonb_array_elements(f -> 'competitions') x;
  select string_agg(concat_ws(E'\n', '- ' || (r ->> 'competition'),
      case when p_names then (select string_agg(format('  Place %s%s: %s', p ->> 'place',
          case when coalesce(p ->> 'bracket', '') <> '' then ' (' || (p ->> 'bracket') || ')'
               else '' end, p ->> 'name'), E'\n')
        from jsonb_array_elements(r -> 'places') p) end), E'\n') into v_results
    from jsonb_array_elements(f -> 'results') r;
  if v_lessons is not null then
    v_sources := v_sources || jsonb_build_object('fact',
      regexp_replace(v_lessons, '\s*\n\s*', '; ', 'g'), 'source',
      'Newsletter facts: lessons approved in ' || p_month);
  end if;
  if v_coming is not null then
    v_sources := v_sources || jsonb_build_object('fact',
      regexp_replace(v_coming, '\s*\n\s*', '; ', 'g'), 'source',
      'Newsletter facts: competitions open');
  end if;
  if v_results is not null then
    v_sources := v_sources || jsonb_build_object('fact',
      regexp_replace(v_results, '\s*\n\s*', '; ', 'g'), 'source',
      'Competition results confirmed in ' || p_month);
  end if;
  return jsonb_build_object('lessons', v_lessons, 'coming', v_coming, 'results', v_results,
    'sources', v_sources);
end
$$;
revoke all on function public.ge_month_lines(text, boolean) from public, anon, authenticated;

/** A newsletter issue drafted from the month's facts (not AI); a person edits and approves it. */
create function public.ge_newsletter_draft(p_month text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month text := coalesce(nullif(btrim(p_month), ''), public.ge_this_month());
  m jsonb;
  v_story jsonb := coalesce((select jsonb_object_agg(a.field, a.value)
    from public.ge_story_approved() a), '{}'::jsonb);
  v_live jsonb := public.ge_live_counts();
  v_numbers text := '';
  v_sources jsonb;
  v_id uuid;
begin
  perform public.ge_require('newsletter');
  if v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'a month is YYYY-MM' using errcode = '22023';
  end if;
  m := public.ge_month_lines(v_month, true);
  v_sources := m -> 'sources';
  if v_live ? 'learners_enrolled' then
    v_numbers := v_numbers || format(E'- Learners enrolled: %s\n', v_live ->> 'learners_enrolled');
  end if;
  if v_live ? 'lessons_taught' then
    v_numbers := v_numbers || format(E'- Lessons taught in the last 12 months: %s\n',
      v_live ->> 'lessons_taught');
  end if;
  if v_live ? 'badges_awarded' then
    v_numbers := v_numbers || format(E'- Badges earned in the last 12 months: %s\n',
      v_live ->> 'badges_awarded');
  end if;
  if v_numbers <> '' then
    v_sources := v_sources || jsonb_build_object('fact', 'Live counts', 'source',
      'Impact reporting, the last 12 months');
  end if;
  if v_story ? 'how_we_do_it' then
    v_sources := v_sources || jsonb_build_object('fact', left(v_story ->> 'how_we_do_it', 300),
      'source', 'Story: how we do it');
  end if;
  v_id := public.ge_draft_save(null, 'newsletter',
    'The STEM Brief: ' || to_char((v_month || '-01')::date, 'FMMonth YYYY'),
    concat_ws(E'\n\n',
      'The STEM Brief, ' || to_char((v_month || '-01')::date, 'FMMonth YYYY'),
      v_story ->> 'how_we_do_it',
      case when m ->> 'lessons' is not null then E'New lessons this month:\n' || (m ->> 'lessons')
        end,
      case when m ->> 'coming' is not null then E'Competitions open now:\n' || (m ->> 'coming')
        end,
      case when m ->> 'results' is not null then E'Results:\n' || (m ->> 'results') end,
      case when v_numbers <> '' then E'Where we are:\n' || v_numbers end,
      'Write the opening, check every line and approve it before it goes into the issue.'),
    null, v_sources, false);
  update public.ge_drafts d set month = v_month where d.id = v_id;
  return v_id;
end
$$;
revoke all on function public.ge_newsletter_draft(text) from public, anon;
grant execute on function public.ge_newsletter_draft(text) to authenticated;

/** A paragraph cut to a post's length, ending at a full stop where it can. Internal. */
create function public.ge_cut(p_text text, p_max int) returns text
language sql immutable
set search_path = ''
as $$
  select case when char_length(t) <= p_max then t
              when position('.' in reverse(left(t, p_max))) > 0
                then left(t, p_max - position('.' in reverse(left(t, p_max))) + 1)
              else left(t, p_max - 1) || '…' end
    from (select btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')) t) x
$$;

/**
 * Three social posts cut from an approved issue (GE-7), each a draft of its own with the issue's
 * sources; not AI. The issue's title line and its last line are left out; a short paragraph is
 * kept with the next. A person checks, approves, copies and posts each one.
 */
create function public.ge_social_cuts(p_issue uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_drafts;
  v_parts text[] := '{}';
  v_part text;
  v_held text := '';
  v_ids jsonb := '[]'::jsonb;
  v_left int;
  i int := 0;
begin
  perform public.ge_require('social');
  select * into v from public.ge_drafts d where d.id = p_issue;
  if not found or v.kind <> 'newsletter' or v.status <> 'approved' then
    raise exception 'posts are cut from an approved newsletter issue' using errcode = '22023';
  end if;
  v_left := 3 - (select count(*)::int from public.ge_drafts d where d.parent_id = p_issue);
  if v_left <= 0 then
    raise exception 'an issue has three posts at most' using errcode = '22023';
  end if;
  foreach v_part in array (regexp_split_to_array(btrim(v.body), '\n\s*\n'))[2:] loop
    v_part := btrim(v_part);
    continue when v_part = '' or v_part like 'Write the opening%';
    if char_length(v_held || v_part) < 80 then
      v_held := v_held || v_part || ' ';
      continue;
    end if;
    v_parts := v_parts || (v_held || v_part);
    v_held := '';
  end loop;
  if btrim(v_held) <> '' then
    v_parts := v_parts || btrim(v_held);
  end if;
  foreach v_part in array v_parts loop
    exit when i >= v_left;
    i := i + 1;
    v_ids := v_ids || to_jsonb(public.ge_draft_save(null, 'social',
      left(format('Post %s: %s', i, v.title), 160),
      public.ge_cut(v_part, 600) || E'\n\nRead the STEM Brief in the Robots For All app.',
      null, v.sources, false, p_issue));
  end loop;
  if jsonb_array_length(v_ids) = 0 then
    raise exception 'the issue has no paragraphs to cut a post from' using errcode = '22023';
  end if;
  return v_ids;
end
$$;
revoke all on function public.ge_social_cuts(uuid) from public, anon;
grant execute on function public.ge_social_cuts(uuid) to authenticated;

-- --- AI inputs for an issue and a post (GE-3, GE-7) ----------------------------------------------

/**
 * The only inputs a draft's prompt may use (GE-3). As GE-a2, plus: for a newsletter issue the
 * month's lesson ids, competitions open and competitions with results (no places, so no learner
 * and no school); for a social post the approved issue it is cut from (p_call), its title and text.
 * Internal.
 */
create or replace function public.ge_draft_inputs(p_kind text, p_call uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'kind', p_kind,
    'story', coalesce((select jsonb_object_agg(a.field, a.value)
      from public.ge_story_approved() a), '{}'::jsonb),
    'facts', coalesce((select jsonb_object_agg(f.label, f.value) from public.fr_facts f),
      '{}'::jsonb),
    'live', public.ge_live_counts(),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('name', p.name,
        'audience', p.audience, 'outcome', p.outcome, 'available', p.available) order by p.id)
      from public.outcome_packages p), '[]'::jsonb),
    'call', case when p_kind in ('proposal', 'letter') then (
      select jsonb_build_object('funder', o.name, 'title', c.title, 'pays_for', c.pays_for,
        'eligibility', c.eligibility, 'amount_min', c.amount_min, 'amount_max', c.amount_max,
        'deadline', c.deadline)
        from public.fr_opportunities c join public.fr_organisations o on o.id = c.organisation_id
       where c.id = p_call) end)
  || case when p_kind = 'newsletter' then (
       select jsonb_build_object('month', jsonb_build_object('month', public.ge_this_month(),
         'lessons', m ->> 'lessons', 'competitions', m ->> 'coming', 'results', m ->> 'results'))
         from (select public.ge_month_lines(public.ge_this_month(), false) m) x)
     else '{}'::jsonb end
  || case when p_kind = 'social' then jsonb_build_object('issue', (
       select jsonb_build_object('title', d.title, 'body', d.body)
         from public.ge_drafts d
        where d.id = p_call and d.kind = 'newsletter' and d.status = 'approved'))
     else '{}'::jsonb end
$$;

/**
 * Before the helper service asks the AI for a draft (GE-a2). For a social post p_call names the
 * approved issue it is cut from (or null for a post on its own); it comes back as parent, which
 * the helper passes on to ge_draft_save.
 */
create or replace function public.ge_draft_take(p_kind text, p_call uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.ge_settings;
  v_month date := date_trunc('month', now())::date;
  v_spent int;
begin
  perform public.ge_require(p_kind);
  if not public.ge_switch_on(p_kind) then
    return jsonb_build_object('reason', 'off');
  end if;
  if p_kind = 'social' and p_call is not null then
    if not exists (select 1 from public.ge_drafts d where d.id = p_call
                    and d.kind = 'newsletter' and d.status = 'approved') then
      raise exception 'a post is cut from an approved newsletter issue' using errcode = '22023';
    end if;
    if (select count(*) from public.ge_drafts d where d.parent_id = p_call) >= 3 then
      return jsonb_build_object('reason', 'three_posts');
    end if;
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
  return jsonb_build_object('reason', null,
    'inputs', public.ge_draft_inputs(p_kind, p_call),
    'organisation', case when p_kind in ('proposal', 'letter') then
      (select c.organisation_id from public.fr_opportunities c where c.id = p_call) end,
    'parent', case when p_kind = 'social' then p_call end,
    'max_tokens', s.max_tokens, 'draft_cap_cents', s.draft_cap_cents);
end
$$;
