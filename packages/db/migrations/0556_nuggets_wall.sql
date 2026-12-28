-- Nuggets NG-e1 (docs/specs/nuggets.md NG-31 and NG-35 to NG-39): the wall of fame's class and
-- club boards in the database. Public class. The pages, sending stars from the phone and the
-- parent's and teacher's switches on screen are NG-e2.
--   * nugget_stars: a signed-in learner's best stars (1–3) and smallest working program per
--     Nugget, sent from the phone (perhaps later, offline first, NG-2), with the parent's
--     'record' consent; stars never go down. Read by the learner, the parent and the class's
--     teachers (the rule of migration 0208).
--   * Wall names (NG-36): a learner shows on a board only by a name made from our word list
--     (an adjective, an animal and a number, e.g. Swift Rhino 42), never by the nickname the
--     class knows them by, so it can't be a real name, a school, a place or a phone number. The
--     words are ids; the site shows them in the learner's language (content/i18n,
--     nuggets_wall_adjective_<id>, nuggets_wall_animal_<id>). Picked by the learner or the parent.
--   * The parent's switch (NG-37): a hidden learner is left off every board others see, and still
--     sees their own place.
--   * Who sees a class board (NG-31): the class's teachers and coaches always; its learners only
--     when the teacher chooses so (classes.nuggets_board, 'staff' by default).
--   * Small boards (NG-38): with fewer than 10 people on it, a board shows no ranks and no one
--     else's name, only how many take part and your own stars.
--   * Top 10 and your place (NG-35): never a list of the bottom; no school, town or age.
--   * The module nuggets_wall (NG-39, NG-50), mirroring packages/modules/src/modules.ts: Core
--     like nuggets, needing it; the server checks it for the class. The legal switch
--     nuggets_national_wall (lawyer review §3.21) is added here, off: national boards with
--     children's nicknames (NG-30) are NG-f, and nothing here reads across classes.
-- Adults have no class boards: their own boards come with the national boards.

insert into public.legal_switches (key, about, review_ref) values
  ('nuggets_national_wall',
   'Wall of fame: national boards by grade band with children''s wall names, top 10 and your place, parents can switch their child off (nuggets NG-30).',
   'Wall of fame (lawyer review §3.21)');

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('nuggets_wall', 'learning', 'core', null, '{nuggets}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'nuggets_wall', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('nuggets_wall');

-- --- Stars ---------------------------------------------------------------------------------

create table public.nugget_stars (
  learner_id uuid not null references public.learners (id) on delete cascade,
  nugget_id text not null check (nugget_id ~ '^[a-z]+(-[a-z]+)*$' and length(nugget_id) <= 60),
  stars smallint not null check (stars between 1 and 3),
  -- The fewest blocks (or Python lines) of a program that worked, when the phone sent one.
  size smallint check (size is null or size between 1 and 999),
  solved_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (learner_id, nugget_id)
);
alter table public.nugget_stars enable row level security;
revoke all on public.nugget_stars from public, anon, authenticated;
grant select on public.nugget_stars to authenticated;
grant select, insert, update, delete on public.nugget_stars to service_role;

create policy who_may on public.nugget_stars for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id)
    or public.staff_sees_learner(learner_id));

/**
 * Keeps a learner's stars for a Nugget, earned on their phone: the best of what is stored and
 * what is sent, and the smallest working size. Returns the stars now kept.
 */
create function public.record_nugget_stars(p_nugget text, p_stars int, p_size int,
  p_solved_at timestamptz) returns smallint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_kept smallint;
begin
  if v_learner is null then
    raise exception 'only a signed-in learner records Nugget stars' using errcode = '42501';
  end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'no consent to keep records for this learner' using errcode = '42501';
  end if;
  if not public.module_on_for_learner('nuggets', v_learner) then
    raise exception 'Nuggets are switched off here' using errcode = '42501';
  end if;
  if p_stars is null or p_stars not between 1 and 3 then
    raise exception 'stars must be 1, 2 or 3' using errcode = '22023';
  end if;
  if p_size is not null and p_size not between 1 and 999 then
    raise exception 'a program''s size is 1 to 999 blocks or lines' using errcode = '22023';
  end if;
  insert into public.nugget_stars (learner_id, nugget_id, stars, size, solved_at)
  values (v_learner, p_nugget, p_stars, p_size, least(coalesce(p_solved_at, now()), now()))
  on conflict (learner_id, nugget_id) do update
    set stars = greatest(public.nugget_stars.stars, excluded.stars),
        size = case
          when public.nugget_stars.size is null then excluded.size
          when excluded.size is null then public.nugget_stars.size
          else least(public.nugget_stars.size, excluded.size) end,
        solved_at = case when excluded.stars > public.nugget_stars.stars
          then excluded.solved_at else public.nugget_stars.solved_at end,
        received_at = now()
  returning stars into v_kept;
  return v_kept;
