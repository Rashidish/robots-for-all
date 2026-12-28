-- Modules MOD-g4bk and MOD-g4bl (docs/specs/modules.md §5.8, AI helper): questions per minute.
-- Until now the only per-minute guard was the helper service's own 10 a minute per network
-- address (apps/helper wrangler.jsonc, BY_ADDRESS), which a school's shared address fills for
-- everyone. Questions per minute are now limits in the register, counted per person over the
-- last 60 seconds:
--   * ai_helper.questions_per_person_minute (MOD-g4bk): an adult's, a rate set for the platform
--     only (an adult may work in several organisations, like the adult's daily cap), 1 to 10,
--     default 10.
--   * ai_helper_children.questions_per_child_minute (MOD-g4bl, safety): a child's, the tightest
--     of the platform and every class of the child (its organisation and the class), 1 to 10,
--     default 10; the back office can only tighten it.
--   * Past it, helper_take answers 'slow_down' (the page already says "Too many questions at
--     once. Wait a minute and try again.") before anything else is counted, so the daily caps
--     are not used up by refused questions.
--   * Only the time of each allowed question is kept, with the asker's id, for at most a minute
--     and a half: never the question.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('ai_helper.questions_per_person_minute', 'ai_helper', null, 'rate', 'count', 'person',
     'minute', 'max', 10, 1, 10, false, array['platform'], 'helper_take (0540)'),
    ('ai_helper_children.questions_per_child_minute', 'ai_helper_children', null, 'rate', 'count',
     'child', 'minute', 'max', 10, 1, 10, true, array['platform', 'kind', 'organisation', 'unit'],
     'helper_take (0540)');

/** When each allowed question was asked, per asker, for the per-minute limits; never the words. */
create table public.helper_minute (
  subject uuid not null,
  at timestamptz not null default clock_timestamp()
);
create index helper_minute_subject on public.helper_minute (subject, at);
create index helper_minute_at on public.helper_minute (at);
alter table public.helper_minute enable row level security;
revoke all on public.helper_minute from public, anon, authenticated;

/** The per-minute limit in use for one asker (MOD-g4bk, MOD-g4bl). */
create function public.helper_minute_cap(p_adult uuid, p_learner uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select case
    when p_adult is not null then
      least(10, greatest(1, public.module_limit_value('ai_helper.questions_per_person_minute')))
    else
      least(10, greatest(1, coalesce(
        (select min(public.module_limit_value('ai_helper_children.questions_per_child_minute',
                  c.organisation_id, 'class', c.id))
           from public.class_learners cl join public.classes c on c.id = cl.class_id
          where cl.learner_id = p_learner),
        public.module_limit_value('ai_helper_children.questions_per_child_minute'))))
  end::int
$$;
revoke all on function public.helper_minute_cap(uuid, uuid) from public, anon, authenticated;

/** One question (M6 FR-6 to FR-9): the module, the adult's place to ask, the rate, then the checks. */
create or replace function public.helper_take(p_adult uuid, p_learner uuid, p_on_lesson boolean)
returns table (allowed boolean, reason text, audience text, grade_band text, names text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  v_subject uuid := coalesce(p_adult, p_learner);
  r record;
begin
  if (p_adult is null) <> (p_learner is null)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and ((p_adult is not null and not public.module_on_for_adult('ai_helper', p_adult))
       or (p_learner is not null and not public.module_on_for_learner('ai_helper_children', p_learner))) then
    return query select false, 'module_off'::text,
      case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[];
    return;
  end if;
  -- Asking from the home page (MOD-g4af): off for the platform, adults ask on lesson pages only.
  if p_adult is not null and p_learner is null and not coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.home_page' and v.level = 'platform' and not v.is_on) then
    return query select false, 'home_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  -- Asking on lesson pages (MOD-g4am): off for the platform, adults ask from the home page only.
  if p_adult is not null and p_learner is null and coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.lesson_pages' and v.level = 'platform' and not v.is_on) then
    return query select false, 'lessons_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  -- Questions per minute (MOD-g4bk, MOD-g4bl): over the last 60 seconds, before anything is counted.
  if (p_adult is null) <> (p_learner is null)
     and (select s.enabled from public.helper_settings s where s.id = 1) then
    -- Everyone's times older than a minute and a half go, so nothing is kept longer.
    delete from public.helper_minute m where m.at < clock_timestamp() - interval '90 seconds';
    if (select count(*) from public.helper_minute m
         where m.subject = v_subject and m.at > clock_timestamp() - interval '60 seconds')
       >= public.helper_minute_cap(p_adult, p_learner) then
      return query select false, 'slow_down'::text,
        case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[];
      return;
    end if;
  end if;
  for r in select * from public.helper_take_checks(p_adult, p_learner, p_on_lesson) loop
    if r.allowed then
      insert into public.helper_minute (subject) values (v_subject);
    end if;
    return query select r.allowed, r.reason, r.audience, r.grade_band, r.names;
  end loop;
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean) to service_role;
