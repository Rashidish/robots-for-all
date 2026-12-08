-- Build together BT-A2 (docs/specs/build-together.md §3.1, BT-1, BT-2): the circles a person can
-- build together in, and the people in a circle to invite. The rooms themselves are in 0120.
-- Learners see nicknames only; adults their first name (the same as room_join gives the room).

/**
 * The circles the caller can open a room in: a learner's classes and teams; an adult's classes
 * (as teacher or coach, or as a parent in a family group), their teams, and the organisations
 * they are staff of (staff rooms). Nothing while Build together is off for the platform, and
 * no circle switched off for its organisation or class.
 */
create function public.room_circles()
returns table (kind text, id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select 'class'::text as kind, c.id, c.name
      from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select 'team', t.id, t.name
      from public.competition_team_members m join public.competition_teams t on t.id = m.team_id
     where m.learner_id = public.current_learner()
    union
    select 'class', c.id, c.name
      from public.classes c
     where exists (select 1 from public.room_circle_adults('class', c.id) a
                    where a.user_id = public.current_adult())
    union
    select 'team', t.id, t.name
      from public.competition_teams t
     where exists (select 1 from public.room_circle_adults('team', t.id) a
                    where a.user_id = public.current_adult())
    union
    select 'staff', o.id, o.name
      from public.organisation_staff s join public.organisations o on o.id = s.organisation_id
     where s.user_id = public.current_adult() and o.kind::text <> 'family'
  )
  select m.kind, m.id, m.name from mine m
    cross join lateral public.room_circle(m.kind, m.id) rc
   where public.build_together_on()
     and not exists (select 1 from public.organisations o
                      where o.id = rc.organisation_id and o.build_together_off)
     and not exists (select 1 from public.classes c where c.id = rc.class_id and c.build_together_off)
   order by 1, 3
$$;
revoke all on function public.room_circles() from public, anon;
grant execute on function public.room_circles() to authenticated;

/**
 * The other people in a circle, to invite (BT-2): learners by nickname (none switched off),
 * adults by first name. Only someone in the circle may ask.
 */
create function public.room_circle_members(p_kind text, p_circle uuid)
returns table (id uuid, kind text, name text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
begin
  if not ((v_learner is not null and exists (select 1 from public.room_circle_learners(p_kind, p_circle) cl
              where cl.learner_id = v_learner))
          or (v_adult is not null and exists (select 1 from public.room_circle_adults(p_kind, p_circle) ca
              where ca.user_id = v_adult))) then
    raise exception 'not in this group' using errcode = '42501';
  end if;
  return query
    select l.id, 'learner'::text, l.nickname
      from public.room_circle_learners(p_kind, p_circle) cl
      join public.learners l on l.id = cl.learner_id
     where l.id is distinct from v_learner and not l.build_together_off
    union all
    select ca.user_id, 'adult'::text, coalesce(split_part(btrim(a.display_name), ' ', 1), '?')
      from public.room_circle_adults(p_kind, p_circle) ca
      left join public.adults a on a.user_id = ca.user_id
     where ca.user_id is distinct from v_adult
     order by 2 desc, 3;
end
$$;
revoke all on function public.room_circle_members(text, uuid) from public, anon;
grant execute on function public.room_circle_members(text, uuid) to authenticated;
