-- Parent engagement PE-f part 1 (docs/specs/parent-engagement.md PE-18, PE-18a; owner decisions
-- 2026-12-05): badges for parents, earned on trust and made for showing.
--   * Curious parent: 4 weekly questions answered with *We did it*;
--   * Home builder: the parent ticks "We built it together" on a lesson's Try at home page;
--   * Showcase supporter: the parent says Yes to "Did you go to a school showcase or competition?"
--     (and, if they want, whether they enjoyed it: counted anonymously);
--   * Steady supporter: answered all but two of the weekly questions sent in one school term
--     (at least five were sent, and the term has ended). Term dates: set in the back office.
-- Badges show on the parent's account, on their child's page ("Your grown-up earned …", never a
-- name) and on a public page only while the parent shares it, with the name they type or none.
-- Earning one puts a note in the parent's inbox (kind 'badge', the body is the badge id; the
-- inbox and the notify service turn it into words in the parent's language).

-- --- School terms (back office: Communications → School terms) ------------------------------

create table public.school_terms (
  year int not null check (year between 2024 and 2100),
  term int not null check (term between 1 and 4),
  starts date not null,
  ends date not null,
  primary key (year, term),
  check (starts < ends),
  check (extract(year from starts) = year)
);
alter table public.school_terms enable row level security;
revoke all on public.school_terms from anon, authenticated;

create function public.school_terms_read() returns table (year int, term int, starts date, ends date)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications can see the school terms' using errcode = '42501';
  end if;
  return query select t.year, t.term, t.starts, t.ends from public.school_terms t
    order by t.year desc, t.term;
end
$$;

