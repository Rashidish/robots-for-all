-- Modules MOD-g4bt (docs/specs/modules.md §5.8, AI helper (adults)): rand per organisation per
-- month, a quota on what the helper's answers cost, counted against one organisation.
-- Owner, 2026-12-30: a question counts against the organisation of the page it was asked from;
-- from a home page (or a page of no organisation), the person's first organisation; personal
-- learners and adults with no organisation count only against the platform's month budget.
--   * The page's organisation comes as p_org from the helper service. It is used only if the asker
--     is on its staff (an adult) or in one of its classes (a child); otherwise it is ignored.
--   * An adult's first organisation is the one they joined first; a child's is the organisation of
--     the class they joined first.
--   * Past the organisation's value, helper_take answers 'budget', the same as the platform's
--     month budget: the page already says the helper has reached its limit for the month.
--   * The default is the platform's month budget's own default (R500) and the ceiling the same as
--     its ceiling, so nothing changes until the platform, a kind or the organisation sets a
--     lower value.
--   * Kept: one row per organisation and month with the cents spent. Nothing about the question.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('ai_helper.rand_per_organisation_month', 'ai_helper', null, 'quota', 'cents', 'organisation',
     'month', 'max', 50000, 0, 2147483647, false, array['platform', 'kind', 'organisation'],
     'helper_take (0572)');

create table public.helper_org_month (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  month date not null,
  spend_cents int not null default 0 check (spend_cents >= 0),
  primary key (organisation_id, month)
);
alter table public.helper_org_month enable row level security;
-- No policies: read and written only by helper_take and helper_record below.

/** The organisation a question counts against (MOD-g4bt), or null for the platform only. */
create function public.helper_org_for(p_adult uuid, p_learner uuid, p_org uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    -- The page's organisation, if the asker belongs to it.
    (select p_org where p_org is not null and (
       (p_adult is not null and exists (select 1 from public.organisation_staff s
                                          where s.organisation_id = p_org and s.user_id = p_adult))
       or (p_learner is not null and exists (
             select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
              where cl.learner_id = p_learner and c.organisation_id = p_org)))),
    -- An adult's first organisation: staff rows carry no date, so the earliest of their classes'
    -- organisations, then any organisation they are staff of (in id order, so always the same).
    (select s.organisation_id from public.organisation_staff s
      where p_adult is not null and s.user_id = p_adult
      order by (select min(c.created_at) from public.classes c
                  join public.class_staff cs on cs.class_id = c.id
                 where c.organisation_id = s.organisation_id and cs.user_id = p_adult) nulls last,
               s.organisation_id
      limit 1),
    -- A child's: the organisation of the class they joined first.
    (select c.organisation_id from public.class_learners cl join public.classes c on c.id = cl.class_id
      where p_learner is not null and cl.learner_id = p_learner and c.organisation_id is not null
      order by cl.joined_at, c.id
      limit 1))
$$;
revoke all on function public.helper_org_for(uuid, uuid, uuid) from public, anon, authenticated;

-- The checks before this one keep their body under a new name, called only from helper_take.
alter function public.helper_take(uuid, uuid, boolean) rename to helper_take_minute;
revoke all on function public.helper_take_minute(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;

/**
 * One question (M6 FR-6 to FR-9): the organisation's month budget (MOD-g4bt), then everything
 * before it (migration 0543). Returns the organisation it counts against, for helper_record.
 */
create function public.helper_take(p_adult uuid, p_learner uuid, p_on_lesson boolean,
  p_org uuid default null)
returns table (allowed boolean, reason text, audience text, grade_band text, names text[],
  org uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_month date := date_trunc('month', public.helper_today())::date;
  v_row record;
begin
  if (p_adult is null) <> (p_learner is null) then
    v_org := public.helper_org_for(p_adult, p_learner, p_org);
  end if;
  if v_org is not null
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and coalesce((select m.spend_cents from public.helper_org_month m
                    where m.organisation_id = v_org and m.month = v_month), 0)
         >= public.module_limit_value('ai_helper.rand_per_organisation_month', v_org) then
    return query select false, 'budget'::text,
      case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[], v_org;
    return;
  end if;
  for v_row in select * from public.helper_take_minute(p_adult, p_learner, p_on_lesson) loop
    return query select v_row.allowed, v_row.reason, v_row.audience, v_row.grade_band, v_row.names,
      v_org;
  end loop;
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean, uuid) to service_role;

drop function public.helper_record(uuid, text, boolean, boolean, int);

/** After the answer: a refusal or a blocked answer, and its estimated cost (FR-9, FR-20, FR-21),
 * also counted against the organisation helper_take named (MOD-g4bt). */
create function public.helper_record(p_subject uuid, p_audience text, p_refused boolean,
  p_blocked boolean, p_cost_cents int, p_org uuid default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_month date := date_trunc('month', public.helper_today())::date;
begin
  if p_audience not in ('adult', 'child', 'faq') then
    raise exception 'audience?' using errcode = '22023';
  end if;
  if p_subject is not null and p_refused then
    insert into public.helper_usage as u (subject, day, refused)
      values (p_subject, public.helper_today(), 1)
    on conflict (subject, day) do update set refused = u.refused + 1;
  end if;
  insert into public.helper_month as m (month, spend_cents) values (v_month, greatest(p_cost_cents, 0))
  on conflict (month) do update set spend_cents = m.spend_cents + excluded.spend_cents;
  if p_org is not null and exists (select 1 from public.organisations o where o.id = p_org) then
    insert into public.helper_org_month as m (organisation_id, month, spend_cents)
      values (p_org, v_month, greatest(p_cost_cents, 0))
    on conflict (organisation_id, month) do update set spend_cents = m.spend_cents + excluded.spend_cents;
  end if;
  perform public.helper_count_day(p_audience, 0, case when p_refused then 1 else 0 end,
    case when p_blocked then 1 else 0 end, 0, 0);
end
$$;
revoke all on function public.helper_record(uuid, text, boolean, boolean, int, uuid)
  from public, anon, authenticated;
grant execute on function public.helper_record(uuid, text, boolean, boolean, int, uuid)
  to service_role;
