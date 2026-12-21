-- The Build TB-d1 (docs/specs/the-build.md TB-10 to TB-12): reading the learners' edition.
--   * build_shelf(lang): every published issue with a learners' edition, newest first, with its
--     number and cover picture, for My magazines.
--   * build_issue(month, special, lang): one issue's slots and pictures, for the flipbook.
-- Readers: a learner in Grade 3 or above (Junior, Grades R to 2, doesn't get The Build), or any
-- signed-in adult (teachers, parents and clubs read along). Nothing about who read what is stored:
-- the shelf of collected issues lives on the device.

/** Who may read The Build: a learner from Grade 3, or a signed-in adult. */
create function public.build_reader_ok() returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  g int;
begin
  if public.current_learner() is not null then
    select l.grade into g from public.learners l where l.id = public.current_learner();
    return coalesce(g, 0) >= 3;
  end if;
  return auth.uid() is not null and coalesce(auth.jwt() ->> 'kind', '') <> 'learner';
end
$$;

/** My magazines: published learners' editions, newest first, numbered from the first monthly issue. */
create function public.build_shelf(p_lang text default 'en')
returns table (month text, special smallint, number int, published_at timestamptz, lang text,
  cover_line text, cover text, cover_alt text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.build_reader_ok() then
    raise exception 'The Build is for learners from Grade 3 and adults' using errcode = '42501';
  end if;
  return query
    with issues as (
      select i.id, i.month, i.special, i.published_at,
             case when i.learners ? p_lang then p_lang else 'en' end as l,
             i.learners
        from public.newsletter_issues i
       where i.status = 'published'
         and i.published_at <= now()
         and (i.learners ? p_lang or i.learners ? 'en')
    ), numbered as (
      select s.*, case when s.special = 0
               then (row_number() over (partition by s.special order by s.month))::int end as n
        from issues s
    )
    select n.month, n.special, n.n, n.published_at, n.l,
           n.learners -> n.l -> 'cover' ->> 'line',
           p.data_url, p.alt
      from numbered n
      left join public.newsletter_pictures p on p.issue_id = n.id and p.slot = 'cover'
     order by n.month desc, n.special desc;
end
$$;

/** One issue for the flipbook: its slots in the reader's language (else English) and pictures. */
create function public.build_issue(p_month text, p_special int default 0, p_lang text default 'en')
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  out jsonb;
begin
  if not public.build_reader_ok() then
    raise exception 'The Build is for learners from Grade 3 and adults' using errcode = '42501';
  end if;
  select jsonb_build_object(
      'month', i.month,
      'special', i.special,
      'number', case when i.special = 0 then (
        select count(*) from public.newsletter_issues j
         where j.status = 'published' and j.published_at <= now() and j.special = 0
           and j.learners <> '{}'::jsonb and j.month <= i.month) end,
      'lang', x.l,
      'learners', i.learners -> x.l,
      'pictures', coalesce((select jsonb_object_agg(p.slot,
          jsonb_build_object('src', p.data_url, 'alt', p.alt))
        from public.newsletter_pictures p where p.issue_id = i.id), '{}'::jsonb))
    into out
    from public.newsletter_issues i,
         lateral (select case when i.learners ? p_lang then p_lang else 'en' end as l) x
   where i.month = p_month and i.special = p_special
     and i.status = 'published' and i.published_at <= now()
     and i.learners ? x.l;
  return out;
end
$$;

revoke all on function public.build_reader_ok(), public.build_shelf(text),
  public.build_issue(text, int, text) from public, anon;
grant execute on function public.build_shelf(text), public.build_issue(text, int, text)
  to authenticated;
