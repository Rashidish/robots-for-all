-- Nuggets NG-d1 (docs/specs/nuggets.md NG-6, NG-2): a signed-in learner's tries at each Nugget
-- on the server, and the teacher's *Where my class is stuck* figures. Public class.
--   * nugget_tries: how many runs the learner's phone has recorded for a Nugget and which of its
--     three goals (NG-3) were reached: goal_1 it works (the Nugget's one goal: "finished"),
--     goal_2 it's short (or, in the lab, no more wires; in Machines, within the slider changes;
--     in a quiz, right at the first go), goal_3 it works on every map (no lab warnings, the
--     prediction right, right again mixed up). The phone sends its running total, so a send
--     repeated or out of order changes nothing: tries never go down and a goal once reached
--     stays reached. Kept only with the parent's 'record' consent, only while the module
--     nuggets is on for the learner. Read by the learner, the parent and the class's staff (the
--     rule of migration 0010's staff_sees_learner). No program, no time per try, nothing else.
--   * nuggets_class_stuck(class): for the class's teachers and coaches, per Nugget its learners
--     tried, how many tried, how many finished, the median tries and the goal most often not
--     yet reached (the first unreached goal of each learner who tried; a tie goes to the
--     earlier goal). Counts only: no learner is named. A Nugget fewer than 10 of the class
--     tried shows only "fewer than 10" (fewer_than_10 true, every figure null), NG-6.
-- The impact counts (NG-40) and the pages are NG-d2 to NG-d4.

create table public.nugget_tries (
  learner_id uuid not null references public.learners (id) on delete cascade,
  nugget_id text not null check (nugget_id ~ '^[a-z]+(-[a-z]+)*$' and length(nugget_id) <= 60),
  tries integer not null check (tries between 1 and 10000),
  goal_1 boolean not null default false,
  goal_2 boolean not null default false,
  goal_3 boolean not null default false,
  first_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (learner_id, nugget_id)
);
alter table public.nugget_tries enable row level security;
revoke all on public.nugget_tries from public, anon, authenticated;
grant select on public.nugget_tries to authenticated;
grant select, insert, update, delete on public.nugget_tries to service_role;

create policy who_may on public.nugget_tries for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id)
    or public.staff_sees_learner(learner_id));

/**
 * Keeps a signed-in learner's tries at a Nugget from their phone's running total (NG-2): the
 * most tries sent so far, and each goal reached in any send. Returns the tries now kept.
 */
create function public.record_nugget_tries(p_nugget text, p_tries int, p_goal_1 boolean,
  p_goal_2 boolean, p_goal_3 boolean) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_kept integer;
begin
  if v_learner is null then
    raise exception 'only a signed-in learner records Nugget tries' using errcode = '42501';
  end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'no consent to keep records for this learner' using errcode = '42501';
  end if;
  if not public.module_on_for_learner('nuggets', v_learner) then
    raise exception 'Nuggets are switched off here' using errcode = '42501';
  end if;
  if p_nugget is null or p_nugget !~ '^[a-z]+(-[a-z]+)*$' or length(p_nugget) > 60 then
    raise exception 'not a Nugget id' using errcode = '22023';
  end if;
  if p_tries is null or p_tries not between 1 and 10000 then
    raise exception 'tries are 1 to 10000' using errcode = '22023';
  end if;
  insert into public.nugget_tries (learner_id, nugget_id, tries, goal_1, goal_2, goal_3)
  values (v_learner, p_nugget, p_tries, coalesce(p_goal_1, false), coalesce(p_goal_2, false),
    coalesce(p_goal_3, false))
  on conflict (learner_id, nugget_id) do update
    set tries = greatest(public.nugget_tries.tries, excluded.tries),
        goal_1 = public.nugget_tries.goal_1 or excluded.goal_1,
        goal_2 = public.nugget_tries.goal_2 or excluded.goal_2,
        goal_3 = public.nugget_tries.goal_3 or excluded.goal_3,
        updated_at = now()
  returning tries into v_kept;
  return v_kept;
end
$$;
revoke all on function public.record_nugget_tries(text, int, boolean, boolean, boolean)
  from public, anon;
grant execute on function public.record_nugget_tries(text, int, boolean, boolean, boolean)
  to authenticated;

/** Where my class is stuck (NG-6): counts per Nugget for the class's teachers and coaches. */
create function public.nuggets_class_stuck(p_class uuid)
returns table (nugget_id text, fewer_than_10 boolean, tried integer, finished integer,
  median_tries numeric, stuck_at smallint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teachers and coaches can see that' using errcode = '42501';
  end if;
  return query
    with mine as (
      select n.nugget_id, n.tries,
             case when not n.goal_1 then 1 when not n.goal_2 then 2 when not n.goal_3 then 3
             end::smallint as first_unmet,
             n.goal_1
        from public.nugget_tries n
        join public.class_learners cl on cl.learner_id = n.learner_id and cl.class_id = p_class
       where public.has_consent(n.learner_id, 'record')
         and public.has_consent(n.learner_id, 'class', p_class)
    ), per as (
      select m.nugget_id, count(*)::integer as n_tried,
             count(*) filter (where m.goal_1)::integer as n_finished,
             (percentile_cont(0.5) within group (order by m.tries))::numeric as med
        from mine m group by m.nugget_id
    ), stuck as (
      select distinct on (m.nugget_id) m.nugget_id, m.first_unmet
        from mine m where m.first_unmet is not null
       group by m.nugget_id, m.first_unmet
       order by m.nugget_id, count(*) desc, m.first_unmet
    )
    select p.nugget_id, p.n_tried < 10,
           case when p.n_tried < 10 then null else p.n_tried end,
           case when p.n_tried < 10 then null else p.n_finished end,
           case when p.n_tried < 10 then null else round(p.med, 1) end,
           case when p.n_tried < 10 then null else s.first_unmet end
      from per p left join stuck s on s.nugget_id = p.nugget_id
     order by p.nugget_id;
end
$$;
revoke all on function public.nuggets_class_stuck(uuid) from public, anon;
grant execute on function public.nuggets_class_stuck(uuid) to authenticated;
