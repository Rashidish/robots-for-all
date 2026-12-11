-- Foundations FO-f (spec docs/specs/foundations.md FO-26 to FO-29): AI drafting of a foundation's
-- own lessons.
--
-- Behind the licence's `ai_drafting` switch (FO-21), off by default, and checked here, not only on
-- the page. A content editor (or the admin) gives an outline: phase, grades, topic, parts, time.
-- The helper service (ADR-0018, the only holder of AI keys) takes waiting outlines every few
-- minutes, asks the AI for a draft in our lesson format and records it here. The outline holds no
-- names: the editor types a topic and parts, and the helper strips anything that looks like
-- personal data before the call. The draft fills the editor; saving it runs the lesson store's
-- checks (FO-16) and marks it AI-generated, and it needs the foundation's own sign-off (FO-17).
--
-- Caps per foundation per day and per month (FO-29), set by an owner in the back office; each
-- draft's cost is kept, shown to the foundation's admin and to us. The helper's monthly budget for
-- the whole platform applies as well.

alter table public.foundation_licences
  add column draft_day_cap smallint not null default 5 check (draft_day_cap between 0 and 100),
  add column draft_month_cap smallint not null default 60
    check (draft_month_cap between 0 and 2000);

create table public.foundation_drafts (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  asked_by uuid not null default auth.uid(),
  phase smallint not null check (phase between 1 and 3),
  grades smallint[] not null check (cardinality(grades) between 1 and 4),
  topic text not null check (length(topic) between 3 and 200),
  parts text not null default '' check (length(parts) <= 500),
  minutes smallint not null check (minutes between 15 and 180),
  status text not null default 'waiting' check (status in ('waiting', 'taken', 'done', 'failed')),
  -- Why it failed: the AI refused, the draft broke a safety rule, or it couldn't be made.
  failure text check (failure in ('refused', 'unsafe', 'error', 'switched_off')),
  draft jsonb,
  model text,
  cost_cents int not null default 0 check (cost_cents >= 0),
  created_at timestamptz not null default now(),
  taken_at timestamptz,
  finished_at timestamptz,
  check ((status = 'done') = (draft is not null)),
  check ((status = 'failed') = (failure is not null))
);
create index foundation_drafts_org on public.foundation_drafts (organisation_id, created_at desc);
create index foundation_drafts_waiting on public.foundation_drafts (created_at)
  where status in ('waiting', 'taken');
alter table public.foundation_drafts enable row level security;
revoke all on public.foundation_drafts from public, anon, authenticated;

/** Drafts asked for today and this month, and their cost this month (FO-29). */
create function public.foundation_draft_counts(p_org uuid,
  out today int, out month int, out month_cents int)
language sql stable security definer
set search_path = ''
as $$
  select count(*) filter (where d.created_at >= date_trunc('day', now()))::int,
         count(*)::int,
         coalesce(sum(d.cost_cents), 0)::int
    from public.foundation_drafts d
   where d.organisation_id = p_org
     and d.created_at >= date_trunc('month', now())
     and coalesce(d.failure, '') <> 'switched_off'
$$;

/** Ask for a draft (FO-27): editors and the admin, with the switch on and within the caps. */
create function public.ask_foundation_draft(p_org uuid, p_phase int, p_grades int[],
  p_topic text, p_parts text, p_minutes int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_caps record;
  v_used record;
begin
  perform public.foundation_editor_check(p_org);
  if not public.foundation_switch_on(p_org, 'ai_drafting') then
    raise exception 'AI drafting isn''t part of your licence' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(p_grades) g where g < 1 or g > 12) then
    raise exception 'grades are 1 to 12' using errcode = '22023';
  end if;
  select l.draft_day_cap, l.draft_month_cap into v_caps
    from public.foundation_licences l where l.organisation_id = p_org;
  select * into v_used from public.foundation_draft_counts(p_org);
  if v_used.today >= v_caps.draft_day_cap then
    raise exception 'today''s AI drafts are used up; try again tomorrow' using errcode = 'P0001';
  end if;
  if v_used.month >= v_caps.draft_month_cap then
    raise exception 'this month''s AI drafts are used up' using errcode = 'P0001';
  end if;
  insert into public.foundation_drafts (organisation_id, phase, grades, topic, parts, minutes)
    values (p_org, p_phase, p_grades, btrim(p_topic), btrim(coalesce(p_parts, '')), p_minutes)
    returning id into v_id;
  -- The audit keeps that a draft was asked for, not its words.
  perform public.write_audit('foundation.draft_asked', 'foundation:' || p_org, null,
    jsonb_build_object('draft', v_id, 'phase', p_phase), null);
  return v_id;
end $$;

