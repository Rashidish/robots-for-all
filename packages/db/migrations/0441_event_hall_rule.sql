-- Event builder EV-SF, sixth part (EV-SF-f; docs/specs/event-builder.md EV-86, EV-92; owner
-- 2026-12-23): the judging-hall rule, a shopping-list block with its own module (EV-50) and price
-- item (EV-47; free until the owner sets a price, never priced on our own or class events, EV-48).
--
-- EV-92: the organiser marks judging times as "learners and judges only", for one hall of the
--   table plan (migration 0440) or for every hall. During those times:
--   * team passes (held by the team's teachers and coaches) let the learners in; the pass says
--     the adults wait outside;
--   * staff passes of the organiser and judges go in; other volunteers' passes and tickets
--     (teachers, parents and visitors) show the hall closed, and check-in at that hall is
--     refused for them;
--   * the desk names the hall it stands at; hall_scans(id, hall, scans) refuses the closed
--     passes there (reason 'hall_closed') and sends the rest on to record_pass_scans (0281).
--     Self check-in (EV-34) knows no hall, so it refuses those passes while any hall is closed.
-- Threat notes:
--   * Only the organiser sets the times, while the exhibition and hall rule modules are on;
--     every change is audited. Times hold no personal data, so anyone who may see the event
--     sees them (the desk caches them for offline checks, EV-37), and the database checks the
--     rule again when scans arrive.
--   * Nothing new is kept about anyone: a refused scan is not stored.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_hall_rule', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_hall_rule', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_hall_rule');
insert into public.event_services (id, kind, module)
values ('hall_rule', 'block', 'event_hall_rule');

create table public.event_hall_closures (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  -- null: every hall.
  hall_id uuid references public.event_halls (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours')
);
create index event_hall_closures_competition on public.event_hall_closures (competition_id);
alter table public.event_hall_closures enable row level security;
revoke all on public.event_hall_closures from public, anon, authenticated;

/** Both the exhibition and the hall rule are on for this event. */
create function public.hall_rule_on(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_module_on(p_comp, 'event_exhibition')
     and public.event_module_on(p_comp, 'event_hall_rule')
$$;

/**
 * Replaces the event's judging times with p_times ([{hall (a hall id, or null for every hall),
 * starts_at, ends_at}], at most 20, each at most 12 hours). Audited.
 */
create function public.save_hall_closures(p_comp uuid, p_times jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_times jsonb := coalesce(p_times, '[]'::jsonb);
  v_hall uuid;
  v_from timestamptz;
  v_to timestamptz;
  x jsonb;
begin
  perform public.exhibition_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_hall_rule') then
    raise exception 'event hall rule is switched off for this event' using errcode = '42501';
  end if;
  if jsonb_typeof(v_times) <> 'array' or jsonb_array_length(v_times) > 20 then
    raise exception 'at most 20 judging times' using errcode = '22023';
  end if;
  delete from public.event_hall_closures where competition_id = p_comp;
  for x in select value from jsonb_array_elements(v_times) loop
    v_hall := nullif(x ->> 'hall', '')::uuid;
    if v_hall is not null and not exists (
         select 1 from public.event_halls h where h.id = v_hall and h.competition_id = p_comp) then
      raise exception 'no such hall' using errcode = '22023';
    end if;
    begin
      v_from := (x ->> 'starts_at')::timestamptz;
      v_to := (x ->> 'ends_at')::timestamptz;
    exception when others then
      v_from := null;
    end;
    if v_from is null or v_to is null or v_to <= v_from
       or v_to > v_from + interval '12 hours' then
      raise exception 'a judging time ends after it starts, within 12 hours'
        using errcode = '22023';
    end if;
    insert into public.event_hall_closures (competition_id, hall_id, starts_at, ends_at)
    values (p_comp, v_hall, v_from, v_to);
  end loop;
  perform public.write_audit('events.hall_rule', 'competition:' || p_comp, null,
    jsonb_build_object('times', jsonb_array_length(v_times)), null);
end
$$;

/**
 * The event's judging times (EV-92) for anyone who may see the event: [{id, hall, hall_name,
 * starts_at, ends_at}] in time order, hall null for every hall. Null when the rule is off.
 */
create function public.hall_closures(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when not public.can_see_competition(p_comp) or not public.hall_rule_on(p_comp)
              then null
         else coalesce((select jsonb_agg(jsonb_build_object(
                'id', c.id, 'hall', c.hall_id, 'hall_name', h.name,
                'starts_at', c.starts_at, 'ends_at', c.ends_at)
                order by c.starts_at, h.position nulls first)
                from public.event_hall_closures c
                left join public.event_halls h on h.id = c.hall_id
               where c.competition_id = p_comp), '[]') end
$$;

/** May this pass go into a hall that is learners and judges only? */
create function public.pass_through_closed_hall(p public.event_passes) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case p.kind
    when 'team' then true
    when 'staff' then coalesce((select 'judge' = any (j.roles) from public.competition_judges j
                                 where j.competition_id = p.competition_id
                                   and j.user_id = p.user_id), true)
    else false end
$$;

/** Is the hall (null: wherever the pass is, any hall) closed to this pass at p_at? */
create function public.hall_closed_to(p_pass uuid, p_hall uuid, p_at timestamptz)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.event_passes p
      join public.event_hall_closures c on c.competition_id = p.competition_id
     where p.id = p_pass
       and public.hall_rule_on(p.competition_id)
       and not public.pass_through_closed_hall(p)
       and p_at >= c.starts_at and p_at < c.ends_at
       and (p_hall is null or c.hall_id is null or c.hall_id = p_hall))
$$;

/**
 * The desk at a hall sends its scans (EV-92): as record_pass_scans (0281), but a scan in at a
 * closed hall by a pass that may not go in is refused with reason 'hall_closed' and not stored.
 * p_hall null is the desk at the venue's door: only judging times for every hall apply there.
 */
create function public.hall_scans(p_id uuid, p_hall uuid, p_scans jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb;
  v jsonb;
  v_at timestamptz;
  v_send jsonb := '[]';
  v_closed boolean[] := '{}';
  v_sent jsonb;
  v_out jsonb := '[]';
  i int := 0;
  k int := 0;
begin
  if not public.runs_check_in(p_id) then
    raise exception 'only the check-in desk records scans' using errcode = '42501';
  end if;
  if p_hall is not null and not exists (
       select 1 from public.event_halls h where h.id = p_hall and h.competition_id = p_id) then
    raise exception 'no such hall' using errcode = '22023';
  end if;
  if jsonb_typeof(p_scans) <> 'array' or jsonb_array_length(p_scans) > 200 then
    raise exception 'send at most 200 scans at a time' using errcode = '22023';
  end if;
  for s in select value from jsonb_array_elements(p_scans) loop
    begin
      v_at := (s ->> 'at')::timestamptz;
    exception when others then
      v_at := null;
    end;
    v := case when v_at is null then null else public.pass_from_code(s ->> 'code', v_at) end;
    v_closed := v_closed || (
      v is not null and (v ->> 'competition')::uuid = p_id
      and coalesce(s ->> 'direction', 'in') = 'in'
      and (case when p_hall is null
                then exists (select 1 from public.event_hall_closures c
                              join public.event_passes p on p.id = (v ->> 'pass')::uuid
                             where c.competition_id = p_id and c.hall_id is null
                               and v_at >= c.starts_at and v_at < c.ends_at
                               and public.hall_rule_on(p_id)
                               and not public.pass_through_closed_hall(p))
                else public.hall_closed_to((v ->> 'pass')::uuid, p_hall, v_at) end));
    if not v_closed[array_length(v_closed, 1)] then v_send := v_send || jsonb_build_array(s); end if;
  end loop;
  v_sent := case when jsonb_array_length(v_send) > 0
                 then public.record_pass_scans(p_id, v_send) else '[]' end;
  foreach s in array array(select value from jsonb_array_elements(p_scans)) loop
    i := i + 1;
    if v_closed[i] then
      v := public.pass_from_code(s ->> 'code', (s ->> 'at')::timestamptz);
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', false, 'pass', v -> 'pass',
        'reason', 'hall_closed'));
    else
      v_out := v_out || jsonb_build_array(v_sent -> k);
      k := k + 1;
    end if;
  end loop;
  return v_out;
end
$$;

/** Self check-in knows no hall: while any hall is closed, closed passes check in at a desk. */
create function public.hall_rule_scan_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.method = 'self' and new.direction = 'in'
     and public.hall_closed_to(new.pass_id, null, new.at) then
    raise exception 'the hall is learners and judges only now: check in at the desk later'
      using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger event_pass_scans_hall_rule before insert on public.event_pass_scans
  for each row execute function public.hall_rule_scan_guard();

/**
 * The signed-in adult's passes with the judging times that close a hall to them (EV-92: shown on
 * the pass): [{pass, competition, closed: [{hall_name, starts_at, ends_at}], adults_wait}], for
 * the passes my_event_passes() gives, judging times still to end only.
 */
create function public.my_pass_halls() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'pass', p.id, 'competition', p.competition_id,
           'adults_wait', p.kind = 'team',
           'closed', (select coalesce(jsonb_agg(jsonb_build_object(
                        'hall_name', h.name, 'starts_at', c.starts_at, 'ends_at', c.ends_at)
                        order by c.starts_at), '[]')
                        from public.event_hall_closures c
                        left join public.event_halls h on h.id = c.hall_id
                       where c.competition_id = p.competition_id and c.ends_at > now()))
           order by p.created_at), '[]')
    from public.event_passes p
   where p.cancelled_at is null
     and public.current_adult() is not null
     and public.hall_rule_on(p.competition_id)
     and (p.kind = 'team' or not public.pass_through_closed_hall(p))
     and exists (select 1 from public.event_hall_closures c
                  where c.competition_id = p.competition_id and c.ends_at > now())
     and (case when p.kind = 'team' then public.holds_team_pass(p.team_id)
               else p.user_id = public.current_adult() end)
$$;

revoke all on function public.hall_rule_on(uuid), public.save_hall_closures(uuid, jsonb),
  public.hall_closures(uuid), public.pass_through_closed_hall(public.event_passes),
  public.hall_closed_to(uuid, uuid, timestamptz), public.hall_scans(uuid, uuid, jsonb),
  public.hall_rule_scan_guard(), public.my_pass_halls()
  from public, anon, authenticated;
grant execute on function public.save_hall_closures(uuid, jsonb),
  public.hall_scans(uuid, uuid, jsonb), public.my_pass_halls() to authenticated;
grant execute on function public.hall_closures(uuid) to anon, authenticated;
