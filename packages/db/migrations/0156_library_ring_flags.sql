-- Community project library PL-e3b (docs/specs/project-library.md §4a, PL-14): swapping-ring
-- flags. Two makers who give each other most of their point-giving reactions are flagged for a
-- moderator, who either removes the reactions between them (both ways, with their points; the
-- maker cards change at once) or marks the pair as fine. Nobody is told automatically; the
-- decision and its reason are in the audit log. Reactions are kept as hashes of the account
-- (0148), so a pair is shown by the credit names on their newest projects.

create table public.library_ring_reviews (
  -- The two makers' reaction hashes, in order (a < b).
  a text not null check (a ~ '^[0-9a-f]{64}$'),
  b text not null check (b ~ '^[0-9a-f]{64}$'),
  removed boolean not null,
  reason text not null check (length(btrim(reason)) between 5 and 200),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table public.library_ring_reviews enable row level security;
revoke all on public.library_ring_reviews from public, anon, authenticated;

/** A project's maker as a reaction hash (the same as library_reactor() for that account). */
create function public.library_maker_key(p public.library_projects) returns text
language sql immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(
           case when p.owner_learner is not null then 'learner:' || p.owner_learner::text
                else 'adult:' || p.owner_adult::text end, 'UTF8')), 'hex')
$$;
revoke all on function public.library_maker_key(public.library_projects) from public, anon,
  authenticated;

/**
 * Pairs of makers who gave each other at least p_min point-giving reactions each way in the last
 * p_days, when those are at least half of each one's point-giving reactions then (owners and
 * moderators). A pair marked fine shows again only with reactions newer than the review.
 */
create function public.library_ring_flags(p_days int default 30, p_min int default 5)
returns table (a text, b text, a_name text, b_name text, a_to_b int, b_to_a int,
  a_share int, b_share int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('moderator')) then
    raise exception 'only a moderator or an owner sees ring flags' using errcode = '42501';
  end if;
  return query
  with r as (
    select x.reactor, public.library_maker_key(p) as maker, x.reacted_at
      from public.library_reactions x
      join public.library_projects p on p.id = x.project
     where x.points
       and x.reacted_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
  ), given as (
    select r.reactor, count(*)::int as total from r group by r.reactor
  ), pairs as (
    select r.reactor as giver, r.maker as getter, count(*)::int as n, max(r.reacted_at) as last
      from r where r.reactor <> r.maker group by r.reactor, r.maker
  ), both_ways as (
    select x.giver as a, x.getter as b, x.n as a_to_b, y.n as b_to_a,
           greatest(x.last, y.last) as last
      from pairs x join pairs y on y.giver = x.getter and y.getter = x.giver
     where x.giver < x.getter
       and x.n >= greatest(1, coalesce(p_min, 5)) and y.n >= greatest(1, coalesce(p_min, 5))
  ), names as (
    select distinct on (public.library_maker_key(p)) public.library_maker_key(p) as maker,
           p.credit_name
      from public.library_projects p where p.published_at is not null
     order by public.library_maker_key(p), p.published_at desc
  )
  select w.a, w.b, na.credit_name, nb.credit_name, w.a_to_b, w.b_to_a,
         (100 * w.a_to_b / ga.total)::int, (100 * w.b_to_a / gb.total)::int
    from both_ways w
    join given ga on ga.reactor = w.a
    join given gb on gb.reactor = w.b
    left join names na on na.maker = w.a
    left join names nb on nb.maker = w.b
   where 2 * w.a_to_b >= ga.total and 2 * w.b_to_a >= gb.total
     and not exists (select 1 from public.library_ring_reviews v
                      where v.a = w.a and v.b = w.b and v.reviewed_at >= w.last)
   order by w.a_to_b + w.b_to_a desc;
end
$$;
revoke all on function public.library_ring_flags(int, int) from public, anon;
grant execute on function public.library_ring_flags(int, int) to authenticated;

/**
 * A moderator decides on a flagged pair: removes every reaction between them, both ways (true),
 * or marks them as fine (false). Returns how many reactions were removed. Audited.
 */
create function public.library_ring_decide(p_a text, p_b text, p_remove boolean, p_reason text)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a text := least(p_a, p_b);
  v_b text := greatest(p_a, p_b);
  v_count int := 0;
begin
  if not (public.has_role('owner') or public.has_role('moderator')) then
    raise exception 'only a moderator or an owner decides on ring flags' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'give a reason (kept in the audit log)' using errcode = '22023';
  end if;
  if p_remove then
    delete from public.library_reactions x
     using public.library_projects p
     where p.id = x.project
       and ((x.reactor = v_a and public.library_maker_key(p) = v_b)
            or (x.reactor = v_b and public.library_maker_key(p) = v_a));
    get diagnostics v_count = row_count;
  end if;
  insert into public.library_ring_reviews (a, b, removed, reason, reviewed_by)
  values (v_a, v_b, coalesce(p_remove, false), btrim(p_reason), auth.uid())
  on conflict (a, b) do update
    set removed = excluded.removed, reason = excluded.reason,
        reviewed_by = excluded.reviewed_by, reviewed_at = now();
  perform public.write_audit('library.ring', v_a || ':' || v_b, null,
    jsonb_build_object('removed', coalesce(p_remove, false), 'reactions', v_count),
    btrim(p_reason));
  return v_count;
end
$$;
revoke all on function public.library_ring_decide(text, text, boolean, text) from public, anon;
grant execute on function public.library_ring_decide(text, text, boolean, text) to authenticated;
