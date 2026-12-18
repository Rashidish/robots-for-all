-- Sign-in lands on Junior (docs/specs/junior-tab.md JT-7, step JT-c3a): a learner in Grade R, 1
-- or 2 lands on the Junior home after signing in, not the general home page. A class's teacher can
-- set the whole class to land there, and a parent can set it for their own child. Two flags; no
-- new personal data. The learner's own landing is read once, right after sign-in.

alter table public.classes add column junior_landing boolean not null default false;
alter table public.learners add column junior_landing boolean not null default false;
grant select (junior_landing) on public.learners to authenticated;

/**
 * Sets "lands on Junior" for a class (its teachers and coaches) or a child (their parent or
 * guardian). A learner in Grades R–2 lands there anyway.
 */
create function public.set_junior_landing(p_kind text, p_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_kind = 'class' then
    if not public.is_class_staff(p_id) then
      raise exception 'only the class''s teacher or coach can do this' using errcode = '42501';
    end if;
    update public.classes set junior_landing = p_on where id = p_id;
  elsif p_kind = 'learner' then
    if not public.is_guardian(p_id) then
      raise exception 'only the child''s parent or guardian can do this' using errcode = '42501';
    end if;
    update public.learners set junior_landing = p_on where id = p_id;
  else
    raise exception 'unknown switch' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.set_junior_landing(text, uuid, boolean) from public, anon;
grant execute on function public.set_junior_landing(text, uuid, boolean) to authenticated;

/** For the signed-in learner: 'junior' or 'me', where sign-in sends them. Null for anyone else. */
create function public.my_landing() returns text
language sql stable security definer
set search_path = ''
as $$
  select case
           when coalesce(l.grade, 99) between 0 and 2
             or l.junior_landing
             or exists (select 1 from public.class_learners cl
                          join public.classes c on c.id = cl.class_id
                         where cl.learner_id = l.id and c.junior_landing)
           then 'junior'
           else 'me'
         end
    from public.learners l
   where l.id = public.current_learner();
$$;
revoke all on function public.my_landing() from public, anon;
grant execute on function public.my_landing() to authenticated;
