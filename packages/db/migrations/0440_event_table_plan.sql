-- Event builder EV-SF, fifth part (EV-SF-e; docs/specs/event-builder.md EV-86, EV-91; owner
-- 2026-12-23): the table plan, a shopping-list block with its own module (EV-50) and price item
-- (EV-47; free until the owner sets a price, never priced on our own or class events, EV-48).
-- It builds on the exhibition's stands (migration 0296): each stand is a project.
--
-- EV-91: each project gets a project ID by category (ENG-012: the category's code and its number
--   in that category, given in order and never reused while the project keeps its category) and
--   a table in a hall. The organiser lays out halls (up to 10), each with rows (up to 26) of
--   tables (up to 60 a row, default 150 × 80 cm), and places projects by hand or lets the app
--   place the rest by category (each category's projects side by side, in project ID order,
--   across the halls in order). Table and hall show on passes, the big screen and My event.
-- The exhibition function is left as it is (other science fair parts change it); the plan is
--   read with table_plan(id) and, for a team's own projects, my_project_tables().
-- Threat notes:
--   * Only the organiser changes the plan, while the exhibition and table plan modules are on;
--     saving the layout and placing by the app are audited.
--   * No children's data: a project's code and table belong to a stand, not to a learner. Hall
--     names pass the blocked words check; category codes are 2 to 5 capital letters.
--   * Anyone who may see the event sees the plan (stands are already shown to them); a team's
--     own tables go to its members (learners) and the adults who hold its pass.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_table_plan', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_table_plan', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_table_plan');
insert into public.event_services (id, kind, module)
values ('table_plan', 'block', 'event_table_plan');

