-- Competitions CPT-7 part 2 (docs/specs/competitions.md §4.6, CP-34): the sponsor report. For a
-- sponsored official competition, once results are confirmed, competition managers can print a
-- report of counts for the sponsor: entrants, schools and clubs, provinces, entrants from no-fee
-- schools (quintiles 1 to 3), certificates printed and prizes handed over. Like every impact
-- report, a count below the minimum group size (report_settings, at least 10) shows as "fewer
-- than" and no learner, school or adult is named. Page views come with statistics (CPT-6).

/** Small counts hidden: null when below the minimum group size. */
create function public.report_count(p_n bigint) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select case when p_n >= (select min_group from public.report_settings) then p_n end
$$;

create function public.sponsor_report(p_id uuid)
returns table (competition text, sponsor text, closes_at timestamptz, min_group int,
               entrants bigint, schools bigint, no_fee bigint, certificates bigint,
               prizes bigint, handed_over bigint, provinces jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if not found or not c.official or c.sponsor_id is null then
    raise exception 'only sponsored official competitions have a sponsor report' using errcode = '22023';
  end if;
  if c.results_confirmed_at is null then
    raise exception 'the report is ready once the results are confirmed' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.sponsor_report', 'competition:' || p_id, null, null, null);
  return query
    with entrants as (
      select a.id as award, a.learner_id, s.organisation_id, s.province, s.quintile
        from public.competition_awards a
        left join lateral public.learner_school(a.learner_id) s on true
       where a.competition_id = p_id and a.revoked_at is null and a.award_kind is null
    ),
    by_province as (
      select coalesce(e.province, 'unknown') as province, count(distinct e.learner_id) as n
        from entrants e group by 1
    )
    select c.name, (select s.name from public.sponsors s where s.id = c.sponsor_id), c.closes_at,
           (select r.min_group from public.report_settings r),
           public.report_count((select count(distinct learner_id) from entrants)),
           public.report_count((select count(distinct organisation_id) from entrants)),
           public.report_count((select count(distinct learner_id) from entrants
                                 where quintile between 1 and 3)),
           public.report_count((select count(*) from public.certificate_codes k
                                 join public.competition_awards a on a.id = k.competition_award_id
                                where a.competition_id = p_id)),
           (select count(*) from public.competition_prizes p where p.competition_id = p_id),
           (select count(*) from public.prize_handovers h
              join public.competition_prizes p on p.id = h.prize_id where p.competition_id = p_id),
           coalesce((select jsonb_object_agg(b.province, public.report_count(b.n))
                       from by_province b), '{}'::jsonb);
end $$;

revoke all on function public.report_count(bigint), public.sponsor_report(uuid)
  from public, anon, authenticated;
grant execute on function public.sponsor_report(uuid) to authenticated;
