-- Event builder EV-h part 3 (docs/specs/event-builder.md EV-36, EV-38): the scan unlocks the role
-- for the day, live attendance, and arrivals counted for impact reporting.
--
-- EV-36: an organiser can turn on "the pass unlocks roles" for an event. Then a judge, referee or
-- inspector can work only while checked in today by their staff pass (arrived, and not scanned out
-- since). The check-in desk role (scorekeeper) is never locked, so the desk can open the day;
-- organisers aren't locked either.
-- EV-38: the organiser's live attendance from the passes: by team and staff role, on site now,
-- arrived today, not yet arrived, arrivals per hour and passes used twice.
-- Impact reporting: each arrival (not a second one) adds the people who came to the day's
-- `event_arrivals` count in stats_daily: team members ticked present (or the guest team's number)
-- or one for a staff pass, split by pass kind and how it was scanned. No names, no event, no
-- device; the report builder's minimum group of 10 applies.

alter table public.competitions
  add column passes_unlock boolean not null default false;

/** Is this adult on site at the event today (arrived by their staff pass, not checked out)? */
create function public.on_site(p_id uuid, p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not c.passes_unlock
      or coalesce((select s.direction = 'in'
                     from public.event_pass_scans s
                     join public.event_passes p on p.id = s.pass_id
                    where p.competition_id = p_id and p.user_id = p_user
                      and s.day = public.venue_day(now())
                    order by s.at desc limit 1), false)
    from public.competitions c where c.id = p_id
$$;

/**
 * May the signed-in adult act in this role here? Organisers and competition managers (official
 * events) may; a volunteer needs the role and its training.
 */
create or replace function public.volunteer_may(p_id uuid, p_role text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_adult() is null
      or public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
      or exists (select 1 from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult()
                    and p_role = any (j.roles)
                    and public.has_volunteer_training(j.user_id, p_role)
                    and (p_role = 'scorekeeper' or public.on_site(p_id, j.user_id)))
$$;

/** The organiser turns "the pass unlocks roles" on or off (EV-36). Audited. */
create function public.set_passes_unlock(p_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets this' using errcode = '42501';
  end if;
  update public.competitions set passes_unlock = p_on where id = p_id;
  perform public.write_audit('passes.unlock', 'competition:' || p_id, null,
    jsonb_build_object('on', p_on), null);
end
$$;

/**
 * The signed-in adult's pass state at an event: whether passes unlock roles there and whether
 * they are on site, so a role's screen can say "scan your pass at the desk first".
 */
create function public.my_pass_state(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('unlock', c.passes_unlock,
           'here', public.on_site(p_id, public.current_adult()))
    from public.competitions c
   where c.id = p_id and public.current_adult() is not null
$$;

/** Records one arrival or leaving (0281), now counting arrivals for impact reporting. */
create or replace function public.record_pass_scan(p_pass uuid, p_at timestamptz,
  p_direction text, p_method text, p_present uuid[], p_present_count int) returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_passes;
  v_day date := public.venue_day(p_at);
  v_flag boolean;
  v_people int;
begin
  select * into p from public.event_passes where id = p_pass;
  v_flag := p_direction = 'in' and exists (
    select 1 from public.event_pass_scans s
     where s.pass_id = p_pass and s.direction = 'in' and s.day = v_day);
  insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method,
    by_user, present, present_count, flagged)
  values (p_pass, p.competition_id, v_day, p_at, p_direction, p_method, public.current_adult(),
    p_present, p_present_count, v_flag);
  if p_direction = 'in' and not v_flag then
    v_people := case when p.kind = 'staff' then 1
                     else coalesce(cardinality(p_present), p_present_count,
                                   (select count(*)::int from public.competition_team_members m
                                     where m.team_id = p.team_id), 0) end;
    if v_people > 0 then
      insert into public.stats_daily as s (day, measure, item, kind, value)
      values (v_day, 'event_arrivals', p.kind, p_method, v_people)
      on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
    end if;
  end if;
  return v_flag;
end
$$;

/**
 * Live attendance for the organiser (EV-38), from the passes: per team and per staff role, how
 * many passes, on site now, arrived today and not yet; arrivals per hour today; passes used twice.
 */
create function public.event_attendance(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_today date := public.venue_day(now());
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sees attendance' using errcode = '42501';
  end if;
  return (
    with passes as (
      select p.id, case when p.kind = 'team' then 'team'
                        when j.user_id is null then 'organiser'
                        else j.roles[1] end as grp
        from public.event_passes p
        left join public.competition_judges j
          on j.competition_id = p.competition_id and j.user_id = p.user_id
       where p.competition_id = p_id and p.cancelled_at is null
    ), last as (
      select distinct on (s.pass_id) s.pass_id, s.direction
        from public.event_pass_scans s
       where s.competition_id = p_id and s.day = v_today
       order by s.pass_id, s.at desc
    ), arrived as (
      select s.pass_id, min(s.at) as at
        from public.event_pass_scans s
       where s.competition_id = p_id and s.day = v_today and s.direction = 'in'
       group by s.pass_id
    )
    select jsonb_build_object(
      'groups', coalesce((select jsonb_agg(g order by g ->> 'group') from (
        select jsonb_build_object('group', x.grp, 'passes', count(*),
                 'here', count(*) filter (where l.direction = 'in'),
                 'arrived', count(a.pass_id),
                 'not_yet', count(*) filter (where a.pass_id is null)) as g
          from passes x
          left join last l on l.pass_id = x.id
          left join arrived a on a.pass_id = x.id
         group by x.grp) q), '[]'::jsonb),
      'hours', coalesce((select jsonb_agg(jsonb_build_object('hour', h, 'n', n) order by h) from (
        select extract(hour from a.at at time zone 'Africa/Johannesburg')::int as h, count(*) as n
          from arrived a group by 1) q), '[]'::jsonb),
      'flagged', (select count(*) from public.event_pass_scans s
                   where s.competition_id = p_id and s.day = v_today and s.flagged),
      'unlock', (select passes_unlock from public.competitions where id = p_id))
  );
end
$$;

revoke all on function public.on_site(uuid, uuid), public.set_passes_unlock(uuid, boolean),
  public.my_pass_state(uuid), public.event_attendance(uuid) from public, anon;
grant execute on function public.set_passes_unlock(uuid, boolean), public.my_pass_state(uuid),
  public.event_attendance(uuid) to authenticated;
