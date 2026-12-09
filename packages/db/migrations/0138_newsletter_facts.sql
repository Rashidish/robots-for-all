-- Newsletter NL-c1 (spec NL-5, NL-6): "Draft from this month" in the back office. The facts the
-- draft is written from, for the owner or communications only:
--   * lessons approved by a reviewer in the month (their ids; titles come from the site);
--   * competitions people can see on the site (official, or community ones the organiser made
--     public) that are open now or open in the next 60 days;
--   * results confirmed in the month for those competitions: places 1 to 3 per bracket, from the
--     leaderboard itself, so names follow its rules (a nickname a parent hid comes back empty and
--     the draft writes "Learner from <school>"). Nothing provisional or flagged.
-- Facts only: the draft is typed into the editor for a person to change, save and have approved.

create function public.newsletter_month_facts(p_month text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_results jsonb := '[]'::jsonb;
  c record;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'a month is YYYY-MM' using errcode = '22023';
  end if;
  v_from := (p_month || '-01')::date::timestamp at time zone 'Africa/Johannesburg';
  v_to := ((p_month || '-01')::date + interval '1 month')::timestamp at time zone 'Africa/Johannesburg';

  for c in
    select x.id, x.name from public.competitions x
     where (x.official or x.visibility = 'public') and x.status = 'open'
       and x.hidden_at is null and not x.needs_check
       and x.results_confirmed_at >= v_from and x.results_confirmed_at < v_to
     order by x.results_confirmed_at
  loop
    v_results := v_results || jsonb_build_object(
      'competition', c.name,
      'places', coalesce((
        select jsonb_agg(jsonb_build_object('bracket', l.bracket, 'place', l.place,
                                            'kind', l.kind, 'name', l.name,
                                            'organisation', l.organisation)
                         order by l.bracket, l.place)
          from public.competition_leaderboard(c.id) l
         where l.place between 1 and 3 and not l.provisional and not l.flagged
           and l.status = 'done'), '[]'::jsonb));
  end loop;

  return jsonb_build_object(
    'month', p_month,
    'lessons', coalesce((
      select jsonb_agg(distinct r.content_id)
        from public.content_reviews r
       where r.content_type = 'lesson' and r.decision = 'approved'
         and r.at >= v_from and r.at < v_to), '[]'::jsonb),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'opens_at', x.opens_at,
                                          'closes_at', x.closes_at, 'official', x.official)
                       order by x.opens_at)
        from public.competitions x
       where (x.official or x.visibility = 'public') and x.status = 'open'
         and x.hidden_at is null and not x.needs_check
         and x.closes_at > now() and x.opens_at < now() + interval '60 days'), '[]'::jsonb),
    'results', v_results);
end
$$;
revoke all on function public.newsletter_month_facts(text) from public, anon;
grant execute on function public.newsletter_month_facts(text) to authenticated;
