-- Parent engagement PE-d (spec PE-2, PE-5, PE-6): the weekly question. Every day at 17:00 (South
-- African time) the notify service asks which parents are due today (their chosen day, default
-- Saturday) and have no question this week; for each child it gets the class's plan (the
-- teacher's choice, the lesson the class most recently recorded, the last lesson it ever
-- recorded) and works out one question per parent from the site's lesson words, then writes it
-- here. Teachers see the week's plan, can swap the lesson or switch the week off, and see counts
-- of the replies; a school can switch the whole programme off. Help notes reach the teacher as a
-- nickname and a lesson, never words.

alter table public.organisations add column home_questions_off boolean not null default false;

create table public.class_home_weeks (
  class_id uuid not null references public.classes (id) on delete cascade,
  week text not null check (week ~ '^[0-9]{4}-W[0-9]{2}$'),
  lesson_id text check (lesson_id is null or lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  off boolean not null default false,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (class_id, week),
  check (not (off and lesson_id is not null))
);
alter table public.class_home_weeks enable row level security;
revoke all on public.class_home_weeks from public, anon, authenticated;

-- One weekly question per parent per week, across all their children and channels (PE-5).
create unique index parent_messages_one_a_week on public.parent_messages (user_id, week)
  where kind = 'question';

/** The ISO week, in South African time, e.g. 2027-W03. */
create function public.home_week(p_at timestamptz) returns text
language sql immutable
set search_path = ''
as $$
  select to_char((p_at at time zone 'Africa/Johannesburg'), 'IYYY-"W"IW')
$$;

/** The lesson a class most recently recorded (answer sheets), since `p_since` if given. */
create function public.class_recent_lesson(p_class uuid, p_since timestamptz default null)
returns text
language sql stable security definer
set search_path = ''
as $$
  select r.lesson_id from public.sheet_records r
    join public.class_learners cl on cl.learner_id = r.learner_id and cl.class_id = p_class
   where r.revoked_at is null and (p_since is null or r.recorded_at >= p_since)
   order by r.recorded_at desc, r.id desc
   limit 1
$$;

/**
 * The week's plan for a class (teacher's console, PE-6): the teacher's choice, the lessons the
 * question would come from, whether the school switched it off, and anonymous counts of the
 * replies (shown only from 3 questions sent, so one parent's answer can't be picked out). Help
 * notes from the last four weeks: the child's nickname and the lesson, never words.
 */
create function public.class_home_week(p_class uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_week text := public.home_week(now());
  v_plan public.class_home_weeks;
  v_school_off boolean;
  v_counts jsonb;
  v_sent int;
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only this class''s teachers' using errcode = '42501';
  end if;
  select * into v_plan from public.class_home_weeks where class_id = p_class and week = v_week;
  select o.home_questions_off into v_school_off from public.classes c
    join public.organisations o on o.id = c.organisation_id where c.id = p_class;
  select count(*), jsonb_build_object(
           'did_it', count(*) filter (where m.reply = 'did_it'),
           'not_yet', count(*) filter (where m.reply = 'not_yet'),
           'help', count(*) filter (where m.reply = 'help'))
    into v_sent, v_counts
    from public.parent_messages m
    join public.class_learners cl on cl.learner_id = m.learner_id and cl.class_id = p_class
   where m.kind = 'question' and m.week = v_week;
  return jsonb_build_object(
    'week', v_week,
    'lesson', v_plan.lesson_id,
    'off', coalesce(v_plan.off, false),
    'school_off', coalesce(v_school_off, false),
    'recent_lesson', public.class_recent_lesson(p_class, now() - interval '7 days'),
    'last_lesson', public.class_recent_lesson(p_class),
    'sent', v_sent,
    'replies', case when v_sent >= 3 then v_counts end,
    'help', coalesce((
      select jsonb_agg(jsonb_build_object('nickname', l.nickname, 'lesson', m.lesson_id,
                                          'at', m.teacher_told_at) order by m.teacher_told_at desc)
        from public.parent_messages m
        join public.class_learners cl on cl.learner_id = m.learner_id and cl.class_id = p_class
        join public.learners l on l.id = m.learner_id
       where m.teacher_told_at > now() - interval '28 days'), '[]'::jsonb)
  );
end
$$;

/** The teacher swaps this week's lesson (`p_lesson`), switches the week off, or goes back to the
 * usual choice (both null/false). */
create function public.set_class_home_week(p_class uuid, p_lesson text, p_off boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_week text := public.home_week(now());
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only this class''s teachers' using errcode = '42501';
  end if;
  if p_lesson is null and not coalesce(p_off, false) then
    delete from public.class_home_weeks where class_id = p_class and week = v_week;
    return;
  end if;
  insert into public.class_home_weeks (class_id, week, lesson_id, off, set_by)
  values (p_class, v_week, case when coalesce(p_off, false) then null else p_lesson end,
          coalesce(p_off, false), public.current_adult())
  on conflict (class_id, week) do update set lesson_id = excluded.lesson_id, off = excluded.off,
    set_by = excluded.set_by, set_at = now();
end
$$;

/** A school's admin switches the weekly question on or off for every class (PE-6). */
create function public.set_home_questions(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admins' using errcode = '42501';
  end if;
  update public.organisations set home_questions_off = not coalesce(p_on, true) where id = p_org;
end
$$;

/**
 * Parents due a weekly question now (service role): today is their chosen day (South African
 * time) and they have none this week. One row per child, with each class's plan; a child in no
 * class, or only in a family group, has no class and gets the national question for their grade.
 */
create function public.home_due(p_now timestamptz default now())
returns table (
  week text, user_id uuid, learner_id uuid, grade int, language text, class_id uuid, class_language text,
  lesson text, off boolean, recent_lesson text, last_lesson text
)
language sql stable security definer
set search_path = ''
as $$
  select public.home_week(p_now), g.user_id, l.id, l.grade, l.language, c.id, c.language,
         w.lesson_id,
         coalesce(w.off, false) or coalesce(o.home_questions_off, false),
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

/** Writes one parent's weekly question (service role); a second one that week is ignored. */
create function public.write_home_question(
  p_user uuid, p_learner uuid, p_lesson text, p_body text, p_language text,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.learner_guardians
                  where user_id = p_user and learner_id = p_learner) then
    raise exception 'not this parent''s child' using errcode = '22023';
  end if;
  insert into public.parent_messages (user_id, kind, learner_id, lesson_id, week, body, language)
  values (p_user, 'question', p_learner, p_lesson, public.home_week(p_now), btrim(p_body),
          coalesce(p_language, 'en'))
  on conflict (user_id, week) where kind = 'question' do nothing;
  return found;
end
$$;

revoke all on function public.class_recent_lesson(uuid, timestamptz),
  public.class_home_week(uuid), public.set_class_home_week(uuid, text, boolean),
  public.set_home_questions(uuid, boolean), public.home_due(timestamptz),
  public.write_home_question(uuid, uuid, text, text, text, timestamptz) from public, anon;
grant execute on function public.class_home_week(uuid), public.set_class_home_week(uuid, text, boolean),
  public.set_home_questions(uuid, boolean) to authenticated;
revoke all on function public.home_due(timestamptz),
  public.write_home_question(uuid, uuid, text, text, text, timestamptz) from authenticated;
grant execute on function public.home_due(timestamptz),
  public.write_home_question(uuid, uuid, text, text, text, timestamptz) to service_role;
revoke all on function public.class_recent_lesson(uuid, timestamptz) from authenticated;
