-- The Build · special edition (docs/specs/the-build.md TB-21): four A5 pages after a big event,
-- saved in the same learners column as the monthly edition, each language marked kind "special".
-- The checks that block approval whoever calls now ask a special edition for its cover picture
-- only, and refuse an issue whose format doesn't match its kind (monthly or special). The slot
-- limits, the published world and the match with the public leaderboard are checked by the back
-- office (packages/thebuild/src/special.ts).

create or replace function public.newsletter_learners_problems(p_issue uuid) returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  out text[] := '{}';
  href text;
  total bigint;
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
