-- Electronics lab EL-k1 (docs/specs/electronics-lab.md EL-37 to EL-39; lawyer review §3.4): the
-- board register. When a signed-in person connects a real controller, the site sends its hardware
-- ID; this file keeps only a keyed hash of it (never the raw ID) with the controller model, first
-- and last seen dates and its context: the organisation, its kind and province, and the grade band
-- and age band of the class it was used in. A board used outside any organisation (an adult, or an
-- adult's own learner profile) is tagged individual, 18+, with the adult's province and age band
-- if they gave them. No account, name, nickname or learner id is ever stored with a board.
--   * Everything is behind the `board_register` legal switch (off until the lawyer signs off):
--     while it is off, the site doesn't send IDs (board_register_open) and board_seen keeps nothing.
--   * The hash key is a random secret made here, in a table no app role can read; the hash is
--     sha256(key:model:id), so a raw ID can't be looked up without the database.
--   * Funder, sponsor and programme (EL-38) aren't modelled for organisations yet: noted for the
--     planning chat (docs/next.md). Counts in reports and lost or stolen boards come in EL-k2.

insert into public.legal_switches (key, about, review_ref) values
  ('board_register',
   'Board register: a keyed hash of each connected controller''s hardware ID with its context (organisation, province, grade and age band), never a person; counts in reports (electronics lab EL-37 to EL-40).',
   'Board IDs (lawyer review §3.4)');

create table public.board_register_key (
  id boolean primary key default true check (id),
  secret text not null
);
insert into public.board_register_key (secret)
values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
alter table public.board_register_key enable row level security;
revoke all on public.board_register_key from public, anon, authenticated;

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  board_hash text not null check (board_hash ~ '^[0-9a-f]{64}$'),
  model text not null check (model in ('microbit', 'pico', 'esp32')),
  -- Null for an individual, 18+ board.
  organisation_id uuid references public.organisations (id) on delete set null,
  org_kind text,
  province text check (province is null or length(province) <= 40),
  grade_band text,
  age_band text,
  individual boolean not null default false,
  first_seen date not null default current_date,
  last_seen date not null default current_date,
  check (individual = (organisation_id is null))
);
-- One row per board and context: the same board in another organisation is counted there too.
create unique index boards_context on public.boards
  (board_hash, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.boards enable row level security;
revoke all on public.boards from public, anon, authenticated;

/** Is the board register open? A signed-in person's phone asks before it sends a board's ID (EL-37). */
create function public.board_register_open() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('board_register')
$$;

/**
 * A signed-in person connected a controller (EL-37 to EL-39). Keeps the keyed hash with the
 * context of the learner's class (their latest class), the adult's organisation when they are
 * staff of exactly one, or else individual, 18+. Returns false and keeps nothing while the switch
 * is off, for a learner in no class, or for a raw ID that doesn't look like one.
 */
create function public.board_seen(p_model text, p_id text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_self uuid;
  v_org uuid; v_kind text; v_province text; v_grade text; v_age text;
  v_individual boolean := false;
  v_hash text;
begin
  if not public.legal_switch_on('board_register') then return false; end if;
  if p_model is null or p_model not in ('microbit', 'pico', 'esp32') then return false; end if;
  if p_id is null or p_id !~ '^[0-9A-Za-z:-]{4,64}$' then return false; end if;

  if v_learner is not null then
    select o.id, o.kind::text, o.province, c.grade_band, l.age_band
      into v_org, v_kind, v_province, v_grade, v_age
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
      join public.organisations o on o.id = c.organisation_id
      join public.learners l on l.id = cl.learner_id
     where cl.learner_id = v_learner
     order by cl.joined_at desc
     limit 1;
    if v_org is null then
      -- An adult's own learner profile (in no group) counts as individual, 18+.
      select self_user_id into v_self from public.learners where id = v_learner;
      if v_self is null then return false; end if;
      v_individual := true;
      select a.province, a.age_band into v_province, v_age
        from public.adults a where a.user_id = v_self;
    end if;
  elsif v_adult is not null then
    if (select count(*) from public.organisation_staff where user_id = v_adult) = 1 then
      select o.id, o.kind::text, o.province into v_org, v_kind, v_province
        from public.organisation_staff s
        join public.organisations o on o.id = s.organisation_id
       where s.user_id = v_adult;
    else
      v_individual := true;
      select a.province, a.age_band into v_province, v_age
        from public.adults a where a.user_id = v_adult;
    end if;
  else
    return false;
  end if;

  select encode(sha256(convert_to(k.secret || ':' || p_model || ':' || upper(p_id), 'UTF8')), 'hex')
    into v_hash from public.board_register_key k;

  insert into public.boards (board_hash, model, organisation_id, org_kind, province, grade_band,
    age_band, individual)
  values (v_hash, p_model, v_org, v_kind, v_province, v_grade, v_age, v_individual)
  on conflict (board_hash, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set last_seen = current_date,
                province = excluded.province,
                grade_band = coalesce(excluded.grade_band, public.boards.grade_band),
                age_band = coalesce(excluded.age_band, public.boards.age_band);
  return true;
end
$$;

revoke all on function public.board_register_open(), public.board_seen(text, text) from public;
grant execute on function public.board_register_open() to authenticated;
grant execute on function public.board_seen(text, text) to authenticated;
