-- Allowances AL-a1 (docs/specs/allowances.md AL-1 to AL-4, AL-9, AL-11, AL-17): what a school or
-- club teaches free on the platform, as limits on the accounts module (classes, progress and
-- badges), checked by the database.
--   * Six limits in the register (packages/modules/src/limits.ts): teachers per organisation,
--     grades per organisation (grade bands; a club's age range counts as its band), teachers per
--     grade, classes per teacher, learners per class and learners per organisation. The owner's
--     default (2026-12-26): 1 teacher, 1 grade, 1 class, 40 learners, for schools and clubs alike.
--     Values are set like every other limit (Modules → Limits); an organisation's admin can narrow
--     classes per teacher and learners per class for its own teachers and classes (MOD-24).
--   * The platform switch allowances, off until the owner turns it on (AL-17). While off, nothing
--     changes. It reaches schools and clubs only: families, personal learners, foundations'
--     centres (their licence) and event organisers have no allowance (AL-3).
--   * Triggers check every new class, teacher on a class and learner in a class (and a waiting
--     enrolment), however it is made, so the page can't be bypassed (AL-11, MOD-25). A class's
--     grade change (a term move, AL-8) is checked too.
--   * Never a dead end (AL-9, MOD-26): only inserts and grade changes are checked. Nothing is
--     deleted or locked when an allowance is reached, lowered or switched on; classes, teachers
--     and learners already there keep everything.
--   * One EMIS number, one school: already unique in the database since migration 0010 (AL-4).
-- Nothing here stores anything about a person; refusals are plain words (AL-c adds Upgrade and
-- Ask a sponsor on the pages).

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source) values
  ('accounts.teachers_per_organisation', 'accounts', null, 'size', 'people', 'organisation',
    null, 'max', 1, 1, 100000, false, array['platform', 'kind', 'organisation'],
    'allowances (AL-2)'),
  ('accounts.grades_per_organisation', 'accounts', null, 'size', 'count', 'organisation',
    null, 'max', 1, 1, 100, false, array['platform', 'kind', 'organisation'],
    'allowances (AL-2)'),
  ('accounts.teachers_per_grade', 'accounts', null, 'size', 'people', 'organisation',
    null, 'max', 1, 1, 100000, false, array['platform', 'kind', 'organisation'],
    'allowances (AL-2)'),
  ('accounts.classes_per_teacher', 'accounts', null, 'size', 'count', 'person',
    null, 'max', 1, 1, 1000, false, array['platform', 'kind', 'organisation', 'unit'],
    'allowances (AL-2)'),
  ('accounts.learners_per_class', 'accounts', null, 'size', 'people', 'class',
    null, 'max', 40, 1, 1000, false, array['platform', 'kind', 'organisation', 'unit'],
    'allowances (AL-2)'),
  ('accounts.learners_per_organisation', 'accounts', null, 'size', 'people', 'organisation',
    null, 'max', 40, 1, 10000000, false, array['platform', 'kind', 'organisation'],
    'allowances (AL-2)');

-- --- The switch (AL-17) ------------------------------------------------------------------------

