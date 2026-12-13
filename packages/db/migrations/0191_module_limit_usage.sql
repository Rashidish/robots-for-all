-- Modules MOD-g2 (spec docs/specs/modules.md §5.7, MOD-27): use against limits, for the back
-- office's warnings at 80% and 100%. Counts only (MOD-20, §6): no names, no people, no learner
-- data; a row is a platform-wide limit, or an organisation's busiest class or room.
--
-- What is measured now:
--   * the platform's month: AI questions and spend, and each paid parent channel's messages and
--     spend (the caps on their own screens);
--   * each organisation's busiest class today against its AI questions a day (class size × the
--     class's value);
--   * each organisation's fullest Build together room in the last 7 days against its people per
--     room.
-- Limits per person or per child are not summed: each person meets their own and is told so.

create function public.module_limit_usage()
returns table (limit_id text, organisation_id uuid, used bigint, cap bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_day date := public.helper_today();
  v_month date := date_trunc('month', v_day)::date;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select 'ai_helper.questions_platform_month', null::uuid,
           coalesce((select m.questions from public.helper_month m where m.month = v_month), 0)::bigint,
           public.module_limit_value('ai_helper.questions_platform_month')
    union all
    select 'ai_helper.rand_platform_month', null::uuid,
           coalesce((select m.spend_cents from public.helper_month m where m.month = v_month), 0)::bigint,
           public.module_limit_value('ai_helper.rand_platform_month')
    union all
    select 'parent_' || c.channel::text || '.messages_platform_month', null::uuid, c.sent::bigint,
           public.module_limit_value('parent_' || c.channel::text || '.messages_platform_month')
      from public.channel_month() c
    union all
    select 'parent_' || c.channel::text || '.rand_platform_month', null::uuid, c.spend_cents::bigint,
           public.module_limit_value('parent_' || c.channel::text || '.rand_platform_month')
      from public.channel_month() c
    union all
    -- Each organisation's busiest class today, by share of its cap.
    (select distinct on (x.org) 'ai_helper.questions_per_learner_class_day', x.org, x.used, x.cap
      from (
        select c.organisation_id as org, u.asked::bigint as used,
               (select count(*) from public.class_learners l where l.class_id = c.id)
                 * public.module_limit_value('ai_helper.questions_per_learner_class_day',
                     c.organisation_id, 'class', c.id) as cap
          from public.helper_class_usage u
          join public.classes c on c.id = u.class_id
         where u.day = v_day and c.organisation_id is not null
      ) x
     where x.cap > 0
     order by x.org, x.used::numeric / x.cap desc)
    union all
    -- Each organisation's fullest room in the last 7 days.
    (select distinct on (y.org) 'build_together.people_per_room', y.org, y.used, y.cap
      from (
        select r.organisation_id as org, r.peak_members::bigint as used,
               public.module_limit_value('build_together.people_per_room', r.organisation_id,
                 case when r.class_id is not null then 'class' end, r.class_id) as cap
          from public.room_log r
         where r.opened_at > now() - interval '7 days'
      ) y
     where y.cap > 0
     order by y.org, y.used::numeric / y.cap desc);
end
$$;

revoke all on function public.module_limit_usage() from public, anon;
grant execute on function public.module_limit_usage() to authenticated;