end
$$;
revoke all on function public.record_nugget_stars(text, int, int, timestamptz) from public, anon;
grant execute on function public.record_nugget_stars(text, int, int, timestamptz) to authenticated;

-- --- Wall names and the parent's switch ----------------------------------------------------

/** The word list wall names are made from (ids; the words are in content/i18n). */
create table public.nugget_wall_words (
  kind text not null check (kind in ('adjective', 'animal')),
  id text not null check (id ~ '^[a-z]+$' and length(id) <= 20),
  primary key (kind, id)
);
alter table public.nugget_wall_words enable row level security;
-- Only the functions here read it; the site keeps the same list for the picker (NG-e2).
revoke all on public.nugget_wall_words from public, anon, authenticated;

insert into public.nugget_wall_words (kind, id)
select 'adjective', w from unnest(array['swift', 'brave', 'clever', 'bright', 'happy', 'mighty',
  'quiet', 'lucky', 'busy', 'gentle', 'bold', 'sunny']) as w
union all
select 'animal', w from unnest(array['rhino', 'oxpecker', 'lion', 'zebra', 'giraffe', 'eagle',
  'meerkat', 'elephant', 'leopard', 'kudu', 'penguin', 'tortoise']) as w;

alter table public.learners
  add column wall_adjective text,
  add column wall_animal text,
  add column wall_number smallint check (wall_number is null or wall_number between 1 and 99),
  add column nuggets_wall_hidden boolean not null default false,
  add constraint learners_wall_name_whole check (
    (wall_adjective is null) = (wall_animal is null)
    and (wall_adjective is null) = (wall_number is null));
grant select (wall_adjective, wall_animal, wall_number, nuggets_wall_hidden)
  on public.learners to authenticated;

/**
 * Picks a learner's wall name from the word list (NG-36): the learner for themselves, or their
 * parent or guardian. All three null takes it away (the learner is then on no board).
 */
