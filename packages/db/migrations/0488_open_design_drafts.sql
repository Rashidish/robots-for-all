-- Open designs OD-a3c (docs/specs/open-designs.md OD-14, acceptance 6; private): AI drafting of
-- an adaptation, behind the legal switch open_designs_ai (migration 0485, off until the lawyer
-- signs off). Only after a person accepts the find (migration 0487): a content editor or owner
-- describes the original (what it is, how it moves, its materials and board: no names, no links)
-- and picks the phase and grades; the helper service (ADR-0018, the only holder of AI keys) takes
-- waiting requests every five minutes, asks for a draft in our lesson format rebuilt to our rules,
-- checks its words with the same safety check as foundation drafts, and records it here with its
-- cost. The draft fills the lesson the editor starts, marked AI-generated and in review: a person
-- reviews and build-tests it before it is published (CLAUDE.md §8).
-- No AI call while the switch is off (acceptance 6): asking is refused, and the helper's take
-- gives back nothing, closing any waiting request as switched off. A monthly cap (20 to start,
-- set by an owner) and the helper's platform budget apply.

create table public.open_design_settings (
  id int primary key default 1 check (id = 1),
  draft_month_cap smallint not null default 20 check (draft_month_cap between 0 and 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.open_design_settings (id) values (1);
alter table public.open_design_settings enable row level security;
revoke all on public.open_design_settings from public, anon, authenticated;

create table public.open_design_drafts (
  id uuid primary key default gen_random_uuid(),
  find_id uuid not null references public.open_design_finds (id) on delete cascade,
  asked_by uuid references auth.users (id) on delete set null default auth.uid(),
  phase smallint not null check (phase between 1 and 3),
  grades smallint[] not null check (cardinality(grades) between 1 and 4),
  about text not null check (char_length(about) between 10 and 800),
  status text not null default 'waiting' check (status in ('waiting', 'taken', 'done', 'failed')),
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
create index open_design_drafts_find on public.open_design_drafts (find_id, created_at desc);
create index open_design_drafts_waiting on public.open_design_drafts (created_at)
  where status in ('waiting', 'taken');
alter table public.open_design_drafts enable row level security;
revoke all on public.open_design_drafts from public, anon, authenticated;

/** The cap, this month's drafts and their cost, and whether the switch is on (back office). */
create function public.od_drafting_status(out switch_on boolean, out month_cap int,
  out month int, out month_cents int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  switch_on := public.legal_switch_on('open_designs_ai');
  select s.draft_month_cap into month_cap from public.open_design_settings s where s.id = 1;
  select count(*)::int, coalesce(sum(d.cost_cents), 0)::int into month, month_cents
    from public.open_design_drafts d
   where d.created_at >= date_trunc('month', now())
     and coalesce(d.failure, '') <> 'switched_off';
end
$$;

/** An owner sets the monthly cap (audited). */
create function public.od_set_draft_cap(p_cap int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets the cap' using errcode = '42501';
  end if;
  if p_cap is null or p_cap not between 0 and 200 then
    raise exception 'the cap is 0 to 200 drafts a month' using errcode = '22023';
  end if;
  update public.open_design_settings set draft_month_cap = p_cap, updated_at = now(),
    updated_by = auth.uid() where id = 1;
  perform public.write_audit('opendesigns.draft_cap', 'open_design_settings', null,
    jsonb_build_object('cap', p_cap), null);
end
$$;

/** Ask for a draft of an accepted find (OD-14): the switch on, within the cap, one at a time. */
create function public.od_draft_ask(p_find uuid, p_phase int, p_grades int[], p_about text)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  s record;
begin
  perform public.od_register_require();
  if not public.legal_switch_on('open_designs_ai') then
    raise exception 'AI drafting of open designs is switched off' using errcode = '42501';
  end if;
  if not exists (select 1 from public.open_design_finds f where f.id = p_find
                  and f.status = 'accepted') then
    raise exception 'only an accepted find can be drafted' using errcode = '22023';
  end if;
  if p_grades is null or cardinality(p_grades) = 0
     or exists (select 1 from unnest(p_grades) g where g < 1 or g > 12) then
    raise exception 'grades are 1 to 12' using errcode = '22023';
  end if;
  if exists (select 1 from public.open_design_drafts d where d.find_id = p_find
              and d.status in ('waiting', 'taken')) then
    raise exception 'a draft of this design is already on its way' using errcode = 'P0001';
  end if;
  select * into s from public.od_drafting_status();
  if s.month >= s.month_cap then
    raise exception 'this month''s AI drafts are used up' using errcode = 'P0001';
  end if;
  insert into public.open_design_drafts (find_id, phase, grades, about)
    values (p_find, p_phase, p_grades, btrim(p_about))
    returning id into v_id;
  -- The audit keeps that a draft was asked for, not its words.
  perform public.write_audit('opendesigns.draft_asked', 'open_design_find:' || p_find, null,
    jsonb_build_object('draft', v_id, 'phase', p_phase), null);
  return v_id;
end
$$;

/** The latest drafts, for the register screen (only while the switch is on). */
create function public.od_drafts() returns table (id uuid, find_id uuid, phase smallint,
  grades smallint[], status text, failure text, draft jsonb, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  if not public.legal_switch_on('open_designs_ai') then
    return;
  end if;
  return query
    select d.id, d.find_id, d.phase, d.grades, d.status, d.failure, d.draft, d.created_at
      from public.open_design_drafts d
     order by d.created_at desc
     limit 100;
end
$$;

/**
 * The helper takes waiting requests: the original's title (no maker, no link), what it is, the
 * phase and grades. While the switch is off it gives back nothing and closes every waiting
 * request as switched off, so no AI call is made (acceptance 6).
 */
create function public.od_draft_take(p_limit int default 2)
returns table (id uuid, title text, about text, phase smallint, grades smallint[])
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('open_designs_ai') then
    update public.open_design_drafts d
       set status = 'failed', failure = 'switched_off', finished_at = now()
     where d.status in ('waiting', 'taken');
    return;
  end if;
  return query
    with picked as (
      select d.id from public.open_design_drafts d
       where d.status = 'waiting'
          or (d.status = 'taken' and d.taken_at < now() - interval '15 minutes')
       order by d.created_at
       limit greatest(1, least(coalesce(p_limit, 2), 5))
       for update skip locked
    )
    update public.open_design_drafts d set status = 'taken', taken_at = now()
      from picked, public.open_design_finds f
     where d.id = picked.id and f.id = d.find_id
    returning d.id, f.title, d.about, d.phase, d.grades;
end
$$;

/** The helper records the draft ({front, body}) or why there is none, and what it cost. */
create function public.od_draft_record(p_id uuid, p_draft jsonb, p_failure text,
  p_cost_cents int, p_model text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.open_design_drafts;
begin
  select * into v from public.open_design_drafts where id = p_id for update;
  if v.id is null or v.status <> 'taken' then return; end if;
  if p_draft is not null and (jsonb_typeof(p_draft -> 'front') is distinct from 'object'
      or jsonb_typeof(p_draft -> 'body') is distinct from 'string'
      or length(p_draft ->> 'body') > 60000 or length(p_draft::text) > 100000) then
    p_draft := null;
    p_failure := 'error';
  end if;
  if p_draft is null and coalesce(p_failure, '') not in ('refused', 'unsafe', 'error') then
    p_failure := 'error';
  end if;
  update public.open_design_drafts
     set status = case when p_draft is null then 'failed' else 'done' end,
         failure = case when p_draft is null then p_failure end,
         draft = p_draft, model = p_model, cost_cents = greatest(coalesce(p_cost_cents, 0), 0),
         finished_at = now()
   where id = p_id;
end
$$;

revoke all on function public.od_drafting_status(), public.od_set_draft_cap(int),
  public.od_draft_ask(uuid, int, int[], text), public.od_drafts(), public.od_draft_take(int),
  public.od_draft_record(uuid, jsonb, text, int, text) from public, anon;
grant execute on function public.od_drafting_status(), public.od_set_draft_cap(int),
  public.od_draft_ask(uuid, int, int[], text), public.od_drafts() to authenticated;
revoke all on function public.od_draft_take(int),
  public.od_draft_record(uuid, jsonb, text, int, text) from authenticated;
grant execute on function public.od_draft_take(int),
  public.od_draft_record(uuid, jsonb, text, int, text) to service_role;