create table public.allowance_settings (
  one boolean primary key default true check (one),
  on_now boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.allowance_settings (one) values (true);
alter table public.allowance_settings enable row level security;
revoke all on public.allowance_settings from public, anon, authenticated;

/** Are allowances switched on for the platform (AL-17)? */
create function public.allowances_on() returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce((select s.on_now from public.allowance_settings s), false) $$;
revoke all on function public.allowances_on() from public, anon;
grant execute on function public.allowances_on() to authenticated;

/** Only an owner switches allowances on or off, with a reason (audited, AL-16). */
create function public.set_allowances_on(p_on boolean, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_was boolean := public.allowances_on();
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches allowances on or off' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'say on or off' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  update public.allowance_settings
     set on_now = p_on, updated_at = now(), updated_by = auth.uid();
  perform public.write_audit('allowances.switch', 'allowance_settings', jsonb_build_object('on',
    v_was), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;
revoke all on function public.set_allowances_on(boolean, text) from public, anon;
grant execute on function public.set_allowances_on(boolean, text) to authenticated;

-- --- The checks (AL-9, AL-11) ------------------------------------------------------------------

/** Does an allowance reach this organisation now: the switch on, and a school or club (AL-3)? */
create function public.allowance_applies(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.allowances_on()
     and exists (select 1 from public.organisations o
                  where o.id = p_org and o.kind::text in ('school', 'club'))
$$;
revoke all on function public.allowance_applies(uuid) from public, anon;

/** A class's grade for allowances: its band, or a club's age range (AL-2). */
create function public.allowance_band(p_band text, p_from int, p_to int) returns text
language sql immutable
set search_path = ''
as $$ select case when p_from is not null then 'ages ' || p_from || '-' || p_to else p_band end $$;
revoke all on function public.allowance_band(text, int, int) from public, anon;

/** The refusal, in plain words, for the page to show (AL-10 adds the buttons). */
create function public.allowance_refuse(p_n bigint, p_one text, p_many text) returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  raise exception 'your school or club''s allowance is % %: ask your admin about more, or ask a sponsor',
    p_n, case when p_n = 1 then p_one else p_many end using errcode = '54000';
end
$$;
revoke all on function public.allowance_refuse(bigint, text, text) from public, anon;

/** A new grade, or a grade change, inside grades per organisation and teachers per grade. */
create function public.allowance_check_class() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_band text := public.allowance_band(new.grade_band, new.age_from, new.age_to);
  v_n bigint;
begin
  if not public.allowance_applies(new.organisation_id) then return new; end if;
  if tg_op = 'UPDATE'
     and v_band = public.allowance_band(old.grade_band, old.age_from, old.age_to) then
    return new;
  end if;
  perform 1 from public.organisations where id = new.organisation_id for update;
  if not exists (select 1 from public.classes c
                  where c.organisation_id = new.organisation_id and c.id <> new.id
                    and public.allowance_band(c.grade_band, c.age_from, c.age_to) = v_band) then
    v_n := public.module_limit_value('accounts.grades_per_organisation', new.organisation_id);
    if (select count(distinct public.allowance_band(c.grade_band, c.age_from, c.age_to))
          from public.classes c
         where c.organisation_id = new.organisation_id and c.id <> new.id) >= v_n then
      perform public.allowance_refuse(v_n, 'grade', 'grades');
    end if;
  end if;
  if tg_op = 'UPDATE' then
    -- The class's teachers move to the new grade with it.
    v_n := public.module_limit_value('accounts.teachers_per_grade', new.organisation_id);
    if (select count(distinct s.user_id) from public.class_staff s
          join public.classes c on c.id = s.class_id
         where c.organisation_id = new.organisation_id
           and (c.id = new.id
             or public.allowance_band(c.grade_band, c.age_from, c.age_to) = v_band)) > v_n then
      perform public.allowance_refuse(v_n, 'teacher per grade', 'teachers per grade');
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.allowance_check_class() from public, anon, authenticated;
create trigger allowance_class before insert or update of grade_band, age_from, age_to
  on public.classes for each row execute function public.allowance_check_class();

/** A teacher on a class: teachers per organisation and per grade, classes per teacher. */
create function public.allowance_check_staff() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.classes;
  v_band text;
  v_n bigint;
begin
  select * into c from public.classes where id = new.class_id;
  if c.id is null or not public.allowance_applies(c.organisation_id) then return new; end if;
  perform 1 from public.organisations where id = c.organisation_id for update;
  v_band := public.allowance_band(c.grade_band, c.age_from, c.age_to);
  if not exists (select 1 from public.class_staff s join public.classes x on x.id = s.class_id
                  where x.organisation_id = c.organisation_id and s.user_id = new.user_id) then
    v_n := public.module_limit_value('accounts.teachers_per_organisation', c.organisation_id);
    if (select count(distinct s.user_id) from public.class_staff s
          join public.classes x on x.id = s.class_id
         where x.organisation_id = c.organisation_id) >= v_n then
      perform public.allowance_refuse(v_n, 'teacher', 'teachers');
    end if;
  end if;
  if not exists (select 1 from public.class_staff s join public.classes x on x.id = s.class_id
                  where x.organisation_id = c.organisation_id and s.user_id = new.user_id
                    and public.allowance_band(x.grade_band, x.age_from, x.age_to) = v_band) then
    v_n := public.module_limit_value('accounts.teachers_per_grade', c.organisation_id);
    if (select count(distinct s.user_id) from public.class_staff s
          join public.classes x on x.id = s.class_id
         where x.organisation_id = c.organisation_id
           and public.allowance_band(x.grade_band, x.age_from, x.age_to) = v_band) >= v_n then
      perform public.allowance_refuse(v_n, 'teacher per grade', 'teachers per grade');
    end if;
  end if;
  v_n := public.module_limit_value('accounts.classes_per_teacher', c.organisation_id, 'teacher',
    new.user_id);
  if (select count(*) from public.class_staff s join public.classes x on x.id = s.class_id
       where x.organisation_id = c.organisation_id and s.user_id = new.user_id
         and s.class_id <> new.class_id) >= v_n then
    perform public.allowance_refuse(v_n, 'class per teacher', 'classes per teacher');
  end if;
  return new;
end
$$;
revoke all on function public.allowance_check_staff() from public, anon, authenticated;
create trigger allowance_staff before insert on public.class_staff
  for each row execute function public.allowance_check_staff();

/**
 * A learner joining a class, or waiting to (a parent's confirmation): learners per class and per
 * organisation. Waiting enrolments count, so a confirmed one always fits.
 */
create function public.allowance_check_learner() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_n bigint;
  v_used bigint;
  v_waiting boolean := tg_table_name = 'pending_enrolments';
  v_learner uuid := (to_jsonb(new) ->> 'learner_id')::uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = new.class_id;
  if v_org is null or not public.allowance_applies(v_org) then return new; end if;
  perform 1 from public.organisations where id = v_org for update;
  if v_learner is not null and exists (select 1 from public.class_learners cl
                                        where cl.class_id = new.class_id
                                          and cl.learner_id = v_learner) then
    return new;
  end if;
  v_n := public.module_limit_value('accounts.learners_per_class', v_org, 'class', new.class_id);
  v_used := (select count(*) from public.class_learners cl where cl.class_id = new.class_id);
  if v_waiting then
    v_used := v_used + (select count(*) from public.pending_enrolments p
                         where p.class_id = new.class_id);
  end if;
  if v_used >= v_n then
    raise exception 'this class is full: its allowance is % learners; ask your admin about more, or ask a sponsor',
      v_n using errcode = '54000';
  end if;
  if v_learner is null or not exists (select 1 from public.class_learners cl
                                        join public.classes c on c.id = cl.class_id
                                       where c.organisation_id = v_org
                                         and cl.learner_id = v_learner) then
    v_n := public.module_limit_value('accounts.learners_per_organisation', v_org);
    v_used := (select count(distinct cl.learner_id) from public.class_learners cl
                 join public.classes c on c.id = cl.class_id where c.organisation_id = v_org);
    if v_waiting then
      v_used := v_used + (select count(*) from public.pending_enrolments p
                           join public.classes c on c.id = p.class_id
                          where c.organisation_id = v_org);
    end if;
    if v_used >= v_n then
      perform public.allowance_refuse(v_n, 'learner', 'learners');
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.allowance_check_learner() from public, anon, authenticated;
create trigger allowance_learner before insert on public.class_learners
  for each row execute function public.allowance_check_learner();
create trigger allowance_waiting before insert on public.pending_enrolments
  for each row execute function public.allowance_check_learner();
