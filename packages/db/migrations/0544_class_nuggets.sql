-- Nuggets NG-h1 (docs/specs/nuggets.md NG-7, NG-50): the Nugget builder for a class. Public class.
--   * The module nuggets_builder (Core, a teacher's tool inside the classes module; needs
--     nuggets and accounts), mirroring packages/modules/src/modules.ts. On by default for
--     schools, clubs and foundations (NG-7: teachers and coaches), off for families, event
--     organisers and people with no organisation. Its site switch nuggets_builder is off.
--   * class_nuggets: a Nugget a class's teacher or coach made from the simulator template: a
--     world from content/worlds (checked on the page, which knows the worlds), one or two
--     other maps for the works-on-every-map star (NG-3), the checks (it runs; it reaches the
--     world's goal), the short star's size, a title and Bona's tip in the maker's own words.
--     Playable by the class's learners at once (NG-7); nobody outside the class sees it. Asking for our review before others may play it is
--     NG-h2 (status 'class' only for now). Stored on the class, never on a child.
--   * The words are a teacher's, shown to children: at most 60 and 200 characters, no links,
--     no email address, no run of 7 or more digits (a phone number) and no control characters.
--     The page runs the automatic safety check (packages/safety) before saving too.
--   * my_class_nuggets(): for a signed-in learner, the Nuggets of their classes while both
--     modules are on there; class_nuggets is read by the class's staff.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('nuggets_builder', 'learning', 'core', null, '{nuggets,accounts}', 'nuggets_builder', null,
   false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'nuggets_builder', k, k in ('school', 'club', 'foundation')
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('nuggets_builder');

/** Words a teacher writes for children in a Nugget: no links, emails, phone numbers or controls. */
create function public.class_nugget_words_ok(p_text text, p_max int) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_text is not null
     and length(btrim(p_text)) between 2 and p_max
     and p_text !~ '[[:cntrl:]]'
     and p_text !~* '(https?:|www\.|[a-z0-9-]+\.(com|org|net|za|io|ly|me|app)\y)'
     and p_text !~ '\S+@\S+'
     and regexp_replace(p_text, '[\s()+-]', '', 'g') !~ '\d{7,}'
$$;
revoke all on function public.class_nugget_words_ok(text, int) from public, anon;

create table public.class_nuggets (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  world text not null check (world ~ '^[a-z]+(-[a-z]+)*$' and length(world) <= 60),
  maps text[] not null check (cardinality(maps) between 1 and 2 and not (world = any (maps))),
  needs_goal boolean not null default true,
  short integer not null check (short between 1 and 200),
  title text not null check (public.class_nugget_words_ok(title, 60)),
  tip text not null check (public.class_nugget_words_ok(tip, 200)),
  status text not null default 'class' check (status in ('class')),
  made_by uuid references auth.users (id) on delete set null,
  made_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index class_nuggets_class on public.class_nuggets (class_id);
alter table public.class_nuggets enable row level security;
revoke all on public.class_nuggets from public, anon, authenticated;
grant select on public.class_nuggets to authenticated;
grant select, insert, update, delete on public.class_nuggets to service_role;
create policy class_nuggets_staff_read on public.class_nuggets for select to authenticated
  using (public.is_class_staff(class_id));

/** Is the builder on for this class (its organisation, centre and the class itself)? */
create function public.class_nuggets_on(p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.classes c where c.id = p_class
                   and public.module_on_at('nuggets_builder', c.organisation_id, c.id))
$$;
revoke all on function public.class_nuggets_on(uuid) from public, anon, authenticated;

/**
 * Makes (p_id null) or changes a class's Nugget; the class's teachers and coaches only, while
 * the builder is on for the class. At most 30 Nuggets a class. Returns the Nugget's id.
 */
create function public.save_class_nugget(p_class uuid, p_id uuid, p_world text, p_maps text[],
  p_needs_goal boolean, p_short int, p_title text, p_tip text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_id uuid;
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only this class''s teachers and coaches can make its Nuggets'
      using errcode = '42501';
  end if;
  if not public.class_nuggets_on(p_class) then
    raise exception 'the Nugget builder is switched off here' using errcode = '42501';
  end if;
  if p_world is null or p_world !~ '^[a-z]+(-[a-z]+)*$' or length(p_world) > 60
     or cardinality(coalesce(p_maps, '{}')) not between 1 and 2
     or exists (select 1 from unnest(coalesce(p_maps, '{}')) m
                 where m !~ '^[a-z]+(-[a-z]+)*$' or length(m) > 60 or m = p_world)
     or cardinality(coalesce(p_maps, '{}'))
        <> (select count(distinct m) from unnest(coalesce(p_maps, '{}')) m) then
    raise exception 'a world and one or two other maps' using errcode = '22023';
  end if;
  if p_short is null or p_short not between 1 and 200 then
    raise exception 'the short star is 1 to 200 blocks or lines' using errcode = '22023';
  end if;
  if not public.class_nugget_words_ok(p_title, 60) or not public.class_nugget_words_ok(p_tip, 200)
  then
    raise exception 'a title of 2 to 60 and a tip of 2 to 200 characters, with no links, email addresses or phone numbers'
      using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.class_nuggets n where n.class_id = p_class) >= 30 then
      raise exception 'a class has at most 30 Nuggets of its own' using errcode = '54000';
    end if;
    insert into public.class_nuggets (class_id, world, maps, needs_goal, short, title, tip,
      made_by)
    values (p_class, p_world, coalesce(p_maps, '{}'), coalesce(p_needs_goal, true), p_short,
      btrim(p_title), btrim(p_tip), v_user)
    returning id into v_id;
  else
    update public.class_nuggets n
       set world = p_world, maps = coalesce(p_maps, '{}'),
           needs_goal = coalesce(p_needs_goal, true), short = p_short, title = btrim(p_title),
           tip = btrim(p_tip), updated_at = now()
     where n.id = p_id and n.class_id = p_class
    returning n.id into v_id;
    if v_id is null then
      raise exception 'no such Nugget in this class' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end
$$;

/** Deletes one of a class's Nuggets (its staff only; the phones' stars for it stay there). */
create function public.delete_class_nugget(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_class uuid;
begin
  perform public.require_adult();
  select n.class_id into v_class from public.class_nuggets n where n.id = p_id;
  if v_class is null or not public.is_class_staff(v_class) then
    raise exception 'only this class''s teachers and coaches can delete its Nuggets'
      using errcode = '42501';
  end if;
  delete from public.class_nuggets where id = p_id;
end
$$;

/**
 * For a signed-in learner: the Nuggets of each of their classes where the builder is on, while
 * Nuggets are on for them. Newest first.
 */
create function public.my_class_nuggets()
returns table (id uuid, class_id uuid, world text, maps text[], needs_goal boolean,
  short integer, title text, tip text)
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_learner();
begin
  if v is null or not public.module_on_for_learner('nuggets', v) then
    return;
  end if;
  return query
    select n.id, n.class_id, n.world, n.maps, n.needs_goal, n.short, n.title, n.tip
      from public.class_nuggets n
      join public.class_learners cl on cl.class_id = n.class_id and cl.learner_id = v
     where public.class_nuggets_on(n.class_id)
     order by n.made_at desc
     limit 60;
end
$$;

revoke all on function public.save_class_nugget(uuid, uuid, text, text[], boolean, int, text,
  text), public.delete_class_nugget(uuid), public.my_class_nuggets() from public, anon;
grant execute on function public.save_class_nugget(uuid, uuid, text, text[], boolean, int, text,
  text), public.delete_class_nugget(uuid), public.my_class_nuggets() to authenticated;