create table public.event_halls (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index event_halls_name on public.event_halls (competition_id, lower(name));
alter table public.event_halls enable row level security;
revoke all on public.event_halls from public, anon, authenticated;

create table public.event_tables (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.event_halls (id) on delete cascade,
  row_label text not null check (row_label ~ '^[A-Z]{1,2}$'),
  number integer not null check (number between 1 and 60),
  width_cm integer not null default 150 check (width_cm between 30 and 500),
  depth_cm integer not null default 80 check (depth_cm between 30 and 300),
  unique (hall_id, row_label, number)
);
alter table public.event_tables enable row level security;
revoke all on public.event_tables from public, anon, authenticated;

create table public.event_project_places (
  stand_id uuid primary key references public.event_stands (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  category text not null check (category ~ '^[A-Z]{2,5}$'),
  seq integer not null check (seq between 1 and 999),
  table_id uuid unique references public.event_tables (id) on delete set null,
  unique (competition_id, category, seq)
);
create index event_project_places_competition on public.event_project_places (competition_id);
alter table public.event_project_places enable row level security;
revoke all on public.event_project_places from public, anon, authenticated;

/** Both the exhibition and the table plan are on for this event. */
create function public.table_plan_on(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_module_on(p_comp, 'event_exhibition')
     and public.event_module_on(p_comp, 'event_table_plan')
$$;

/** Only the event's organiser changes the table plan, and only while both modules are on. */
create function public.table_plan_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.exhibition_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_table_plan') then
    raise exception 'event table plan is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** A project's ID: its category's code and its number there, ENG-012. */
create function public.project_code(p_category text, p_seq integer) returns text
language sql immutable
set search_path = ''
as $$
  select p_category || '-' || lpad(p_seq::text, 3, '0')
$$;

/**
 * Replaces the event's halls with p_halls ([{id?, name, rows: [{label, tables, width_cm?,
 * depth_cm?}]}], 0 to 10 halls, in order). A hall kept (its id, or the same name) keeps its
 * tables where the row and number stay, and the projects placed on them.
 */
create function public.save_table_plan_halls(p_comp uuid, p_halls jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_halls jsonb := coalesce(p_halls, '[]'::jsonb);
  v_keep uuid[] := '{}';
  v_tables uuid[];
  v_hall uuid;
  v_name text;
  v_label text;
  v_labels text[];
  v_count integer;
  v_width integer;
  v_depth integer;
  v_pos integer := 0;
  v_total integer := 0;
  h jsonb;
  r jsonb;
begin
  perform public.table_plan_guard(p_comp);
  if jsonb_typeof(v_halls) <> 'array' or jsonb_array_length(v_halls) > 10 then
    raise exception 'at most 10 halls' using errcode = '22023';
  end if;
  for h in select value from jsonb_array_elements(v_halls) loop
    v_name := btrim(coalesce(h ->> 'name', ''));
    if char_length(v_name) not between 1 and 40 then
      raise exception 'a hall''s name is 1 to 40 letters' using errcode = '22023';
    end if;
    if public.words_flagged(v_name) then
      raise exception 'the hall''s name has a word that isn''t allowed' using errcode = '22023';
    end if;
    if jsonb_typeof(h -> 'rows') is distinct from 'array'
       or jsonb_array_length(h -> 'rows') not between 1 and 26 then
      raise exception 'a hall has 1 to 26 rows' using errcode = '22023';
    end if;
    v_hall := null;
    if nullif(h ->> 'id', '') is not null then
      select x.id into v_hall from public.event_halls x
       where x.id = (h ->> 'id')::uuid and x.competition_id = p_comp;
      if v_hall is null then raise exception 'no such hall' using errcode = '22023'; end if;
    else
      select x.id into v_hall from public.event_halls x
       where x.competition_id = p_comp and lower(x.name) = lower(v_name);
    end if;
    if v_hall = any (v_keep) then
      raise exception 'each hall once' using errcode = '22023';
    end if;
    if v_hall is null then
      insert into public.event_halls (competition_id, name, position)
      values (p_comp, v_name, v_pos) returning id into v_hall;
    else
      if exists (select 1 from public.event_halls x
                  where x.competition_id = p_comp and x.id <> v_hall
                    and lower(x.name) = lower(v_name) and not (x.id = any (v_keep))) then
        -- Another hall has this name and is about to go: free the name first.
        delete from public.event_halls x
         where x.competition_id = p_comp and x.id <> v_hall and lower(x.name) = lower(v_name);
      end if;
      update public.event_halls x set name = v_name, position = v_pos where x.id = v_hall;
    end if;
    v_keep := v_keep || v_hall;
    v_tables := '{}';
    v_labels := '{}';
    for r in select value from jsonb_array_elements(h -> 'rows') loop
      v_label := upper(btrim(coalesce(r ->> 'label', '')));
      if v_label !~ '^[A-Z]{1,2}$' then
        raise exception 'a row is named with one or two letters' using errcode = '22023';
      end if;
      if v_label = any (v_labels) then
        raise exception 'each row once in a hall' using errcode = '22023';
      end if;
      v_labels := v_labels || v_label;
      v_count := coalesce((r ->> 'tables')::integer, 0);
      v_width := coalesce((r ->> 'width_cm')::integer, 150);
      v_depth := coalesce((r ->> 'depth_cm')::integer, 80);
      if v_count not between 1 and 60 then
        raise exception 'a row has 1 to 60 tables' using errcode = '22023';
      end if;
      if v_width not between 30 and 500 or v_depth not between 30 and 300 then
        raise exception 'a table is 30 to 500 cm wide and 30 to 300 cm deep'
          using errcode = '22023';
      end if;
      v_total := v_total + v_count;
      insert into public.event_tables (hall_id, row_label, number, width_cm, depth_cm)
      select v_hall, v_label, n, v_width, v_depth from generate_series(1, v_count) n
      on conflict (hall_id, row_label, number)
        do update set width_cm = excluded.width_cm, depth_cm = excluded.depth_cm;
      v_tables := v_tables || array(select x.id from public.event_tables x
                                     where x.hall_id = v_hall and x.row_label = v_label
                                       and x.number <= v_count);
    end loop;
    -- Tables no longer in the hall go; their projects wait to be placed again.
    delete from public.event_tables x where x.hall_id = v_hall and not (x.id = any (v_tables));
    v_pos := v_pos + 1;
  end loop;
  delete from public.event_halls x where x.competition_id = p_comp and not (x.id = any (v_keep));
  perform public.write_audit('events.table_plan', 'competition:' || p_comp, null,
    jsonb_build_object('halls', jsonb_array_length(v_halls), 'tables', v_total), null);
end
$$;

/**
 * Gives a project its category (2 to 5 capital letters, ENG); its number in the category is the
 * next free one. The same category keeps the number; null takes the project out of the plan.
 */
create function public.set_project_category(p_stand uuid, p_category text) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_cat text := nullif(upper(btrim(coalesce(p_category, ''))), '');
  v_old public.event_project_places;
  v_seq integer;
begin
  select s.competition_id into v_comp from public.event_stands s where s.id = p_stand;
  if v_comp is null then raise exception 'no such stand' using errcode = '22023'; end if;
  perform public.table_plan_guard(v_comp);
  select * into v_old from public.event_project_places where stand_id = p_stand;
  if v_cat is null then
    delete from public.event_project_places where stand_id = p_stand;
    return null;
  end if;
  if v_cat !~ '^[A-Z]{2,5}$' then
    raise exception 'a category is 2 to 5 capital letters' using errcode = '22023';
  end if;
  if v_old.stand_id is not null and v_old.category = v_cat then
    return public.project_code(v_cat, v_old.seq);
  end if;
  -- One at a time per event, so two projects never get the same number.
  perform pg_advisory_xact_lock(hashtext('event_project_places:' || v_comp));
  select coalesce(max(p.seq), 0) + 1 into v_seq from public.event_project_places p
   where p.competition_id = v_comp and p.category = v_cat;
  if v_seq > 999 then
    raise exception 'at most 999 projects in a category' using errcode = '22023';
  end if;
  insert into public.event_project_places (stand_id, competition_id, category, seq)
  values (p_stand, v_comp, v_cat, v_seq)
  on conflict (stand_id) do update set category = excluded.category, seq = excluded.seq;
  return public.project_code(v_cat, v_seq);
end
$$;

/** Places a project on a table of the event's halls (null takes it off its table). */
create function public.place_project(p_stand uuid, p_table uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
begin
  select p.competition_id into v_comp from public.event_project_places p
   where p.stand_id = p_stand;
  if v_comp is null then
    raise exception 'give the project a category first' using errcode = '22023';
  end if;
  perform public.table_plan_guard(v_comp);
  if p_table is not null and not exists (
       select 1 from public.event_tables x join public.event_halls h on h.id = x.hall_id
        where x.id = p_table and h.competition_id = v_comp) then
    raise exception 'no such table' using errcode = '22023';
  end if;
  if p_table is not null and exists (
       select 1 from public.event_project_places p
        where p.table_id = p_table and p.stand_id <> p_stand) then
    raise exception 'another project is on that table' using errcode = '23505';
  end if;
  update public.event_project_places set table_id = p_table where stand_id = p_stand;
end
$$;

/**
 * Places every project not yet on a table, by category: each category's projects side by side,
 * in project ID order, on the free tables in hall, row and number order. Returns how many were
 * placed; projects past the last free table wait.
 */
create function public.auto_place_projects(p_comp uuid) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_placed integer;
begin
  perform public.table_plan_guard(p_comp);
  with waiting as (
    select p.stand_id, row_number() over (order by p.category, p.seq) as n
      from public.event_project_places p
     where p.competition_id = p_comp and p.table_id is null
  ), free as (
    select x.id, row_number() over (order by h.position, h.created_at, length(x.row_label),
             x.row_label, x.number) as n
      from public.event_tables x join public.event_halls h on h.id = x.hall_id
     where h.competition_id = p_comp
       and not exists (select 1 from public.event_project_places p where p.table_id = x.id)
  )
  update public.event_project_places p set table_id = f.id
    from waiting w join free f on f.n = w.n
   where p.stand_id = w.stand_id;
  get diagnostics v_placed = row_count;
  perform public.write_audit('events.table_plan_auto', 'competition:' || p_comp, null,
    jsonb_build_object('placed', v_placed), null);
  return v_placed;
end
$$;

/** A placed project's table as shown: its hall, row, table number and size. */
create function public.project_table_json(p_table uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('hall', h.name, 'hall_id', h.id, 'row', x.row_label,
           'number', x.number, 'width_cm', x.width_cm, 'depth_cm', x.depth_cm)
    from public.event_tables x join public.event_halls h on h.id = x.hall_id
   where x.id = p_table
$$;

/**
 * The table plan (EV-91) for anyone who may see the event: the halls with their rows and tables,
 * and each project with its ID and table. Projects without a category show only to the
 * organiser, who places them.
 */
create function public.table_plan(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_edit boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_on := public.table_plan_on(p_comp);
  v_edit := v_on and public.confirms_results(p_comp);
  return jsonb_build_object(
    'id', p_comp,
    'on', v_on,
    'can_edit', v_edit,
    'halls', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', h.id, 'name', h.name,
               'rows', (select coalesce(jsonb_agg(jsonb_build_object(
                          'label', r.row_label, 'tables', r.tables, 'width_cm', r.width_cm,
                          'depth_cm', r.depth_cm)
                          order by length(r.row_label), r.row_label), '[]')
                          from (select x.row_label, count(*)::int as tables,
                                       max(x.width_cm) as width_cm, max(x.depth_cm) as depth_cm
                                  from public.event_tables x where x.hall_id = h.id
                                 group by x.row_label) r),
               'tables', (select coalesce(jsonb_agg(jsonb_build_object(
                            'id', x.id, 'row', x.row_label, 'number', x.number,
                            'width_cm', x.width_cm, 'depth_cm', x.depth_cm)
                            order by length(x.row_label), x.row_label, x.number), '[]')
                            from public.event_tables x where x.hall_id = h.id))
               order by h.position, h.created_at), '[]')
               from public.event_halls h where h.competition_id = p_comp)
             else '[]'::jsonb end,
    'projects', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'stand_id', s.id, 'name', s.name,
                  'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                  'category', p.category,
                  'code', case when p.stand_id is not null
                               then public.project_code(p.category, p.seq) end,
                  'table_id', p.table_id,
                  'table', case when p.table_id is not null
                                then public.project_table_json(p.table_id) end)
                  order by p.category nulls last, p.seq, lower(s.name)), '[]')
                  from public.event_stands s
                  left join public.event_project_places p on p.stand_id = s.id
                 where s.competition_id = p_comp and (p.stand_id is not null or v_edit))
                else '[]'::jsonb end);
