-- Build together in the back office and in impact reporting (docs/specs/build-together.md BT-21,
-- BT-22; BT-A3b).
--  * rooms_monitor(): the monitoring panel for owners and support: the platform switch, rooms open
--    now by circle type, and rooms, member minutes and reports over 7 and 30 days; how many classes
--    and children are switched off (counts), and which organisations (names: organisations are not
--    people).
--  * admin_set_org_build_together(): an owner switches Build together off (or back on) for one
--    organisation from the back office, audited; rooms_find_organisations() finds it by name.
--  * build_room_stats(): closed rooms into stats_daily by circle type (kind) and the organisation's
--    splits: rooms, members (each room's most at once), member minutes and voice minutes. Counts
--    only; the report builder's minimum group size applies. Rebuilt for the last 3 days each night.

create function public.rooms_monitor() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_week jsonb;
  v_month jsonb;
begin
  if not (public.has_role('owner') or public.has_role('support')) then
    raise exception 'only owners and support see Build together monitoring' using errcode = '42501';
  end if;
  select jsonb_build_object('rooms', count(*), 'member_minutes', coalesce(sum(member_minutes), 0),
           'reports', coalesce(sum(reports), 0), 'voice_minutes', coalesce(sum(voice_minutes), 0))
    into v_week from public.room_log where opened_at > now() - interval '7 days';
  select jsonb_build_object('rooms', count(*), 'member_minutes', coalesce(sum(member_minutes), 0),
           'reports', coalesce(sum(reports), 0), 'voice_minutes', coalesce(sum(voice_minutes), 0))
    into v_month from public.room_log where opened_at > now() - interval '30 days';
  return jsonb_build_object(
    'on', public.build_together_on(),
    'updated_at', (select updated_at from public.room_settings where id = 1),
    'open_now', (
      select coalesce(jsonb_object_agg(circle_kind, n), '{}'::jsonb)
        from (select circle_kind, count(*) as n from public.room_log
               where closed_at is null and opened_at > now() - interval '2 hours'
               group by circle_kind) k),
    'week', v_week,
    'month', v_month,
    'classes_off', (select count(*) from public.classes where build_together_off),
    'learners_off', (select count(*) from public.learners where build_together_off),
    'organisations_off', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]')
        from public.organisations where build_together_off)
  );
end
$$;
revoke all on function public.rooms_monitor() from public, anon;
grant execute on function public.rooms_monitor() to authenticated;

/** Organisations by name, with their Build together switch, for the back office (at most 20). */
create function public.rooms_find_organisations(p_name text)
returns table (id uuid, name text, kind text, build_together_off boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches Build together' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, o.kind::text, o.build_together_off
      from public.organisations o
     where length(btrim(coalesce(p_name, ''))) >= 2
       and o.name ilike '%' || replace(replace(btrim(p_name), '%', ''), '_', '') || '%'
     order by o.name
     limit 20;
end
$$;
revoke all on function public.rooms_find_organisations(text) from public, anon;
grant execute on function public.rooms_find_organisations(text) to authenticated;

/** An owner switches Build together off or on for one organisation (BT-22). Audited. */
create function public.admin_set_org_build_together(p_org uuid, p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before boolean;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches Build together' using errcode = '42501';
  end if;
  select build_together_off into v_before from public.organisations where id = p_org;
  if not found then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  update public.organisations set build_together_off = p_off where id = p_org;
  perform public.write_audit('rooms.org_switch', p_org::text, jsonb_build_object('off', v_before),
    jsonb_build_object('off', p_off), null);
end
$$;
revoke all on function public.admin_set_org_build_together(uuid, boolean) from public, anon;
grant execute on function public.admin_set_org_build_together(uuid, boolean) to authenticated;

/** Closed rooms into the impact statistics (BT-21), by the day they closed. */
create function public.build_room_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('together_rooms', 'together_members',
     'together_minutes', 'together_voice_minutes');
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, user_type, organisation_id, value)
  select r.closed_at::date, m.measure, r.circle_kind, o.province, o.quintile, o.area::text,
         o.kind::text, case when o.kind in ('school', 'club') then o.id end,
         sum(case m.measure
               when 'together_rooms' then 1
               when 'together_members' then r.peak_members
               when 'together_minutes' then r.member_minutes
               else r.voice_minutes end)
    from public.room_log r
    join public.organisations o on o.id = r.organisation_id
    cross join (values ('together_rooms'), ('together_members'), ('together_minutes'),
                       ('together_voice_minutes')) m(measure)
   where r.closed_at is not null and r.closed_at::date >= v_from
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
$$;

revoke all on function public.build_room_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_room_stats(), public.build_stats() to service_role;
