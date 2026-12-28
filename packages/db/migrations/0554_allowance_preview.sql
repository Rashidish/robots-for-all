-- Allowances AL-d1 (docs/specs/allowances.md AL-12, AL-13, AL-16): the back office's allowances
-- screen. Private class (back-office logic, ADR-0029): only owners call these.
--   * allowance_used(limit, organisation): how much of one of the six allowance limits a school
--     or club uses now, counted as the database's checks count it (migration 0538): teachers and
--     learners in the organisation, its grades, and the fullest grade, teacher and class for the
--     per-grade, per-teacher and per-class limits.
--   * allowance_value_preview(...): before a value is set at a level of AL-5 (MOD-28): how many
--     schools and clubs that level reaches, how many already use more than the new value (with
--     the first 50 by name), the value set there now and the platform's value, so the screen can
--     say "This change affects 214 schools; 12 are over the new value" and ask for a second
--     confirm when a value is lowered for many (AL-13).
-- Nothing here changes a value: set_allowance_value and clear_allowance_value (migration 0553)
-- still write the value and the audit log (AL-16).

/** How much of an allowance limit one organisation uses now (counts only). */
create function public.allowance_used(p_limit text, p_org uuid) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select case p_limit
    when 'accounts.teachers_per_organisation' then
      (select count(distinct s.user_id) from public.class_staff s
         join public.classes c on c.id = s.class_id where c.organisation_id = p_org)
    when 'accounts.grades_per_organisation' then
      (select count(distinct public.allowance_band(c.grade_band, c.age_from, c.age_to))
         from public.classes c where c.organisation_id = p_org)
    when 'accounts.teachers_per_grade' then
      (select coalesce(max(n), 0) from (
         select count(distinct s.user_id) as n from public.class_staff s
           join public.classes c on c.id = s.class_id where c.organisation_id = p_org
          group by public.allowance_band(c.grade_band, c.age_from, c.age_to)) g)
    when 'accounts.classes_per_teacher' then
      (select coalesce(max(n), 0) from (
         select count(*) as n from public.class_staff s
           join public.classes c on c.id = s.class_id where c.organisation_id = p_org
          group by s.user_id) t)
    when 'accounts.learners_per_class' then
      (select coalesce(max(n), 0) from (
         select count(*) as n from public.class_learners cl
           join public.classes c on c.id = cl.class_id where c.organisation_id = p_org
          group by cl.class_id) k)
    when 'accounts.learners_per_organisation' then
      (select count(distinct cl.learner_id) from public.class_learners cl
         join public.classes c on c.id = cl.class_id where c.organisation_id = p_org)
  end
$$;
revoke all on function public.allowance_used(text, uuid) from public, anon, authenticated;

/**
 * Before an allowance value is set at a level (AL-13): its reach, who is over the new value, and
 * what is set there now. The place is given as set_allowance_value takes it.
 */
create function public.allowance_value_preview(p_limit text, p_level text, p_place text,
  p_org uuid, p_value bigint) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_province text;
  v_district text;
  v_reach int;
  v_over int;
  v_list jsonb;
  v_set bigint;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowances' using errcode = '42501';
  end if;
  if not public.allowance_limit(p_limit) then
    raise exception 'not an allowance' using errcode = '22023';
  end if;
  if p_level is null or p_level not in ('school_type', 'quintile', 'province', 'district',
      'organisation') then
    raise exception 'choose school type, quintile, province, district or one organisation'
      using errcode = '22023';
  end if;
  if p_level = 'quintile' and (p_place is null or p_place !~ '^[1-5]$') then
    raise exception 'a quintile is 1 to 5' using errcode = '22023';
  end if;
  if p_level = 'province' then v_province := btrim(coalesce(p_place, '')); end if;
  if p_level = 'district' then
    if position('/' in coalesce(p_place, '')) = 0 then
      raise exception 'name the district as province/district' using errcode = '22023';
    end if;
    v_province := btrim(split_part(p_place, '/', 1));
    v_district := btrim(substr(p_place, position('/' in p_place) + 1));
  end if;

  with reached as (
    select o.id, o.name, public.allowance_used(p_limit, o.id) as used
      from public.organisations o
     where o.kind::text in ('school', 'club')
       and case p_level
             when 'organisation' then o.id = p_org
             when 'district' then lower(btrim(o.province)) = lower(v_province)
                              and lower(btrim(o.district)) = lower(v_district)
             when 'province' then lower(btrim(o.province)) = lower(v_province)
             when 'quintile' then o.kind::text = 'school' and o.quintile = p_place::int
             when 'school_type' then o.kind::text = 'school' and o.quintile is not null
                                    and case when o.quintile <= 3 then 'no_fee'
                                             else 'fee_paying' end = p_place
           end
  ), over_orgs as (
    select * from reached where p_value is not null and used > p_value
  )
  select (select count(*)::int from reached), (select count(*)::int from over_orgs),
         (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name,
                    'used', x.used) order by x.used desc, x.name), '[]'::jsonb)
            from (select * from over_orgs order by used desc, name limit 50) x)
    into v_reach, v_over, v_list;
  select a.value into v_set from public.allowance_values a
   where a.limit_id = p_limit and a.level = p_level
     and a.school_type is not distinct from case when p_level = 'school_type' then p_place end
     and a.quintile is not distinct from case when p_level = 'quintile' then p_place::int end
     and lower(a.province) is not distinct from lower(v_province)
     and lower(a.district) is not distinct from lower(v_district)
     and a.organisation_id is not distinct from case when p_level = 'organisation' then p_org end
   order by a.set_at desc limit 1;
  return jsonb_build_object('organisations', v_reach, 'over', v_over, 'over_list', v_list,
    'set_now', v_set,
    'platform', public.module_limit_at(p_limit, null, null, null, 'platform'));
end
$$;
revoke all on function public.allowance_value_preview(text, text, text, uuid, bigint)
  from public, anon;
grant execute on function public.allowance_value_preview(text, text, text, uuid, bigint)
  to authenticated;
