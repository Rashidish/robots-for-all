-- Growth engine GE-a2 (docs/specs/growth-engine.md GE-2, GE-3; private): the drafting path. The
-- back office asks the helper service (/helper/draft, private prompt drafter-v1) for a draft; the
-- helper first calls ge_draft_take as the writer, which checks the writer's role, the drafting
-- switch for that kind (acceptance 1: off means no AI call), the monthly cap and the platform's
-- helper budget, and gives back the only inputs the prompt may use: the approved story, the facts
-- library, the live impact counts (minimum group), the outcome packages and, for a proposal or
-- letter, the call's public text and the funder's name. Never a contact, a pilot entry, a person's
-- name or a learner (acceptance 4). The helper records the cost (ge_draft_record) and saves the
-- result as an AI draft through ge_draft_save (GE-a1), which a person approves.

create table public.ge_settings (
  id int primary key default 1 check (id = 1),
  -- Rand cents a month for all AI drafts, and the most one draft may cost (GE-3).
  month_cap_cents int not null default 5000 check (month_cap_cents between 0 and 1000000),
  draft_cap_cents int not null default 200 check (draft_cap_cents between 1 and 10000),
  max_tokens int not null default 1500 check (max_tokens between 200 and 4000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.ge_settings (id) values (1);
alter table public.ge_settings enable row level security;
revoke all on public.ge_settings from public, anon, authenticated;

create table public.ge_month (
  month date primary key check (extract(day from month) = 1),
  drafts int not null default 0,
  spend_cents int not null default 0
);
alter table public.ge_month enable row level security;
revoke all on public.ge_month from public, anon, authenticated;

/** The caps and this month's drafts and spend, for the back office. */
create function public.ge_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.ge_settings;
  m public.ge_month;
begin
  perform public.ge_require('any');
  select * into s from public.ge_settings where id = 1;
  select * into m from public.ge_month g where g.month = date_trunc('month', now())::date;
  return jsonb_build_object('month_cap_cents', s.month_cap_cents,
    'draft_cap_cents', s.draft_cap_cents, 'max_tokens', s.max_tokens,
    'drafts', coalesce(m.drafts, 0), 'spend_cents', coalesce(m.spend_cents, 0));
end
$$;
revoke all on function public.ge_settings_read() from public, anon;
grant execute on function public.ge_settings_read() to authenticated;

/** The owner sets the caps (audited). */
create function public.ge_settings_update(p_month_cents int, p_draft_cents int, p_max_tokens int)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets the drafting caps' using errcode = '42501';
  end if;
  update public.ge_settings set month_cap_cents = p_month_cents, draft_cap_cents = p_draft_cents,
    max_tokens = p_max_tokens, updated_at = now(), updated_by = auth.uid() where id = 1;
  perform public.write_audit('growth.caps', 'ge_settings', null, jsonb_build_object(
    'month_cap_cents', p_month_cents, 'draft_cap_cents', p_draft_cents,
    'max_tokens', p_max_tokens), null);
end
$$;
revoke all on function public.ge_settings_update(int, int, int) from public, anon;
grant execute on function public.ge_settings_update(int, int, int) to authenticated;

/**
 * The only inputs a draft's prompt may use (GE-3), each from an allow-listed source. The call is
 * a funding call in the register: its title, what it pays for, who may apply, the amounts and
 * deadline, and the funder's (an organisation's) name. Internal.
 */
create function public.ge_draft_inputs(p_kind text, p_call uuid) returns jsonb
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
$$;
revoke all on function public.ge_draft_inputs(text, uuid) from public, anon, authenticated;

/**
 * Before the helper service asks the AI for a draft (called as the writer): the role for the kind,
 * the drafting switch, this month's cap and the platform's helper budget. Returns
 * { reason } when it may not go ahead (off, month_cap, budget), else { reason: null, inputs,
 * organisation, max_tokens, draft_cap_cents } and counts the draft.
 */
create function public.ge_draft_take(p_kind text, p_call uuid) returns jsonb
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
    'max_tokens', s.max_tokens, 'draft_cap_cents', s.draft_cap_cents);
end
$$;
revoke all on function public.ge_draft_take(text, uuid) from public, anon;
grant execute on function public.ge_draft_take(text, uuid) to authenticated;

/** The helper service records a draft's cost: this month's drafting and the platform's helper. */
create function public.ge_draft_record(p_cents int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now())::date;
  v int := greatest(coalesce(p_cents, 0), 0);
begin
  insert into public.ge_month as g (month, spend_cents) values (v_month, v)
  on conflict (month) do update set spend_cents = g.spend_cents + v;
  insert into public.helper_month as m (month, spend_cents) values (v_month, v)
  on conflict (month) do update set spend_cents = m.spend_cents + v;
end
$$;
revoke all on function public.ge_draft_record(int) from public, anon, authenticated;
grant execute on function public.ge_draft_record(int) to service_role;

-- --- GE-a3: proposal packs from a funding call (GE-6) -----------------------------------------

/**
 * A proposal pack from a funding call card: a letter and a proposal saved as drafts to the funder,
 * from the approved story, the live impact counts, the funder outcome package (OP-3, or the
 * packages for foundations and sponsors) and a budget from the facts library's kit and budget
 * facts, each fact with its source. Written from templates, not by AI (ai false); with funders_ai
 * on, Draft with AI from the same call gives an AI version. A person edits, approves and sends.
 */
create function public.ge_proposal_pack(p_call uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  c record;
  v_story jsonb := coalesce((select jsonb_object_agg(a.field, a.value)
    from public.ge_story_approved() a), '{}'::jsonb);
  v_live jsonb := public.ge_live_counts();
  v_sources jsonb := '[]'::jsonb;
  v_numbers text := '';
  v_package text;
  v_budget text;
  v_amount text;
  v_letter uuid;
  v_proposal uuid;
  v_story_text text := '';
  f text;
begin
  perform public.ge_require('proposal');
  select o.id as org, o.name as funder, p.title, p.pays_for, p.amount_min, p.amount_max,
         p.deadline
    into c
    from public.fr_opportunities p join public.fr_organisations o on o.id = p.organisation_id
   where p.id = p_call;
  if not found then
    raise exception 'no such funding call' using errcode = 'P0002';
  end if;
  foreach f in array array['problem', 'who_we_serve', 'how_we_do_it', 'proof'] loop
    if v_story ? f then
      v_story_text := v_story_text || (v_story ->> f) || E'\n\n';
      v_sources := v_sources || jsonb_build_object('fact', left(v_story ->> f, 300),
        'source', 'Story: ' || replace(f, '_', ' '));
    end if;
  end loop;
  if v_live ? 'learners_enrolled' then
    v_numbers := v_numbers || format(E'- Learners enrolled: %s\n', v_live ->> 'learners_enrolled');
  end if;
  if v_live ? 'schools_and_clubs' then
    v_numbers := v_numbers || format(E'- Schools and clubs: %s\n', v_live ->> 'schools_and_clubs');
  end if;
  if v_live ? 'lessons_taught' then
    v_numbers := v_numbers || format(E'- Lessons taught in the last 12 months: %s\n',
      v_live ->> 'lessons_taught');
  end if;
  if v_numbers <> '' then
    v_sources := v_sources || jsonb_build_object('fact', 'Live counts', 'source',
      'Impact reporting, the last 12 months');
  end if;
  select string_agg(format('%s%s: %s', p.name,
      case when p.available then '' else ' (planned)' end, p.outcome), E'\n' order by p.id)
    into v_package
    from public.outcome_packages p
   where p.id = 'op-3' or p.audience ~* '(foundation|sponsor|funder)';
  select string_agg(format('- %s: %s', b.label, b.value), E'\n' order by b.sort, b.key)
    into v_budget from public.fr_facts b where b.key ~ '^(kit|budget)';
  if v_budget is not null then
    v_sources := v_sources || jsonb_build_object('fact', left(v_budget, 300), 'source',
      'Facts library: kit costs and budgets');
  end if;
  v_amount := case
    when c.amount_min is not null and c.amount_max is not null and c.amount_max <> c.amount_min
      then format('R%s to R%s', c.amount_min, c.amount_max)
    when coalesce(c.amount_max, c.amount_min) is not null
      then format('R%s', coalesce(c.amount_max, c.amount_min)) end;
  v_sources := v_sources || jsonb_build_object('fact', concat_ws(', ', c.title, v_amount,
    'deadline ' || c.deadline::text), 'source', 'Funding call: ' || c.title);

  v_letter := public.ge_draft_save(null, 'letter', left('Letter to ' || c.funder, 160),
    format(E'To %s\n\nWe would like to apply to %s.\n\n%s%s\n\nRobots For All',
      c.funder, c.title, v_story_text,
      coalesce(v_story ->> 'the_ask', 'We would welcome a conversation about this call.')),
    c.org, v_sources, false);
  v_proposal := public.ge_draft_save(null, 'proposal', left('Proposal: ' || c.title, 160),
    concat_ws(E'\n\n',
      'Proposal to ' || c.funder || ': ' || c.title,
      nullif(btrim(v_story_text), ''),
      case when v_numbers <> '' then E'What we have reached so far:\n' || v_numbers end,
      case when v_package is not null then E'What we offer:\n' || v_package end,
      case when c.pays_for <> '' then 'What the call pays for: ' || c.pays_for end,
      case when v_budget is not null then E'Budget:\n' || v_budget end,
      case when v_amount is not null then 'We ask for ' || v_amount || '.' end,
      v_story ->> 'the_ask'),
    c.org, v_sources, false);
  perform public.write_audit('growth.proposal_pack', 'fr_opportunity:' || p_call, null,
    jsonb_build_object('letter', v_letter, 'proposal', v_proposal), null);
  return jsonb_build_object('letter', v_letter, 'proposal', v_proposal);
end
$$;
revoke all on function public.ge_proposal_pack(uuid) from public, anon;
grant execute on function public.ge_proposal_pack(uuid) to authenticated;
