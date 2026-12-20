-- The Build TB-f2: the first names in an issue, opened when it is read (docs/specs/the-build.md
-- TB-7, §6; migration 0335). The issue keeps only learner ids; the certificate service opens the
-- first names in memory for a reader of the issue, so a parent's no, a new guardian or the legal
-- switch going off takes the name out of every issue at once, past ones too.

/**
 * The learner ids an issue's "Learners who did it" stories name, in the edition a reader of
 * p_lang gets (the same choice as build_issue: that language, else English). Internal.
 */
create function public.build_issue_learners(p_month text, p_special int, p_lang text)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct (n.v #>> '{}')::uuid
    from public.newsletter_issues i,
         lateral (select case when i.learners ? p_lang then p_lang else 'en' end as l) x,
         lateral jsonb_array_elements(coalesce(i.learners -> x.l -> 'did' -> 'items', '[]'::jsonb)) d,
         lateral jsonb_array_elements(coalesce(d -> 'learners', '[]'::jsonb)) n(v)
   where i.month = p_month and i.special = p_special
     and i.status = 'published' and i.published_at <= now()
     and jsonb_typeof(n.v) = 'string'
     and (n.v #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;
revoke all on function public.build_issue_learners(text, int, text) from public, anon, authenticated;

/** May the signed-in person read this issue's names? A reader of The Build, while it is published. */
create function public.may_read_build_names(p_month text, p_special int, p_lang text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.build_reader_ok()
     and exists (select 1 from public.newsletter_issues i
                  where i.month = p_month and i.special = p_special
                    and i.status = 'published' and i.published_at <= now())
$$;
revoke all on function public.may_read_build_names(text, int, text) from public, anon;
grant execute on function public.may_read_build_names(text, int, text) to authenticated;

/**
 * The locked names of the learners an issue names who may be named now (newsletter_names_ok).
 * Service only: the certificate service opens them in memory and sends back first names.
 */
create function public.build_display_names(p_month text, p_special int, p_lang text)
returns table (learner_id uuid, certificate_name bytea, key_version int)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.certificate_name, l.certificate_name_key_version
    from public.learners l
   where l.id in (select public.build_issue_learners(p_month, p_special, p_lang))
     and public.newsletter_names_ok(l.id)
$$;
revoke all on function public.build_display_names(text, int, text) from public, anon, authenticated;
grant execute on function public.build_display_names(text, int, text) to service_role;

/**
 * The approval checks (TB-7) as in migration 0330, except that a story may now name learners
 * whose every parent said yes (newsletter_names_ok); anyone else still blocks approval.
 */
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
  -- TB-f2: a story may name a learner only when every parent said yes now (migration 0335).
  if exists (select 1 from jsonb_path_query(v.learners, 'strict $.**.learners[*]') x(id)
              where jsonb_typeof(x.id) <> 'string'
                 or (x.id #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 or not public.newsletter_names_ok(case
                      when (x.id #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then (x.id #>> '{}')::uuid end)) then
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