end
$$;

/**
 * The signed-in person's own projects with their tables (EV-91: shown on passes and My event):
 * for a learner, the projects of the teams they are a member of; for an adult, those of the
 * teams whose pass they hold. With p_comp, one event only.
 */
create function public.my_project_tables(p_comp uuid default null) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'competition_id', s.competition_id, 'team_id', s.team_id, 'name', s.name,
           'code', public.project_code(p.category, p.seq),
           'table', case when p.table_id is not null
                         then public.project_table_json(p.table_id) end)
           order by s.competition_id, p.category, p.seq), '[]')
    from public.event_stands s
    join public.event_project_places p on p.stand_id = s.id
   where s.team_id is not null
     and (p_comp is null or s.competition_id = p_comp)
     and public.table_plan_on(s.competition_id)
     and ((public.current_learner() is not null
           and exists (select 1 from public.competition_team_members m
                        where m.team_id = s.team_id
                          and m.learner_id = public.current_learner()))
          or (public.current_adult() is not null and public.holds_team_pass(s.team_id)))
$$;

revoke all on function public.table_plan_on(uuid), public.table_plan_guard(uuid),
  public.project_code(text, integer), public.save_table_plan_halls(uuid, jsonb),
  public.set_project_category(uuid, text), public.place_project(uuid, uuid),
  public.auto_place_projects(uuid), public.project_table_json(uuid), public.table_plan(uuid),
  public.my_project_tables(uuid)
  from public, anon, authenticated;
grant execute on function public.save_table_plan_halls(uuid, jsonb),
  public.set_project_category(uuid, text), public.place_project(uuid, uuid),
  public.auto_place_projects(uuid), public.my_project_tables(uuid) to authenticated;
grant execute on function public.table_plan(uuid) to anon, authenticated;