create function public.set_nuggets_wall_name(p_learner uuid, p_adjective text, p_animal text,
  p_number int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_learner is null or (p_learner is distinct from public.current_learner()
                            and not public.is_guardian(p_learner)) then
    raise exception 'only the learner or their parent picks a wall name' using errcode = '42501';
  end if;
  if p_adjective is null and p_animal is null and p_number is null then
    update public.learners set wall_adjective = null, wall_animal = null, wall_number = null
     where id = p_learner;
    return;
  end if;
  if not exists (select 1 from public.nugget_wall_words w
                  where w.kind = 'adjective' and w.id = p_adjective)
     or not exists (select 1 from public.nugget_wall_words w
                     where w.kind = 'animal' and w.id = p_animal) then
    raise exception 'a wall name is picked from the word list' using errcode = '22023';
  end if;
  if p_number is null or p_number not between 1 and 99 then
    raise exception 'a wall name''s number is 1 to 99' using errcode = '22023';
  end if;
  update public.learners
     set wall_adjective = p_adjective, wall_animal = p_animal, wall_number = p_number
   where id = p_learner;
end
$$;
revoke all on function public.set_nuggets_wall_name(uuid, text, text, int) from public, anon;
grant execute on function public.set_nuggets_wall_name(uuid, text, text, int) to authenticated;

/** The parent's switch (NG-37): hidden, the child is on no board anyone else sees. */
create function public.set_nuggets_wall_hidden(p_learner uuid, p_hidden boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_learner is null or not public.is_guardian(p_learner) then
    raise exception 'only a parent or guardian changes this' using errcode = '42501';
  end if;
  update public.learners set nuggets_wall_hidden = coalesce(p_hidden, false)
   where id = p_learner;
end
$$;
revoke all on function public.set_nuggets_wall_hidden(uuid, boolean) from public, anon;
grant execute on function public.set_nuggets_wall_hidden(uuid, boolean) to authenticated;

-- --- Class and club boards -----------------------------------------------------------------

alter table public.classes
  add column nuggets_board text not null default 'staff'
    check (nuggets_board in ('staff', 'class'));
grant select (nuggets_board) on public.classes to authenticated;

/** The teacher or coach chooses who sees the class's board (NG-31). */
create function public.set_class_nuggets_board(p_class uuid, p_who text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teachers and coaches change this' using errcode = '42501';
  end if;
  if p_who is null or p_who not in ('staff', 'class') then
    raise exception 'a class board is seen by its staff or the whole class' using errcode = '22023';
  end if;
  update public.classes set nuggets_board = p_who where id = p_class;
end
$$;
revoke all on function public.set_class_nuggets_board(uuid, text) from public, anon;
grant execute on function public.set_class_nuggets_board(uuid, text) to authenticated;

/** The people a class board may show: wall name, not hidden, both consents, a star (NG-35 to NG-37). */
create function public.nuggets_board_people(p_class uuid)
returns table (learner_id uuid, adjective text, animal text, number smallint, stars int)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.wall_adjective, l.wall_animal, l.wall_number, sum(s.stars)::int
    from public.class_learners cl
    join public.learners l on l.id = cl.learner_id
    join public.nugget_stars s on s.learner_id = l.id
   where cl.class_id = p_class
     and l.wall_adjective is not null and not l.nuggets_wall_hidden
     and public.has_consent(l.id, 'record') and public.has_consent(l.id, 'class', p_class)
   group by l.id
$$;
revoke all on function public.nuggets_board_people(uuid) from public, anon, authenticated;

/**
 * A class's board by most stars (NG-31, NG-33, NG-35, NG-38): the top 10 and your own row.
 * Others are learners of the class with both consents, a wall name, not hidden by their parent
 * and at least one star. With fewer than 10 of them, no ranks and no one else's row: only how
 * many take part, and your own stars. Your own row shows your place among the others (shown
 * to no one else when your parent hid you), and your wall name if you have one.
 */
create function public.nuggets_class_board(p_class uuid)
returns table (place int, adjective text, animal text, number smallint, stars int, me boolean,
  taking_part int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_staff boolean := public.is_class_staff(p_class);
  v_class public.classes;
  v_mine boolean;
  v_count int;
  v_my_stars int;
  v_my_place int;
begin
  select * into v_class from public.classes c where c.id = p_class;
  if not found then
    raise exception 'no such class' using errcode = '42501';
  end if;
  v_mine := v_learner is not null and exists (
    select 1 from public.class_learners cl where cl.class_id = p_class and cl.learner_id = v_learner);
  if not (v_staff or (v_mine and v_class.nuggets_board = 'class')) then
    raise exception 'this board is for the class''s teachers' using errcode = '42501';
  end if;
  if not public.module_on_at('nuggets_wall', v_class.organisation_id, p_class) then
    raise exception 'the wall of fame is switched off here' using errcode = '42501';
  end if;

  select count(*)::int into v_count from public.nuggets_board_people(p_class) p;
  if v_mine then
    select coalesce(sum(s.stars), 0)::int into v_my_stars
      from public.nugget_stars s where s.learner_id = v_learner;
    select 1 + count(*)::int into v_my_place
      from public.nuggets_board_people(p_class) p
     where p.learner_id <> v_learner and p.stars > v_my_stars;
  end if;

  if v_count >= 10 then
    return query
      select r.place, r.adjective, r.animal, r.number, r.stars, false, v_count
        from (select p.learner_id, rank() over (order by p.stars desc)::int as place,
                     p.adjective, p.animal, p.number, p.stars
                from public.nuggets_board_people(p_class) p) r
       where r.place <= 10 and r.learner_id is distinct from v_learner
       order by r.place, r.adjective, r.animal, r.number;
  end if;
  if v_mine and v_my_stars > 0 then
    return query
      select case when v_count >= 10 then v_my_place end, l.wall_adjective, l.wall_animal,
             l.wall_number, v_my_stars, true, v_count
        from public.learners l where l.id = v_learner;
  elsif v_count < 10 then
    -- Nobody's rows to show: one row that only says how many take part.
    return query select null::int, null::text, null::text, null::smallint, null::int, false,
      v_count;
  end if;
end
$$;
revoke all on function public.nuggets_class_board(uuid) from public, anon;
grant execute on function public.nuggets_class_board(uuid) to authenticated;