/** The foundation's latest drafts, for its editors (the console's "AI drafts" list). */
create function public.my_foundation_drafts(p_org uuid)
returns table (id uuid, phase smallint, grades smallint[], topic text, status text,
  failure text, draft jsonb, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_editor_check(p_org);
  if not public.foundation_switch_on(p_org, 'ai_drafting') then
    return;
  end if;
  return query
    select d.id, d.phase, d.grades, d.topic, d.status, d.failure, d.draft, d.created_at
      from public.foundation_drafts d
     where d.organisation_id = p_org
     order by d.created_at desc
     limit 20;
end $$;

/** Usage against the caps, and cost (FO-29): the foundation's admin and editors. */
create function public.foundation_drafting_usage(p_org uuid)
returns table (day_cap smallint, month_cap smallint, today int, month int, month_cents int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_editor_check(p_org);
  return query
    select l.draft_day_cap, l.draft_month_cap, c.today, c.month, c.month_cents
      from public.foundation_licences l, public.foundation_draft_counts(p_org) c
     where l.organisation_id = p_org;
end $$;

/** An owner sets a foundation's caps (FO-29). The licence must be recorded first. */
create function public.set_foundation_drafting_caps(p_org uuid, p_day int, p_month int)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets AI drafting caps' using errcode = '42501';
  end if;
  select jsonb_build_object('day', draft_day_cap, 'month', draft_month_cap) into v_before
    from public.foundation_licences where organisation_id = p_org;
  if v_before is null then
    raise exception 'record the licence first' using errcode = 'P0001';
  end if;
  if p_day is null or p_month is null or p_day < 0 or p_day > 100 or p_month < 0
     or p_month > 2000 or p_day > p_month then
    raise exception 'caps: 0 to 100 a day, 0 to 2000 a month, no more a day than a month'
      using errcode = '22023';
  end if;
  update public.foundation_licences
     set draft_day_cap = p_day, draft_month_cap = p_month, updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.drafting_caps', 'foundation:' || p_org, v_before,
    jsonb_build_object('day', p_day, 'month', p_month), null);
end $$;

/** Every foundation's drafting, for the back office (FO-29): owners. */
create function public.foundation_drafting_for_back_office()
returns table (organisation_id uuid, foundation text, ai_drafting boolean, in_force boolean,
  day_cap smallint, month_cap smallint, today int, month int, month_cents int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' AI drafting' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, l.ai_drafting, public.foundation_switch_on(o.id, 'ai_drafting'),
           l.draft_day_cap, l.draft_month_cap, c.today, c.month, c.month_cents
      from public.foundation_licences l
      join public.organisations o on o.id = l.organisation_id
      cross join lateral public.foundation_draft_counts(o.id) c
     order by o.name;
end $$;

/**
 * The helper service takes waiting outlines (a taken one comes back after 15 minutes). An outline
 * whose foundation has since lost the switch, or the foundations legal switch, fails here and is
 * never sent.
 */
create function public.foundation_draft_take(p_limit int default 3)
returns table (id uuid, phase smallint, grades smallint[], topic text, parts text,
  minutes smallint)
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.foundation_drafts d
     set status = 'failed', failure = 'switched_off', finished_at = now()
   where d.status in ('waiting', 'taken')
     and not (public.legal_switch_on('foundations')
              and public.foundation_switch_on(d.organisation_id, 'ai_drafting'));
  return query
    with picked as (
      select d.id from public.foundation_drafts d
       where d.status = 'waiting'
          or (d.status = 'taken' and d.taken_at < now() - interval '15 minutes')
       order by d.created_at
       limit greatest(1, least(coalesce(p_limit, 3), 10))
       for update skip locked
    )
    update public.foundation_drafts d set status = 'taken', taken_at = now()
      from picked where d.id = picked.id
    returning d.id, d.phase, d.grades, d.topic, d.parts, d.minutes;
end $$;

/**
 * The helper records a draft ({front, body}) or why there is none, and what it cost. A draft that
 * isn't that shape, or is too long, is recorded as failed.
 */
create function public.foundation_draft_record(p_id uuid, p_draft jsonb, p_failure text,
  p_cost_cents int, p_model text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_drafts;
begin
  select * into v from public.foundation_drafts where id = p_id for update;
  if v.id is null or v.status <> 'taken' then return; end if;
  if p_draft is not null and (jsonb_typeof(p_draft -> 'front') <> 'object'
      or jsonb_typeof(p_draft -> 'body') <> 'string'
      or length(p_draft ->> 'body') > 60000 or length(p_draft::text) > 100000) then
    p_draft := null;
    p_failure := 'error';
  end if;
  if p_draft is null and coalesce(p_failure, '') not in ('refused', 'unsafe', 'error') then
    p_failure := 'error';
  end if;
  update public.foundation_drafts
     set status = case when p_draft is null then 'failed' else 'done' end,
         failure = case when p_draft is null then p_failure end,
         draft = p_draft, model = p_model, cost_cents = greatest(coalesce(p_cost_cents, 0), 0),
         finished_at = now()
   where id = p_id;
end $$;

revoke all on function public.foundation_draft_counts(uuid),
  public.ask_foundation_draft(uuid, int, int[], text, text, int),
  public.my_foundation_drafts(uuid), public.foundation_drafting_usage(uuid),
  public.set_foundation_drafting_caps(uuid, int, int),
  public.foundation_drafting_for_back_office(), public.foundation_draft_take(int),
  public.foundation_draft_record(uuid, jsonb, text, int, text)
  from public, anon;
revoke all on function public.foundation_draft_counts(uuid) from authenticated;
grant execute on function public.ask_foundation_draft(uuid, int, int[], text, text, int),
  public.my_foundation_drafts(uuid), public.foundation_drafting_usage(uuid),
  public.set_foundation_drafting_caps(uuid, int, int),
  public.foundation_drafting_for_back_office() to authenticated;
revoke all on function public.foundation_draft_take(int),
  public.foundation_draft_record(uuid, jsonb, text, int, text) from authenticated;
grant execute on function public.foundation_draft_take(int),
  public.foundation_draft_record(uuid, jsonb, text, int, text) to service_role;
