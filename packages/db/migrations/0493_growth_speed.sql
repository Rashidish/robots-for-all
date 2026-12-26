-- Growth engine GE-d (docs/specs/growth-engine.md GE-11, GE-12, GE-14; private): speed to value.
-- For each school, club and foundation, the days from being set up to its first lesson and to the
-- first impact report sent to it; medians for internal reports (public only over 10 or more
-- organisations); nudges for our own team when one is late; and the back-office growth view.
--
-- Owner decisions (2026-12-26):
--  * The first lesson is the earliest of an answer-sheet record by a learner in one of its classes
--    (after they joined it), a "taught on paper" mark in one of its classes, or a signed-in "I
--    taught this to N learners" count by one of its staff. Anonymous counts can't be tied to an
--    organisation and don't count.
--  * A report is sent when a person records it (ge_reports_sent: by hand, or from a printed or
--    exported report for a scope), or when a foundation's monthly report mail went out.
--  * Nudges go to our own team in the growth view, never to the organisation (no automatic
--    messages to it, GE-12). A person marks a nudge as helped.

-- --- Reports sent (GE-11) -------------------------------------------------------------------------

create table public.ge_reports_sent (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  sent_on date not null,
  how text not null check (how in ('by_hand', 'printed', 'exported')),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index ge_reports_sent_org on public.ge_reports_sent (organisation_id, sent_on);
alter table public.ge_reports_sent enable row level security;
revoke all on public.ge_reports_sent from public, anon, authenticated;

/** Who may record a report sent: the growth roles and the reports role (internal). */
create function public.ge_can_record_report() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.ge_can('any') or public.has_role('reports')
$$;
revoke all on function public.ge_can_record_report() from public, anon, authenticated;

/** Record an impact report sent to one organisation on a day (today by default). */
create function public.ge_report_sent(p_org uuid, p_how text default 'by_hand',
  p_on date default current_date) returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_set date;
  v_id bigint;
begin
  if not public.ge_can_record_report() then
    raise exception 'recording a report needs the owner, fundraising, communications or reports role'
      using errcode = '42501';
  end if;
  if p_how is null or p_how not in ('by_hand', 'printed', 'exported') then
    raise exception 'how must be by_hand, printed or exported' using errcode = '22023';
  end if;
  select o.created_at::date into v_set from public.organisations o where o.id = p_org;
  if v_set is null then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  if p_on is null or p_on > current_date or p_on < v_set then
    raise exception 'the day must be between the day it was set up and today' using errcode = '22023';
  end if;
  insert into public.ge_reports_sent (organisation_id, sent_on, how, recorded_by)
  values (p_org, p_on, p_how, auth.uid())
  returning id into v_id;
  perform public.write_audit('growth.report_sent', 'organisation:' || p_org, null,
    jsonb_build_object('sent_on', p_on, 'how', p_how), null);
  return v_id;
end
$$;
revoke all on function public.ge_report_sent(uuid, text, date) from public, anon;
grant execute on function public.ge_report_sent(uuid, text, date) to authenticated;

/** Record a printed or exported report as sent to every organisation in a report scope. */
create function public.ge_report_sent_scope(p_scope uuid, p_how text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_orgs uuid[];
  v_org uuid;
  v_n int := 0;
begin
  if not public.ge_can_record_report() then
    raise exception 'recording a report needs the owner, fundraising, communications or reports role'
      using errcode = '42501';
  end if;
  if p_how is null or p_how not in ('printed', 'exported') then
    raise exception 'how must be printed or exported' using errcode = '22023';
  end if;
  select s.organisation_ids into v_orgs from public.report_scopes s where s.id = p_scope;
  if v_orgs is null then
    raise exception 'no such scope' using errcode = 'P0002';
  end if;
  foreach v_org in array v_orgs loop
    if exists (select 1 from public.organisations o where o.id = v_org)
       and not exists (select 1 from public.ge_reports_sent r
                        where r.organisation_id = v_org and r.sent_on = current_date) then
      perform public.ge_report_sent(v_org, p_how, current_date);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end
$$;
revoke all on function public.ge_report_sent_scope(uuid, text) from public, anon;
grant execute on function public.ge_report_sent_scope(uuid, text) to authenticated;

-- --- The two measures (GE-11) ---------------------------------------------------------------------

/** Each organisation's first lesson (internal; the owner's three sources, 2026-12-26). */
create function public.ge_first_lessons() returns table (organisation_id uuid, first_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select x.org, min(x.at)
    from (
      select c.organisation_id, s.recorded_at
        from public.sheet_records s
        join public.class_learners cl on cl.learner_id = s.learner_id
        join public.classes c on c.id = cl.class_id
       where s.recorded_at >= cl.joined_at
      union all
      select c.organisation_id, t.marked_at
        from public.taught_on_paper t
        join public.classes c on c.id = t.class_id
      union all
      select st.organisation_id, t.recorded_on::timestamptz
        from public.taught_counts t
        join public.organisation_staff st on st.user_id = t.adult_id
       where t.signed_in
    ) x (org, at)
   group by x.org
$$;
revoke all on function public.ge_first_lessons() from public, anon, authenticated;

/** Each organisation's first report sent (internal): recorded, or a foundation's monthly mail. */
create function public.ge_first_reports() returns table (organisation_id uuid, first_on date)
language sql stable security definer
set search_path = ''
as $$
  select x.org, min(x.on_day)
    from (
      select r.organisation_id, r.sent_on from public.ge_reports_sent r
      union all
      select f.organisation_id, m.sent_at::date
        from public.foundation_report_mails m
        join public.foundation_monthly_reports f on f.id = m.report_id
       where m.sent_at is not null
    ) x (org, on_day)
   group by x.org
$$;
revoke all on function public.ge_first_reports() from public, anon, authenticated;

-- --- Nudges for our own team (GE-12) -------------------------------------------------------------

create table public.ge_nudges_helped (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('lesson', 'report')),
  helped_by uuid references auth.users (id) on delete set null,
  helped_at timestamptz not null default now(),
  primary key (organisation_id, kind)
);
alter table public.ge_nudges_helped enable row level security;
revoke all on public.ge_nudges_helped from public, anon, authenticated;

/**
 * Every school, club and foundation with its two measures, newest first (internal). A lesson is
 * late after 1 day without one, a report after 30 days; a nudge is open while it is late and no
 * one has marked it helped.
 */
create function public.ge_speed_rows() returns table (
  id uuid, name text, kind text, set_up date, first_lesson date, first_report date,
  days_to_lesson int, days_to_report int, lesson_late boolean, report_late boolean,
  lesson_nudge boolean, report_nudge boolean)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.kind::text, o.created_at::date,
         l.first_at::date, r.first_on,
         case when l.first_at is not null
              then greatest(0, l.first_at::date - o.created_at::date) end,
         case when r.first_on is not null then greatest(0, r.first_on - o.created_at::date) end,
         l.first_at is null and now() > o.created_at + interval '1 day',
         r.first_on is null and now() > o.created_at + interval '30 days',
         l.first_at is null and now() > o.created_at + interval '1 day'
           and not exists (select 1 from public.ge_nudges_helped h
                            where h.organisation_id = o.id and h.kind = 'lesson'),
         r.first_on is null and now() > o.created_at + interval '30 days'
           and not exists (select 1 from public.ge_nudges_helped h
                            where h.organisation_id = o.id and h.kind = 'report')
    from public.organisations o
    left join public.ge_first_lessons() l on l.organisation_id = o.id
    left join public.ge_first_reports() r on r.organisation_id = o.id
   where o.kind::text in ('school', 'club', 'foundation')
$$;
revoke all on function public.ge_speed_rows() from public, anon, authenticated;

/** The medians over the organisations measured; public_ok only with 10 or more (GE-11). */
create function public.ge_speed_medians() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'lesson', jsonb_build_object(
      'organisations', count(s.days_to_lesson),
      'median_days', percentile_cont(0.5) within group (order by s.days_to_lesson),
      'public_ok', count(s.days_to_lesson) >= 10),
    'report', jsonb_build_object(
      'organisations', count(s.days_to_report),
      'median_days', percentile_cont(0.5) within group (order by s.days_to_report),
      'public_ok', count(s.days_to_report) >= 10))
    from public.ge_speed_rows() s
$$;
revoke all on function public.ge_speed_medians() from public, anon, authenticated;

/** The two measures for the back office: every organisation (at most 500), medians and nudges. */
create function public.ge_speed() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return jsonb_build_object(
    'medians', public.ge_speed_medians(),
    'organisations', coalesce((select jsonb_agg(to_jsonb(s) order by s.set_up desc, s.name)
       from (select * from public.ge_speed_rows() order by set_up desc, name limit 500) s),
       '[]'::jsonb),
    'nudges', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name,
        'kind', n.kind, 'set_up', n.set_up, 'needs', n.needs) order by n.set_up, n.needs)
       from (select s.id, s.name, s.kind, s.set_up, 'lesson' as needs
               from public.ge_speed_rows() s where s.lesson_nudge
             union all
             select s.id, s.name, s.kind, s.set_up, 'report'
               from public.ge_speed_rows() s where s.report_nudge) n), '[]'::jsonb));
