-- Community project library PL-e3a (docs/specs/project-library.md §4a "Safety and wellbeing",
-- PL-15): a certificate and a notice when a maker reaches a level or a title.
--
-- * Titles get badges too (Trailblazer, Pioneer, Visionary, Legend; Spark is where everyone
--   starts), shown with the level badges on My projects.
-- * The files service's hourly job calls library_maker_sweep(), which records each badge a maker
--   has newly reached (levels, titles and Featured Maker) once, in library_maker_awards:
--   - the maker sees it as news on My projects until they close it;
--   - a learner's badge is also a badge award (badge_awards), so their parent or guardian and
--     their teacher can print its certificate as for any badge (certificate service, 0023), when
--     the learner has learning-record consent;
--   - each of a learner's parents and guardians gets a note in their inbox (kind 'badge', the body
--     the badge id, as for parent badges in 0067), sent on their channels within the caps.
-- * A badge is reached once: going down a title later (a setting changed, a project removed)
--   never takes a badge or certificate away, and it is never announced twice.

create table public.library_maker_awards (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  badge text not null check (badge ~ '^(level|title)-[a-z]+$' or badge = 'featured-maker'),
  reached_at timestamptz not null default now(),
  seen_at timestamptz,
  check ((learner_id is null) <> (user_id is null))
);
create unique index library_maker_awards_learner on public.library_maker_awards (learner_id, badge)
  where learner_id is not null;
create unique index library_maker_awards_adult on public.library_maker_awards (user_id, badge)
  where user_id is not null;
alter table public.library_maker_awards enable row level security;
revoke all on public.library_maker_awards from public, anon, authenticated;

/** Every maker badge one maker has reached now (levels, titles, Featured Maker). */
create function public.library_maker_badges_of(p_learner uuid, p_adult uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  with c as (select public.library_maker_card(p_learner, p_adult) as card)
  select array(
    select ('{level-tinkerer,level-builder,level-maker,level-engineer,level-inventor}'::text[])[n]
      from c, generate_series(1, 5) n where n <= (c.card ->> 'level')::int
    union all
    select ('{title-trailblazer,title-pioneer,title-visionary,title-legend}'::text[])[n]
      from c, generate_series(1, 4) n where n <= (c.card ->> 'title')::int
    union all
    select 'featured-maker' where exists (
      select 1 from public.library_featured f
        join public.library_projects p on p.id = f.project_id
       where p.status <> 'removed' and f.month <= now()::date
         and ((p_learner is not null and p.owner_learner = p_learner)
              or (p_adult is not null and p.owner_adult = p_adult)))
  )
$$;
revoke all on function public.library_maker_badges_of(uuid, uuid) from public, anon,
  authenticated;

/**
 * Records the badges makers newly reached, awards a learner's as badges (certificates) and tells
 * their parents (the service role only: the files service's hourly job). Returns how many.
 */
create function public.library_maker_sweep() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  m record;
  b text;
  v_count int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('library_maker_sweep'));
  for m in
    select distinct p.owner_learner, p.owner_adult from public.library_projects p
     where p.published_at is not null and p.status <> 'removed'
  loop
    foreach b in array public.library_maker_badges_of(m.owner_learner, m.owner_adult) loop
      insert into public.library_maker_awards (learner_id, user_id, badge)
      values (m.owner_learner, m.owner_adult, b)
      on conflict do nothing;
      if not found then
        continue;
      end if;
      v_count := v_count + 1;
      if m.owner_learner is not null then
        if public.has_consent(m.owner_learner, 'record') then
          insert into public.badge_awards (learner_id, badge_id, rule_version)
          values (m.owner_learner, b, 'library-maker-1')
          on conflict (learner_id, badge_id) do nothing;
        end if;
        insert into public.parent_messages (user_id, kind, learner_id, body, language)
        select g.user_id, 'badge', m.owner_learner, b,
               coalesce((select x.language from public.parent_messages x
                          where x.user_id = g.user_id order by x.created_at desc limit 1), 'en')
          from public.learner_guardians g
         where g.learner_id = m.owner_learner;
      end if;
    end loop;
  end loop;
  return v_count;
end
$$;
revoke all on function public.library_maker_sweep() from public, anon, authenticated;
grant execute on function public.library_maker_sweep() to service_role;

/** The signed-in maker's badges they haven't closed yet (news on My projects), newest first. */
create function public.my_maker_news() returns table (badge text, reached_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select a.badge, a.reached_at from public.library_maker_awards a
   where a.seen_at is null
     and ((public.current_learner() is not null and a.learner_id = public.current_learner())
          or (public.current_adult() is not null and a.user_id = public.current_adult()))
   order by a.reached_at desc, a.badge
$$;
revoke all on function public.my_maker_news() from public, anon;
grant execute on function public.my_maker_news() to authenticated;

/** The maker closes their news. */
create function public.my_maker_news_seen() returns void
language sql security definer
set search_path = ''
as $$
  update public.library_maker_awards a set seen_at = now()
   where a.seen_at is null
     and ((public.current_learner() is not null and a.learner_id = public.current_learner())
          or (public.current_adult() is not null and a.user_id = public.current_adult()))
$$;
revoke all on function public.my_maker_news_seen() from public, anon;
grant execute on function public.my_maker_news_seen() to authenticated;

/** The maker badges the caller earned (as in 0153), now with the title badges. */
create or replace function public.my_library_badges()
returns table (badge text, project_id text, title text, month date)
language sql stable security definer
set search_path = ''
as $$
  with c as (
    select public.library_maker_card(public.current_learner(), public.current_adult()) as card
     where public.current_learner() is not null or public.current_adult() is not null
  )
  select b.badge, b.project_id, b.title, b.month from (
    select ('{title-legend,title-visionary,title-pioneer,title-trailblazer}'::text[])[5 - n]
             as badge, null::text as project_id, null::text as title, null::date as month,
           0 as sort, n
      from c, generate_series(1, 4) n
     where n <= (c.card ->> 'title')::int
    union all
    select ('{level-inventor,level-engineer,level-maker,level-builder,level-tinkerer}'::text[])
             [6 - n], null, null, null, 1, n
      from c, generate_series(1, 5) n
     where n <= (c.card ->> 'level')::int
    union all
    select 'featured-maker', p.id, p.title, f.month, 2, 0
      from public.library_featured f
      join public.library_projects p on p.id = f.project_id
     where (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
       and p.status <> 'removed'
       and f.month <= now()::date
  ) b
  order by b.sort, b.n desc, b.month desc, b.project_id
$$;
