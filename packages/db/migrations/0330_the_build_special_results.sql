-- The Build · special edition results (docs/specs/the-build.md TB-21, TB-i2b): "Draft from the
-- competition" in the back office fills the results table, every team and the record to beat
-- from a competition's public leaderboard, and approving the issue checks the results again, so
-- they match the leaderboard exactly. Names follow the magazine's rule (TB-3): a team's name, and
-- otherwise "Learner from <school>", never a learner's own nickname.
--   * newsletter_special_competitions(): competitions a special edition can be about (public or
--     official, results confirmed, not hidden), newest first.
--   * newsletter_special_facts(id): one of them with its leaderboard rows.
--   * newsletter_special_mismatch(slots): what is wrong with a special edition's results, or null.

/** Competitions a special edition can report: public or official, confirmed, not hidden. */
create function public.newsletter_special_competitions() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
             'date', (c.closes_at at time zone 'Africa/Johannesburg')::date, 'world', c.world_id)
             order by c.results_confirmed_at desc)
      from public.competitions c
     where (c.official or c.visibility = 'public') and c.hidden_at is null and not c.needs_check
       and c.results_confirmed_at is not null
       and c.results_confirmed_at > now() - interval '120 days'), '[]'::jsonb);
end
$$;

-- A competition's finished, confirmed rows as the magazine may use them.
create function public.newsletter_special_rows(p_id uuid)
returns table (bracket text, place int, kind text, name text, organisation text, time_ms int,
  score int)
language sql stable security definer
set search_path = ''
as $$
  select b.bracket, b.place, b.kind, b.name, b.organisation, b.time_ms, b.score
    from public.competition_leaderboard(p_id) b
   where b.status = 'done' and not b.provisional and not b.flagged
$$;

/** One competition for a special edition: its name, day, world, brackets and leaderboard rows. */
create function public.newsletter_special_facts(p_competition uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  select * into c from public.competitions x
   where x.id = p_competition and (x.official or x.visibility = 'public')
     and x.hidden_at is null and not x.needs_check and x.results_confirmed_at is not null;
  if c.id is null then
    raise exception 'that competition isn''t public with confirmed results' using errcode = '22023';
  end if;
  return jsonb_build_object('id', c.id, 'name', c.name,
    'date', (c.closes_at at time zone 'Africa/Johannesburg')::date, 'world', c.world_id,
    'brackets', to_jsonb(c.brackets),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.bracket, r.place)
                        from public.newsletter_special_rows(c.id) r), '[]'::jsonb));
end
$$;

-- "0:06.2", as packages/thebuild clock(): tenths, rounded.
create function public.newsletter_clock(p_ms int) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_ms is null then '' else
    (round(p_ms / 100.0)::int / 600)::text || ':'
    || lpad(to_char((round(p_ms / 100.0)::int % 600) / 10.0, 'FM990.0'), 4, '0') end
$$;

/**
 * What is wrong with a special edition's results, or null: no competition to check them against,
 * a competition that isn't public with confirmed results, or rows that differ from its
 * leaderboard (the top 12 of the bracket, in order; a learner's nickname never shown).
 */
create function public.newsletter_special_mismatch(p_slots jsonb) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  cid text := p_slots -> 'event' ->> 'competition';
  br text := p_slots -> 'event' ->> 'bracket';
  stored jsonb := coalesce(p_slots -> 'run' -> 'results', '[]'::jsonb);
  r record;
  s jsonb;
  i int := 0;
