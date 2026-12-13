-- Modules MOD-g2b (spec docs/specs/modules.md §5.7, MOD-27, MOD-30): an organisation's admin sees
-- its own use against its limits and sets tighter values for its classes. Counts only: a row is a
-- class's limit, never a person.
--
-- Only the limits a service reads per class are offered (the AI helper's questions a day per
-- learner and per child, and Build together's people and learners per room); fixed limits and
-- platform-wide caps aren't. Values are set with set_module_limit at unit level, which already
-- lets only the organisation's admin set them and never looser than the level above (0187).

create function public.org_module_limits(p_org uuid)
returns table (limit_id text, unit text, floor bigint, org_value bigint, class_id uuid,
  class_name text, set_value bigint, value bigint, used bigint, cap bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_day date := public.helper_today();
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return query
    select l.id, l.unit, l.floor, public.module_limit_value(l.id, p_org), c.id, c.name,
           (select v.value from public.module_limit_values v
             where v.limit_id = l.id and v.level = 'unit' and v.organisation_id = p_org
               and v.unit_kind = 'class' and v.unit_id = c.id),
           x.value,
           case l.id
             when 'ai_helper.questions_per_learner_class_day' then
               coalesce((select u.asked from public.helper_class_usage u
                          where u.class_id = c.id and u.day = v_day), 0)::bigint
             when 'build_together.people_per_room' then
               coalesce((select max(r.peak_members) from public.room_log r
                          where r.class_id = c.id and r.opened_at > now() - interval '7 days'),
                        0)::bigint
           end,
           case l.id
             when 'ai_helper.questions_per_learner_class_day' then
               (select count(*) from public.class_learners cl where cl.class_id = c.id) * x.value
             when 'build_together.people_per_room' then x.value
           end
      from public.module_limits l
      join public.classes c on c.organisation_id = p_org
      cross join lateral (select public.module_limit_value(l.id, p_org, 'class', c.id) as value) x
     where l.id in ('ai_helper.questions_per_learner_class_day',
                    'ai_helper_children.questions_per_child_day',
                    'build_together.people_per_room', 'build_together.learners_per_room')
       and 'unit' = any (l.levels)
       and public.module_on(l.module, p_org)
     order by l.id, c.name, c.id;
end
$$;

revoke all on function public.org_module_limits(uuid) from public, anon;
grant execute on function public.org_module_limits(uuid) to authenticated;
