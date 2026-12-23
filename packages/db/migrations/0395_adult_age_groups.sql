-- Access and profile AP-b3 (docs/specs/access-and-profile.md AP-6a; impact reporting §5.1): adult
-- age groups in impact reports from the year and month the age screen keeps (AP-b1, migration
-- 0394).
--   * An adult who answered the age screen gets their age band (18-24, 25-34, 35-49, 50+) worked
--     out from the kept year and month: at once when they answer, and again before every nightly
--     stats run, so the band stays right as people get older. The age is counted from the first
--     of the birth month (the day is never kept), on South Africa's date.
--   * The worked-out band replaces the optional band the adult chose (impact reporting §5.1):
--     set_my_who keeps it, so an adult who answered can no longer pick another one.
--   * Reports read adults.age_band as before (the age_band split, groups of 10 and more): no
--     report reads the year or month, and adult_birth_months stays closed to every app role.
-- While adult_age_screen is off nothing is kept (0394), so nothing here changes. Public class.

/** The adult age band for a kept birth month on a day; null under 18. Internal. */
create function public.adult_band_from_month(p_birth_month date, p_on date) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_birth_month is null or p_on is null then null
    when extract(year from age(p_on, p_birth_month)) >= 50 then '50+'
    when extract(year from age(p_on, p_birth_month)) >= 35 then '35-49'
    when extract(year from age(p_on, p_birth_month)) >= 25 then '25-34'
    when extract(year from age(p_on, p_birth_month)) >= 18 then '18-24'
  end
$$;
revoke all on function public.adult_band_from_month(date, date) from public, anon, authenticated;

/** Today on South Africa's date. Internal. */
create function public.sa_today() returns date
language sql stable
set search_path = ''
as $$
  select (now() at time zone 'Africa/Johannesburg')::date
$$;
revoke all on function public.sa_today() from public, anon, authenticated;

/**
 * Every adult with a kept birth month gets the band it gives today. Returns how many bands
 * changed. Run before the nightly stats (build_stats) and by the service.
 */
create function public.refresh_adult_age_bands() returns int
language plpgsql security definer
set search_path = ''
as $$
declare v_n int;
begin
  update public.adults a
     set age_band = public.adult_band_from_month(b.birth_month, public.sa_today())
    from public.adult_birth_months b
   where b.user_id = a.user_id
     and a.age_band is distinct from public.adult_band_from_month(b.birth_month, public.sa_today());
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.refresh_adult_age_bands() from public, anon, authenticated;
grant execute on function public.refresh_adult_age_bands() to service_role;

/** When the age screen keeps a birth month, the adult's band follows it at once. */
create function public.adult_birth_month_band() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.adults
     set age_band = public.adult_band_from_month(new.birth_month, public.sa_today())
   where user_id = new.user_id;
  return new;
end
$$;
revoke all on function public.adult_birth_month_band() from public, anon, authenticated;

create trigger adult_birth_month_band
  after insert or update of birth_month on public.adult_birth_months
  for each row execute function public.adult_birth_month_band();

/**
 * An adult answers for themselves (0037); age and province optional. An adult who answered the
 * age screen keeps the band worked out from it, whatever band the page sends.
 */
create or replace function public.set_my_who(p_gender public.gender, p_age_band text default null,
  p_province text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_month date;
begin
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  select b.birth_month into v_month from public.adult_birth_months b where b.user_id = v_user;
  update public.adults
     set gender = p_gender,
         age_band = case
           when v_month is not null then public.adult_band_from_month(v_month, public.sa_today())
           else nullif(p_age_band, '') end,
         province = nullif(btrim(coalesce(p_province, '')), '')
   where user_id = v_user;
end
$$;

/** The nightly stats (0387), with the adults' bands brought up to date first. */
create or replace function public.build_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.refresh_adult_age_bands();
  return public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats() + public.build_learn_your_way_stats()
       + public.build_place_use_stats() + public.build_event_follow_stats();
end
$$;
revoke all on function public.build_stats() from public, anon, authenticated;
grant execute on function public.build_stats() to service_role;