begin
  if cid is null or br is null
     or cid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return 'the special edition''s results need their competition (Draft from the competition)';
  end if;
  if not exists (select 1 from public.competitions c
                  where c.id = cid::uuid and (c.official or c.visibility = 'public')
                    and c.hidden_at is null and not c.needs_check
                    and c.results_confirmed_at is not null) then
    return 'the special edition''s competition isn''t public with confirmed results';
  end if;
  for r in select x.* from public.newsletter_special_rows(cid::uuid) x
            where x.bracket = br order by x.place limit 12 loop
    s := stored -> i;
    i := i + 1;
    if s is null
       or (s ->> 'rank') is distinct from r.place::text
       or (s ->> 'where') is distinct from coalesce(r.organisation, '')
       or (s ->> 'time') is distinct from public.newsletter_clock(r.time_ms)
       or (s ->> 'points') is distinct from coalesce(r.score::text, '')
       or (r.kind = 'team' and r.name is not null and (s ->> 'team') is distinct from r.name)
       or (not (r.kind = 'team' and r.name is not null)
           and ((s ->> 'team') = r.name or coalesce(s ->> 'team', '') = '')) then
      return 'the special edition''s results don''t match the public leaderboard';
    end if;
  end loop;
  if jsonb_array_length(stored) <> i or i = 0 then
    return 'the special edition''s results don''t match the public leaderboard';
  end if;
  return null;
end
$$;

create or replace function public.newsletter_learners_problems(p_issue uuid) returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  out text[] := '{}';
  href text;
  total bigint;
  edition record;
  msg text;
begin
  select * into v from public.newsletter_issues where id = p_issue;
  if v.id is null then
    return array['no such issue'];
  end if;
  if not v.learners ? 'en' then
    return array['the learners'' edition needs English'];
  end if;
  for href in select jsonb_path_query(v.learners, 'strict $.**.href') #>> '{}' loop
    if href is null or href !~ '^/(?![/\\])[^[:space:]<>"]*$' then
      out := array_append(out, 'a link off our app'::text);
      exit;
    end if;
  end loop;
  if jsonb_path_exists(v.learners, 'strict $.**.learners[*]') then
    out := array_append(out, 'a learner''s name without each parent''s opt-in'::text);
  end if;
  if exists (select 1 from public.newsletter_pictures p where p.issue_id = p_issue and p.face) then
    out := array_append(out, 'a picture marked as showing a face'::text);
  end if;
  if v.special > 0 then
    -- A special edition (TB-21) is four pages: only the cover picture, which may be the month's.
    if not exists (select 1 from public.newsletter_pictures p
                    where p.issue_id = p_issue and p.slot = 'cover') then
      out := array_append(out, 'the cover picture'::text);
    end if;
    if exists (select 1 from jsonb_each(v.learners) e
                where e.value ->> 'kind' is distinct from 'special') then
      out := array_append(out, 'a special edition in the monthly format'::text);
    end if;
    -- The results, every language: exactly the public leaderboard of the competition and
    -- bracket they were drafted from (TB-i2b, migration 0330).
    for edition in select j.value from jsonb_each(v.learners) j
                    where j.value ->> 'kind' = 'special' loop
      msg := public.newsletter_special_mismatch(edition.value);
      if msg is not null and not (msg = any(out)) then
        out := array_append(out, msg);
      end if;
    end loop;
  else
    if (select count(*) from public.newsletter_pictures p
         where p.issue_id = p_issue and p.slot in ('cover', 'robot', 'story')) < 3 then
      out := array_append(out, 'the cover, robot and story pictures'::text);
    end if;
    if exists (select 1 from jsonb_each(v.learners) e where e.value ->> 'kind' = 'special') then
      out := array_append(out, 'a monthly issue in the special edition format'::text);
    end if;
  end if;
  select coalesce(sum(p.bytes), 0) + length(v.learners::text) into total
    from public.newsletter_pictures p where p.issue_id = p_issue;
  if total > 1500000 then
    out := array_append(out, 'over 1.5 MB'::text);
  end if;
  return out;
end
$$;

revoke all on function public.newsletter_special_competitions(),
  public.newsletter_special_facts(uuid), public.newsletter_special_rows(uuid),
  public.newsletter_special_mismatch(jsonb), public.newsletter_clock(int) from public, anon;
grant execute on function public.newsletter_special_competitions(),
  public.newsletter_special_facts(uuid) to authenticated;