end
$$;
revoke all on function public.ge_speed() from public, anon;
grant execute on function public.ge_speed() to authenticated;

/**
 * The medians only, for internal reports and (once 10 or more organisations are measured) the
 * public impact snapshot: a median is null until public_ok, so a public page never shows fewer.
 */
create function public.ge_speed_public() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.ge_can_record_report() then
    raise exception 'the speed medians need the owner, fundraising, communications or reports role'
      using errcode = '42501';
  end if;
  return (select jsonb_build_object(
    'lesson_median_days', case when (m -> 'lesson' ->> 'public_ok')::boolean
                               then m -> 'lesson' -> 'median_days' end,
    'report_median_days', case when (m -> 'report' ->> 'public_ok')::boolean
                               then m -> 'report' -> 'median_days' end)
    from public.ge_speed_medians() m);
end
$$;
revoke all on function public.ge_speed_public() from public, anon;
grant execute on function public.ge_speed_public() to authenticated;

/** A person on our team has helped an organisation that was late (GE-12). */
create function public.ge_nudge_helped(p_org uuid, p_kind text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  if p_kind is null or p_kind not in ('lesson', 'report') then
    raise exception 'kind must be lesson or report' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org) then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  insert into public.ge_nudges_helped (organisation_id, kind, helped_by)
  values (p_org, p_kind, auth.uid())
  on conflict (organisation_id, kind) do update
    set helped_by = excluded.helped_by, helped_at = now();
  perform public.write_audit('growth.nudge_helped', 'organisation:' || p_org, null,
    jsonb_build_object('kind', p_kind), null);