/** Saves (or removes, when both dates are null) one term's dates. Audited. */
create function public.school_term_save(p_year int, p_term int, p_starts date, p_ends date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications can set the school terms' using errcode = '42501';
  end if;
  select to_jsonb(t) into v_before from public.school_terms t where t.year = p_year and t.term = p_term;
  if p_starts is null and p_ends is null then
    delete from public.school_terms t where t.year = p_year and t.term = p_term;
  else
    if exists (select 1 from public.school_terms t
                where not (t.year = p_year and t.term = p_term)
                  and daterange(t.starts, t.ends, '[]') && daterange(p_starts, p_ends, '[]')) then
      raise exception 'terms must not overlap' using errcode = '22023';
    end if;
    insert into public.school_terms (year, term, starts, ends)
      values (p_year, p_term, p_starts, p_ends)
      on conflict (year, term) do update set starts = excluded.starts, ends = excluded.ends;
  end if;
  perform public.write_audit('terms.save', p_year::text || '-' || p_term::text, v_before,
    case when p_starts is null and p_ends is null then null
         else jsonb_build_object('starts', p_starts, 'ends', p_ends) end, null);
end
$$;

-- --- What parents tick, and what they earned ----------------------------------------------

create table public.parent_home_builds (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null check (lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  built_on date not null default (now() at time zone 'Africa/Johannesburg')::date,
  primary key (user_id, lesson_id)
);

create table public.parent_showcases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  went boolean not null,
  enjoyed boolean,
  answered_at timestamptz not null default now(),
  check (went or enjoyed is null)
);
create index parent_showcases_user on public.parent_showcases (user_id);

create table public.parent_badge_awards (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_id text not null check (badge_id in
    ('curious-parent', 'home-builder', 'showcase-supporter', 'steady-supporter')),
  awarded_at timestamptz not null default now(),
  -- Shared on /badge/?c=<code> while set; stopping sharing clears all three at once.
  share_code text unique check (share_code is null or share_code ~ '^[0-9a-f]{16}$'),
  share_name text check (share_name is null or char_length(btrim(share_name)) between 1 and 60),
  shared_at timestamptz,
  primary key (user_id, badge_id),
  check ((share_code is null) = (shared_at is null)),
  check (share_code is not null or share_name is null)
);

alter table public.parent_home_builds enable row level security;
alter table public.parent_showcases enable row level security;
alter table public.parent_badge_awards enable row level security;
revoke all on public.parent_home_builds, public.parent_showcases, public.parent_badge_awards
  from anon, authenticated;

-- --- Awarding -------------------------------------------------------------------------------

/** Steady supporter: a school term that has ended, with at least five questions sent and all
 * but two of them answered. */
create function public.parent_steady_term(p_user uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select t.year::text || '-' || t.term::text
    from public.school_terms t
    cross join lateral (
      select count(*) as sent, count(m.reply) as answered
        from public.parent_messages m
       where m.user_id = p_user and m.kind = 'question'
         and (m.created_at at time zone 'Africa/Johannesburg')::date between t.starts and t.ends
    ) q
   where t.ends < (now() at time zone 'Africa/Johannesburg')::date
     and q.sent >= 5 and q.answered >= q.sent - 2
   order by t.ends
   limit 1
$$;

/** Gives the parent every badge they have earned and not yet got; each new one goes in their
 * inbox. Returns the new badge ids. */
create function public.award_parent_badges(p_user uuid) returns text[]
language plpgsql security definer
set search_path = ''
as $$
declare
  v_earned text[] := '{}';
  v_new text[];
  v_lang text;
begin
  if (select count(*) from public.parent_messages m
       where m.user_id = p_user and m.kind = 'question' and m.reply = 'did_it') >= 4 then
    v_earned := array_append(v_earned, 'curious-parent');
  end if;
  if exists (select 1 from public.parent_home_builds h where h.user_id = p_user) then
    v_earned := array_append(v_earned, 'home-builder');
  end if;
  if exists (select 1 from public.parent_showcases s where s.user_id = p_user and s.went) then
    v_earned := array_append(v_earned, 'showcase-supporter');
  end if;
  if public.parent_steady_term(p_user) is not null then
    v_earned := array_append(v_earned, 'steady-supporter');
  end if;
  with ins as (
    insert into public.parent_badge_awards (user_id, badge_id)
      select p_user, b from unnest(v_earned) b
      on conflict do nothing
      returning badge_id
  )
  select coalesce(array_agg(badge_id order by badge_id), '{}') into v_new from ins;
  if cardinality(v_new) > 0 then
    -- The language of the parent's newest weekly question, else English.
    select coalesce((select m.language from public.parent_messages m
                      where m.user_id = p_user order by m.created_at desc limit 1), 'en')
      into v_lang;
    insert into public.parent_messages (user_id, kind, body, language)
      select p_user, 'badge', b, v_lang from unnest(v_new) b;
  end if;
  return v_new;
end
$$;

-- *We did it* counts at once (Curious parent).
create function public.parent_reply_awards() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind = 'question' and new.reply is not distinct from 'did_it'
     and old.reply is distinct from 'did_it' then
    perform public.award_parent_badges(new.user_id);
  end if;
  return new;
end
$$;
create trigger parent_reply_awards after update of reply on public.parent_messages
  for each row execute function public.parent_reply_awards();

-- --- What the parent does -------------------------------------------------------------------

/** The parent's badges, what each needs and whether it is shared (Your account → Badges). */
create function public.my_parent_badges() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if v_user is null or not public.is_parent() then
    return jsonb_build_object('is_parent', false);
  end if;
  -- Steady supporter is earned when a term ends, so look each time the page opens.
  perform public.award_parent_badges(v_user);
  return jsonb_build_object(
    'is_parent', true,
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object('badge_id', a.badge_id, 'awarded_at', a.awarded_at,
               'share_code', a.share_code, 'share_name', a.share_name) order by a.awarded_at)
        from public.parent_badge_awards a where a.user_id = v_user), '[]'::jsonb),
    'did_it', (select count(*) from public.parent_messages m
                where m.user_id = v_user and m.kind = 'question' and m.reply = 'did_it'),
    'home_builds', (select count(*) from public.parent_home_builds h where h.user_id = v_user),
    'showcase', (select jsonb_build_object('went', s.went, 'enjoyed', s.enjoyed)
                   from public.parent_showcases s where s.user_id = v_user
                  order by s.answered_at desc limit 1)
  );
end
$$;

/** "We built it together" on a lesson's Try at home page (Home builder). */
create function public.parent_home_built(p_lesson text) returns text[]
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if v_user is null or not public.is_parent() then
    raise exception 'only a parent or guardian can tick this' using errcode = '42501';
  end if;
  insert into public.parent_home_builds (user_id, lesson_id) values (v_user, p_lesson)
    on conflict do nothing;
  return public.award_parent_badges(v_user);
