-- CAPS reference (docs/specs/caps-reference.md §4, CR-5): AI-suggested CAPS codes.
--
-- An editor asks for suggestions for one lesson (or a batch). The request holds only the lesson's
-- own words (title, outcomes, body: lessons hold no learner data) and the reference codes that
-- fit its grades. The helper service takes waiting requests every few minutes, asks the AI to
-- pick only from those codes with a one-line reason each, and records the answer here. This
-- database drops any code outside the offered list, so the AI can never invent one. A person
-- ticks the codes to keep; saving is a pull request that goes through the normal review.
--
-- Cost: at most 200 requests a day for the whole site, and the helper's monthly budget applies
-- (the helper skips the job when the month's budget is spent).

create table public.caps_suggestions (
  id uuid primary key default gen_random_uuid(),
  lesson_id text not null check (lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  grades int[] not null check (cardinality(grades) between 1 and 10),
  words text not null check (length(words) between 20 and 20000),
  offered text[] not null check (cardinality(offered) between 1 and 100),
  batch uuid,
  status text not null default 'waiting' check (status in ('waiting', 'taken', 'done', 'failed')),
  codes jsonb,
  model text,
  requested_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  taken_at timestamptz,
  finished_at timestamptz
);
create index caps_suggestions_lesson on public.caps_suggestions (lesson_id, created_at desc);
create index caps_suggestions_waiting on public.caps_suggestions (created_at)
  where status in ('waiting', 'taken');
alter table public.caps_suggestions enable row level security;

/** The most suggestion requests a day for the whole site (spec §4: a cost cap per day). */
create function public.caps_suggest_daily_cap() returns int
language sql immutable as $$ select 200 $$;

/** Content editors and owners ask for suggestions (the people who pick codes). */
create function public.caps_can_suggest() returns boolean
language sql stable security definer
set search_path = ''
as $$ select public.has_role('content_editor') or public.has_role('owner') $$;

/**
 * Ask for suggestions for one lesson. Returns the request's id. A lesson already waiting keeps
 * its request (no duplicates); the daily cap refuses the rest.
 */
create function public.caps_suggest_request(p_lesson text, p_grades int[], p_words text,
  p_offered text[], p_batch uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.caps_can_suggest() then
    raise exception 'only content editors and owners ask for CAPS suggestions'
      using errcode = '42501';
  end if;
  select id into v_id from public.caps_suggestions
   where lesson_id = p_lesson and status in ('waiting', 'taken');
  if v_id is not null then return v_id; end if;
  if (select count(*) from public.caps_suggestions
       where created_at > date_trunc('day', now())) >= public.caps_suggest_daily_cap() then
    raise exception 'the daily limit for CAPS suggestions is reached; try again tomorrow'
      using errcode = 'P0001';
  end if;
  insert into public.caps_suggestions (lesson_id, grades, words, offered, batch)
    values (p_lesson, p_grades, p_words, p_offered, p_batch)
    returning id into v_id;
  perform public.write_audit('caps.suggest', p_lesson, null,
    jsonb_build_object('batch', p_batch, 'offered', cardinality(p_offered)), null);
  return v_id;
end $$;

/** The latest suggestion for each of these lessons (the editor's view). */
create function public.caps_suggestions_for(p_lessons text[])
returns table (id uuid, lesson_id text, status text, codes jsonb, model text,
  created_at timestamptz, finished_at timestamptz, batch uuid)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.caps_can_suggest() then
    raise exception 'only content editors and owners read CAPS suggestions'
      using errcode = '42501';
  end if;
  return query
    select distinct on (s.lesson_id) s.id, s.lesson_id, s.status, s.codes, s.model,
      s.created_at, s.finished_at, s.batch
      from public.caps_suggestions s
     where s.lesson_id = any(p_lessons)
     order by s.lesson_id, s.created_at desc;
end $$;

/** A batch's suggestions (the batch pull request is made from the finished ones). */
create function public.caps_batch(p_batch uuid)
returns table (lesson_id text, status text, codes jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.caps_can_suggest() then
    raise exception 'only content editors and owners read CAPS suggestions'
      using errcode = '42501';
  end if;
  return query select s.lesson_id, s.status, s.codes from public.caps_suggestions s
    where s.batch = p_batch order by s.lesson_id;
end $$;

/** The helper service takes waiting requests (a taken one comes back after 15 minutes). */
create function public.caps_suggest_take(p_limit int default 5)
returns table (id uuid, grades int[], words text, offered text[])
language plpgsql security definer
set search_path = ''
as $$
begin
  return query
    with picked as (
      select s.id from public.caps_suggestions s
       where s.status = 'waiting'
          or (s.status = 'taken' and s.taken_at < now() - interval '15 minutes')
       order by s.created_at
       limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update skip locked
    )
    update public.caps_suggestions s set status = 'taken', taken_at = now()
      from picked where s.id = picked.id
    returning s.id, s.grades, s.words, s.offered;
end $$;

/**
 * The helper records the answer: a list of { code, reason }. Codes outside the offered list, and
 * repeats, are dropped here; reasons are cut to 200 characters. A null answer marks it failed.
 */
create function public.caps_suggest_record(p_id uuid, p_codes jsonb, p_model text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.caps_suggestions;
  v_kept jsonb;
begin
  select * into v from public.caps_suggestions where id = p_id for update;
  if v.id is null or v.status <> 'taken' then return; end if;
  if p_codes is null or jsonb_typeof(p_codes) <> 'array' then
    update public.caps_suggestions set status = 'failed', finished_at = now(), model = p_model
      where id = p_id;
    return;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'reason', c.reason)
           order by c.n), '[]'::jsonb)
    into v_kept
    from (
      select distinct on (e->>'code') e->>'code' as code,
             left(coalesce(e->>'reason', ''), 200) as reason, n
        from jsonb_array_elements(p_codes) with ordinality as x(e, n)
       where jsonb_typeof(e) = 'object' and (e->>'code') = any(v.offered)
       order by e->>'code', n
    ) c;
  update public.caps_suggestions
     set status = 'done', codes = v_kept, model = p_model, finished_at = now()
   where id = p_id;
end $$;

revoke all on function public.caps_can_suggest(), public.caps_suggest_request(text, int[], text,
  text[], uuid), public.caps_suggestions_for(text[]), public.caps_batch(uuid),
  public.caps_suggest_take(int), public.caps_suggest_record(uuid, jsonb, text),
  public.caps_suggest_daily_cap() from public, anon;
grant execute on function public.caps_suggest_request(text, int[], text, text[], uuid),
  public.caps_suggestions_for(text[]), public.caps_batch(uuid) to authenticated;
revoke all on function public.caps_suggest_take(int), public.caps_suggest_record(uuid, jsonb, text)
  from authenticated;
grant execute on function public.caps_suggest_take(int),
  public.caps_suggest_record(uuid, jsonb, text) to service_role;