end
$$;
revoke all on function public.ge_nudge_helped(uuid, text) from public, anon;
grant execute on function public.ge_nudge_helped(uuid, text) to authenticated;

-- --- The growth view (GE-14) ----------------------------------------------------------------------

/**
 * Counts for the growth view: pilots by kind (by stage once the pilot tracker, GE-c, adds stages),
 * open funding calls, drafts waiting for approval, issues sent, this month's AI drafting spend
 * against the cap, the two speed measures and the open nudges.
 */
create function public.ge_growth_view() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now())::date;
begin
  perform public.ge_require('any');
  return jsonb_build_object(
    'pilots', coalesce((select jsonb_object_agg(k.kind, k.n)
       from (select p.kind, count(*) as n from public.pilot_interest p group by p.kind) k),
       '{}'::jsonb),
    'open_calls', (select count(*) from public.fr_opportunities c
                    where c.status = 'open' and (c.deadline is null or c.deadline >= current_date)),
    'drafts_waiting', (select count(*) from public.ge_drafts d where d.status = 'draft'),
    'issues_sent', jsonb_build_object(
      'this_year', (select count(*) from public.newsletter_issues i
                     where i.status = 'published'
                       and i.published_at >= date_trunc('year', now())),
      'all', (select count(*) from public.newsletter_issues i where i.status = 'published')),
    'ai_spend', jsonb_build_object(
      'spend_cents', coalesce((select m.spend_cents from public.ge_month m where m.month = v_month), 0),
      'cap_cents', (select s.month_cap_cents from public.ge_settings s where s.id = 1)),
    'speed', public.ge_speed_medians(),
    'nudges', (select count(*) from public.ge_speed_rows() s where s.lesson_nudge or s.report_nudge));
end
$$;
revoke all on function public.ge_growth_view() from public, anon;
grant execute on function public.ge_growth_view() to authenticated;
