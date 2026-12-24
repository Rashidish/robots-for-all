-- Modules MOD-g4i (docs/specs/modules.md §5.8): the weekly question to parents (parent engagement
-- PE-2, migration 0064) is a sub-switch of the parent engagement module in the module register's
-- mirror (migration 0187), with its site switch weekly_question (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Off for the platform, a kind of organisation, the child's school or club, or the child's
--     class, the job sees that child as off and writes no question (like a week or school
--     switched off). Badge notices and the other parent messages still go.
--   * Nothing is deleted: questions already written stay in the inbox, and replies still count.

insert into public.module_subs (id, module, feature) values
  ('parent_engagement.weekly_question', 'parent_engagement', 'weekly_question');

create or replace function public.home_due(p_now timestamptz default now())
returns table (
  week text, user_id uuid, learner_id uuid, grade int, language text, class_id uuid, class_language text,
  lesson text, off boolean, recent_lesson text, last_lesson text
)
language sql stable security definer
set search_path = ''
as $$
  select public.home_week(p_now), g.user_id, l.id, l.grade, l.language, c.id, c.language,
         w.lesson_id,
         coalesce(w.off, false) or coalesce(o.home_questions_off, false)
           or not public.module_on_at('parent_engagement', c.organisation_id, c.id)
           or not public.module_sub_on('parent_engagement.weekly_question', c.organisation_id,
                    case when c.id is not null then 'class' end, c.id),
         case when c.id is not null then public.class_recent_lesson(c.id, p_now - interval '7 days') end,
         case when c.id is not null then public.class_recent_lesson(c.id) end
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
    left join public.parent_settings s on s.user_id = g.user_id
    left join lateral (
      select cc.* from public.class_learners cl
        join public.classes cc on cc.id = cl.class_id
       where cl.learner_id = l.id and not public.is_family_class(cc.id)
       order by cl.joined_at desc limit 1) c on true
    left join public.organisations o on o.id = c.organisation_id
    left join public.class_home_weeks w on w.class_id = c.id and w.week = public.home_week(p_now)
   where coalesce(s.send_day, 6) = extract(isodow from (p_now at time zone 'Africa/Johannesburg'))
     and not exists (select 1 from public.parent_messages m where m.user_id = g.user_id
                       and m.kind = 'question' and m.week = public.home_week(p_now))
   order by g.user_id, g.added_at
$$;
