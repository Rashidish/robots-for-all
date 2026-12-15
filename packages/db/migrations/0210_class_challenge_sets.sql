-- Try it challenges set for a class (machines spec TI-14, TI-c2c1): a teacher or coach sets Try it
-- challenges for a class; a parent for their family group (a family group is a class too, with
-- its guardians as staff). Stored on the class, never on a child: only challenge ids, the one
-- target the whole class works to (or none, so each learner gets their own), who set them and
-- when. Learners see their classes' sets in Try it, marked "Set for you". Handing in the solved
-- settings and a snapshot follows in TI-c2c2.

create table public.class_challenge_sets (
  class_id uuid not null references public.classes (id) on delete cascade,
  challenge_id text not null
    check (challenge_id ~ '^[a-z]+(_[a-z]+)*$' and length(challenge_id) <= 30),
  -- One of the challenge's targets (checked on the page, which knows the challenge), or null.
  target numeric check (target between -100000 and 100000),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (class_id, challenge_id)
);

alter table public.class_challenge_sets enable row level security;
create policy class_challenge_sets_staff_read on public.class_challenge_sets for select
  to authenticated using (public.is_class_staff(class_id));
revoke all on public.class_challenge_sets from public, anon, authenticated;
grant select on public.class_challenge_sets to authenticated;

/**
 * Replaces a class's set challenges: p_list is a list of {"challenge": id, "target": n or null}.
 * The class's teachers and coaches, or a family group's guardians, only.
 */
create function public.set_class_challenges(p_class uuid, p_list jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only this class''s teachers, coaches or guardians can set challenges'
      using errcode = '42501';
  end if;
  if jsonb_typeof(p_list) <> 'array' or jsonb_array_length(p_list) > 20 then
    raise exception 'a list of at most 20 challenges' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_list) e
              where jsonb_typeof(e -> 'target') not in ('number', 'null')
                and e ? 'target') then
    raise exception 'a target is a number or nothing' using errcode = '22023';
  end if;
  delete from public.class_challenge_sets where class_id = p_class;
  insert into public.class_challenge_sets (class_id, challenge_id, target, set_by)
  select p_class, e ->> 'challenge', (e ->> 'target')::numeric, v_user
    from jsonb_array_elements(p_list) e;
end
$$;

/**
 * For a learner's own session: the challenges set for any of their classes. When two classes set
 * the same challenge, the latest set wins.
 */
create function public.my_challenge_sets()
returns table (challenge_id text, target numeric)
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_learner();
begin
  return query
    select distinct on (s.challenge_id) s.challenge_id, s.target
      from public.class_challenge_sets s
      join public.class_learners cl on cl.class_id = s.class_id
     where v is not null and cl.learner_id = v
     order by s.challenge_id, s.set_at desc;
end
$$;

revoke all on function public.set_class_challenges(uuid, jsonb), public.my_challenge_sets()
  from public, anon;
grant execute on function public.set_class_challenges(uuid, jsonb), public.my_challenge_sets()
  to authenticated;