end
$$;

/** Which lessons this parent ticked "We built it together" on. */
create function public.my_home_builds() returns table (lesson_id text, built_on date)
language sql stable security definer
set search_path = ''
as $$
  select h.lesson_id, h.built_on from public.parent_home_builds h
   where h.user_id = public.current_adult() order by h.built_on
$$;

/** "Did you go to a school showcase or competition?" and "Did you enjoy it?" (Showcase supporter). */
create function public.parent_showcase(p_went boolean, p_enjoyed boolean) returns text[]
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if v_user is null or not public.is_parent() then
    raise exception 'only a parent or guardian can answer this' using errcode = '42501';
  end if;
  if p_went is null then
    raise exception 'answer Yes or No' using errcode = '22023';
  end if;
  -- One answer a day is enough to count.
  delete from public.parent_showcases s
   where s.user_id = v_user
     and (s.answered_at at time zone 'Africa/Johannesburg')::date
         = (now() at time zone 'Africa/Johannesburg')::date;
  insert into public.parent_showcases (user_id, went, enjoyed)
    values (v_user, p_went, case when p_went then p_enjoyed end);
  return public.award_parent_badges(v_user);
end
$$;

/** Shares a badge on a public page (with the name the parent types, or none); returns the code.
 * Sharing again changes the name and keeps the link. */
create function public.parent_badge_share(p_badge text, p_name text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
  v_code text;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  update public.parent_badge_awards a
     set share_code = coalesce(a.share_code, left(replace(gen_random_uuid()::text, '-', ''), 16)),
         shared_at = coalesce(a.shared_at, now()),
         share_name = v_name
   where a.user_id = v_user and a.badge_id = p_badge
   returning a.share_code into v_code;
  if v_code is null then
    raise exception 'you have not earned this badge' using errcode = '22023';
  end if;
  return v_code;
end
$$;

/** Stops sharing: the public page goes at once, and the name with it. */
create function public.parent_badge_unshare(p_badge text) returns void
language sql security definer
set search_path = ''
as $$
  update public.parent_badge_awards a
     set share_code = null, shared_at = null, share_name = null
   where a.user_id = public.current_adult() and a.badge_id = p_badge
$$;

/** The public badge page (/badge/?c=): only the badge, the date and the name the parent typed. */
create function public.shared_parent_badge(p_code text)
returns table (badge_id text, awarded_at date, share_name text)
language sql stable security definer
set search_path = ''
as $$
  select a.badge_id, (a.awarded_at at time zone 'Africa/Johannesburg')::date, a.share_name
    from public.parent_badge_awards a
   where p_code ~ '^[0-9a-f]{16}$' and a.share_code = p_code
$$;

/** A learner's page: the badges their grown-ups earned (never who, never a name). */
create function public.grown_up_badges() returns table (badge_id text, awarded_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select a.badge_id, min(a.awarded_at)
    from public.learner_guardians g
    join public.parent_badge_awards a on a.user_id = g.user_id
   where g.learner_id = public.current_learner()
   group by a.badge_id
   order by min(a.awarded_at)
$$;

revoke all on function public.school_terms_read(), public.school_term_save(int, int, date, date),
  public.parent_steady_term(uuid), public.award_parent_badges(uuid),
  public.parent_reply_awards(), public.my_parent_badges(), public.parent_home_built(text),
  public.my_home_builds(), public.parent_showcase(boolean, boolean),
  public.parent_badge_share(text, text), public.parent_badge_unshare(text),
  public.shared_parent_badge(text), public.grown_up_badges() from public, anon, authenticated;
grant execute on function public.school_terms_read(), public.school_term_save(int, int, date, date),
  public.my_parent_badges(), public.parent_home_built(text), public.my_home_builds(),
  public.parent_showcase(boolean, boolean), public.parent_badge_share(text, text),
  public.parent_badge_unshare(text), public.grown_up_badges() to authenticated;
grant execute on function public.shared_parent_badge(text) to anon, authenticated;
grant execute on function public.award_parent_badges(uuid), public.parent_steady_term(uuid)
  to service_role;
