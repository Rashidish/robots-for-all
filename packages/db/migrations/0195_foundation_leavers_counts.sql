-- Foundations FO-j3 (spec docs/specs/foundations.md FO-45, FO-48): what's kept for the programme
-- after a learner leaves a foundation.
--
-- A learner's "I finished this" on a foundation's own lesson (foundation_lessons_done, 0165) is
-- held only for the foundation's programme. When the learner has no class left in that foundation
-- (they moved, a class ended, the agreement ended, or the profile was deleted), those rows go and
-- only a count stays: how many times each lesson was finished on each day, with no learner. The
-- foundation's performance report shows the count for the whole foundation. Our own lessons'
-- progress (answer sheets), badges and certificates stay with the learner, as before (FO-45a).

create table public.foundation_lessons_done_counts (
  lesson_id text not null references public.foundation_lessons (id) on delete cascade,
  day date not null,
  times integer not null check (times > 0),
  primary key (lesson_id, day)
);
alter table public.foundation_lessons_done_counts enable row level security;
revoke all on public.foundation_lessons_done_counts from public, anon, authenticated;

/** A learner left the foundation: their finished foundation lessons become counts only. */
create function public.foundation_fold_lessons_done(p_learner uuid, p_org uuid) returns void
language sql security definer
set search_path = ''
as $$
  with gone as (
    delete from public.foundation_lessons_done d
     using public.foundation_lessons fl
     where d.learner_id = p_learner and fl.id = d.lesson_id and fl.organisation_id = p_org
    returning d.lesson_id, d.done_at::date as day
  )
  insert into public.foundation_lessons_done_counts as k (lesson_id, day, times)
  select g.lesson_id, g.day, count(*)::integer from gone g group by g.lesson_id, g.day
  on conflict (lesson_id, day) do update set times = k.times + excluded.times
$$;

/** Taken out of a foundation's class, with no other class there (the class still exists). */
create function public.foundation_fold_after_remove() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org
    from public.classes c join public.organisations o on o.id = c.organisation_id
   where c.id = old.class_id and o.kind = 'foundation';
  if v_org is null then return null; end if;
  if exists (select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
              where cl.learner_id = old.learner_id and c.organisation_id = v_org) then
    return null;
  end if;
  perform public.foundation_fold_lessons_done(old.learner_id, v_org);
  return null;
end
$$;

create trigger foundation_fold_after_remove
  after delete on public.class_learners
  for each row execute function public.foundation_fold_after_remove();

/** A foundation's class being ended: its learners with no other class there (the class_learners
 * rows go by cascade, after the class is already gone, so the trigger above can't see it). */
create function public.foundation_fold_before_class_end() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid;
begin
  if not exists (select 1 from public.organisations o
                  where o.id = old.organisation_id and o.kind = 'foundation') then
    return old;
  end if;
  for v_learner in
    select cl.learner_id from public.class_learners cl
     where cl.class_id = old.id
       and not exists (select 1 from public.class_learners o2
                         join public.classes c2 on c2.id = o2.class_id
                        where o2.learner_id = cl.learner_id
                          and c2.organisation_id = old.organisation_id and c2.id <> old.id)
  loop
    perform public.foundation_fold_lessons_done(v_learner, old.organisation_id);
  end loop;
  return old;
end
$$;

create trigger foundation_fold_before_class_end
  before delete on public.classes
  for each row execute function public.foundation_fold_before_class_end();

-- Learners who had already left before this migration: fold them now.
do $$
declare
  r record;
begin
  for r in
    select distinct d.learner_id, fl.organisation_id
      from public.foundation_lessons_done d
      join public.foundation_lessons fl on fl.id = d.lesson_id
     where not exists (select 1 from public.class_learners cl
                         join public.classes c on c.id = cl.class_id
                        where cl.learner_id = d.learner_id
                          and c.organisation_id = fl.organisation_id)
  loop
    perform public.foundation_fold_lessons_done(r.learner_id, r.organisation_id);
  end loop;
end
$$;

-- --- The report (FO-32): lessons finished by learners who have since left --------------------

alter function public.foundation_performance_for(uuid, date, date, uuid, uuid)
  rename to foundation_performance_with_competitions;

/** The performance report's numbers, with the times the foundation's own lessons were finished by
 * learners who have since left (whole foundation only: the counts carry no class or centre). */
create function public.foundation_performance_for(p_org uuid, p_from date, p_to date,
  p_centre uuid default null, p_programme uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v jsonb := public.foundation_performance_with_competitions(p_org, p_from, p_to, p_centre,
    p_programme);
begin
  return jsonb_set(v, '{own_lessons,done_by_leavers}', coalesce(to_jsonb(
    case when p_centre is null and p_programme is null then
      public.foundation_small((select coalesce(sum(k.times), 0)
         from public.foundation_lessons_done_counts k
         join public.foundation_lessons fl on fl.id = k.lesson_id
        where fl.organisation_id = p_org and k.day between p_from and p_to))
    end), 'null'::jsonb));
end
$$;

revoke all on function public.foundation_fold_lessons_done(uuid, uuid),
  public.foundation_fold_after_remove(), public.foundation_fold_before_class_end(),
  public.foundation_performance_with_competitions(uuid, date, date, uuid, uuid),
  public.foundation_performance_for(uuid, date, date, uuid, uuid)
  from public, anon, authenticated;
