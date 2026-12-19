-- Clubs by age range (docs/specs/learn-your-way.md LW-19, step LW-c4b): a club, family or
-- foundation centre group says the ages it is for (for example 9 to 12) instead of a grade band;
-- school classes keep grade bands. The group's grade_band stays 'mixed' so everything that reads
-- grades (the helper's tone, reports) keeps working. Ages of the group, not of any learner.

alter table public.classes
  add column age_from int,
  add column age_to int,
  add constraint classes_ages_check check (
    (age_from is null and age_to is null)
    or (age_from between 5 and 99 and age_to between age_from and 99)
  );

/**
 * Sets (or, with nulls, clears) the ages a group is for. Only its own leaders, never for a school
 * class, which keeps its grade band. Setting ages makes the grade band 'mixed'.
 */
create function public.set_class_ages(p_class uuid, p_from int, p_to int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the group''s leader can do this' using errcode = '42501';
  end if;
  if exists (select 1 from public.classes c
               join public.organisations o on o.id = c.organisation_id
              where c.id = p_class and o.kind::text = 'school') then
    raise exception 'school classes follow grades' using errcode = '22023';
  end if;
  update public.classes
     set age_from = p_from,
         age_to = p_to,
         grade_band = case when p_from is null then grade_band else 'mixed' end
   where id = p_class;
end
$$;
revoke all on function public.set_class_ages(uuid, int, int) from public, anon;
grant execute on function public.set_class_ages(uuid, int, int) to authenticated;
