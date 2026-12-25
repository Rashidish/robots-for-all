-- Growth engine GE-b2 (docs/specs/growth-engine.md GE-8; private): event follow-ups. After an
-- event closes and its results are confirmed, ge_event_followup drafts a thank-you and results
-- summary for the organiser and partners (adults only) and a news item for the newsletter, both
-- for a person to check, approve and send. Only events whose results are public (official, or a
-- public leaderboard) are offered, and places are shown as the results show them: a team's name
-- or a learner's nickname, never a school, an organisation or an adult's name. With
-- newsletter_ai on, Draft with AI writes a follow-up from the event's name, kind and dates only
-- (no places, so no learner reaches the prompt).

alter table public.ge_drafts
  add column competition_id uuid references public.competitions (id) on delete set null;
create index ge_drafts_competition on public.ge_drafts (competition_id)
  where competition_id is not null;

/** An event whose results are public, closed and confirmed (internal). */
create function public.ge_event_ok(c public.competitions) returns boolean
language sql stable
set search_path = ''
as $$
  select (c.official or c.visibility = 'public') and c.hidden_at is null and not c.needs_check
     and c.results_confirmed_at is not null and c.closes_at <= now()
$$;
revoke all on function public.ge_event_ok(public.competitions) from public, anon, authenticated;

/** Events ready for a follow-up: closed with public results confirmed in the last 90 days. */
create function public.ge_events_closed() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('event_followup');
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
      'official', c.official, 'closed', c.closes_at, 'confirmed', c.results_confirmed_at,
      'drafts', (select count(*) from public.ge_drafts d where d.competition_id = c.id))
      order by c.results_confirmed_at desc)
    from public.competitions c
   where public.ge_event_ok(c) and c.results_confirmed_at > now() - interval '90 days'),
    '[]'::jsonb);
end
$$;
revoke all on function public.ge_events_closed() from public, anon;
grant execute on function public.ge_events_closed() to authenticated;

/** The places 1 to 3 per bracket as lines, each by team name or nickname only (internal). */
create function public.ge_event_places(p_id uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select string_agg(format('- Place %s%s: %s', l.place,
      case when coalesce(l.bracket, '') <> '' then ' (' || l.bracket || ')' else '' end,
      coalesce(l.name, case when l.kind = 'team' then 'a team'
                            when l.kind = 'learner' then 'a learner' else 'an entrant' end)),
      E'\n' order by l.bracket, l.place)
    from public.competition_leaderboard(p_id) l
   where l.place between 1 and 3 and not l.provisional and not l.flagged and l.status = 'done'
$$;
revoke all on function public.ge_event_places(uuid) from public, anon, authenticated;

/**
 * The follow-ups for a closed event (GE-8): a thank-you and results summary for the organiser and
 * partners, and a news item for the newsletter, each a draft with its sources (not AI).
 */
create function public.ge_event_followup(p_competition uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_places text;
  v_when text;
  v_sources jsonb;
  v_thanks uuid;
  v_news uuid;
begin
  perform public.ge_require('event_followup');
  select * into c from public.competitions x where x.id = p_competition;
  if not found or not public.ge_event_ok(c) then
    raise exception 'follow-ups are for a closed event with public, confirmed results'
      using errcode = '22023';
  end if;
  v_places := public.ge_event_places(c.id);
  v_when := to_char(c.closes_at at time zone 'Africa/Johannesburg', 'FMDD FMMonth YYYY');
  v_sources := jsonb_build_array(jsonb_build_object('fact', c.name || ', closed ' || v_when,
    'source', 'Competition: ' || c.name));
  if v_places is not null then
    v_sources := v_sources || jsonb_build_object('fact',
      regexp_replace(v_places, '\s*\n\s*', '; ', 'g'), 'source', 'Competition results: ' || c.name);
  end if;
  v_thanks := public.ge_draft_save(null, 'event_followup', left('Thank you: ' || c.name, 160),
    concat_ws(E'\n\n',
      'Thank you for ' || c.name || ', which closed on ' || v_when || '.',
      'Thank you to the organisers, judges, volunteers, partners and every team and learner who '
        || 'took part.',
      case when v_places is not null then E'The results:\n' || v_places
           else 'The results are confirmed and shown on the event''s results page.' end,
      'We will share what we learnt and the dates of the next round.',
      'Robots For All'),
    null, v_sources, false);
  v_news := public.ge_draft_save(null, 'newsletter', left('News: ' || c.name, 160),
    concat_ws(E'\n\n',
      c.name,
      c.name || ' closed on ' || v_when || '.',
      case when v_places is not null then E'Congratulations to:\n' || v_places end,
      'Thank you to everyone who took part.'),
    null, v_sources, false);
  update public.ge_drafts d set competition_id = c.id where d.id in (v_thanks, v_news);
  perform public.write_audit('growth.event_followup', 'competition:' || c.id, null,
    jsonb_build_object('thanks', v_thanks, 'news', v_news), null);
  return jsonb_build_object('thanks', v_thanks, 'news', v_news);
end
$$;
revoke all on function public.ge_event_followup(uuid) from public, anon;
grant execute on function public.ge_event_followup(uuid) to authenticated;

/** GE-b1's inputs, plus for an event follow-up the event's name, kind and dates (no places). */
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
  || case when p_kind = 'event_followup' then jsonb_build_object('event', (
       select jsonb_build_object('name', c.name, 'official', c.official,
         'format', c.format, 'opened', (c.opens_at at time zone 'Africa/Johannesburg')::date,
         'closed', (c.closes_at at time zone 'Africa/Johannesburg')::date)
         from public.competitions c where c.id = p_call and public.ge_event_ok(c)))
     else '{}'::jsonb end
$$;

/**
 * Before the helper service asks the AI for a draft (GE-a2, GE-b1). An event follow-up names its
 * closed event (p_call), which comes back as competition for the helper to pass on.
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
  if p_kind = 'event_followup' and not exists (select 1 from public.competitions c
       where c.id = p_call and public.ge_event_ok(c)) then
    raise exception 'follow-ups are for a closed event with public, confirmed results'
      using errcode = '22023';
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
    'competition', case when p_kind = 'event_followup' then p_call end,
    'max_tokens', s.max_tokens, 'draft_cap_cents', s.draft_cap_cents);
end
$$;

/** The helper links an AI follow-up to its event, as the writer (internal check: same writer). */
create function public.ge_draft_event(p_id uuid, p_competition uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ge_require('event_followup');
  update public.ge_drafts d set competition_id = p_competition
   where d.id = p_id and d.kind = 'event_followup' and d.created_by = auth.uid()
     and d.competition_id is null
     and exists (select 1 from public.competitions c where c.id = p_competition
                  and public.ge_event_ok(c));
  if not found then
    raise exception 'no such follow-up of yours' using errcode = 'P0002';
  end if;
end
$$;
revoke all on function public.ge_draft_event(uuid, uuid) from public, anon;
grant execute on function public.ge_draft_event(uuid, uuid) to authenticated;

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
    'competition_id', d.competition_id,
    'competition', (select c.name from public.competitions c where c.id = d.competition_id),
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
