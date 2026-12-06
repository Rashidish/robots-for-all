-- Paper used, in sheets (paper use spec PU-1; requirements PU-1 to PU-3): every counted print now
-- carries its sheets of A4 paper and how many copies were made, and formal assessment prints are
-- counted for the school (the organisation only: never who printed). Each event's sheets × copies
-- goes into `stats_daily` as the measure `paper_sheets` the moment it arrives; the daily stats
-- build still rolls the raw events into `prints` and deletes them (impact reporting §8).

alter type public.print_kind add value 'task_brief';
alter type public.print_kind add value 'task_staff';
alter type public.print_kind add value 'teacher_file';
alter type public.print_kind add value 'record_sheet';
alter type public.print_kind add value 'sa_sams_sheet';
alter type public.print_kind add value 'moderation_pack';

alter table public.print_events
  add column sheets smallint not null default 1 check (sheets between 1 and 200),
  add column copies smallint not null default 1 check (copies between 1 and 200),
  add column organisation_id uuid references public.organisations (id) on delete set null;

/**
 * Adds one event's paper to `paper_sheets` (by day, item, kind, language and who; a school's print
 * also by its school, province, quintile and area).
 */
create function public.paper_sheets_from_print() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.stats_daily as s (day, measure, item, kind, language, user_type,
      province, quintile, area, organisation_id, value)
    select new.day, 'paper_sheets', new.item, new.kind::text, new.language, new.who,
        o.province, o.quintile, o.area::text, new.organisation_id,
        new.sheets::bigint * new.copies
      from (select 1) one
      left join public.organisations o on o.id = new.organisation_id
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  return new;
end
$$;
create trigger print_events_paper after insert on public.print_events
  for each row execute function public.paper_sheets_from_print();

/** One event's sheets or copies: a whole number from 1 to 200, or 1 when missing or wrong. */
create function public.print_count_of(p_value jsonb) returns smallint
language sql immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_value) = 'number'
      and (p_value #>> '{}')::numeric between 1 and 200
    then floor((p_value #>> '{}')::numeric)::smallint else 1::smallint end
$$;

/**
 * Adds print events, now with sheets and copies (migration 0038's count_prints, plus PU-1). At
 * most 20 a call; a queued event keeps its day (up to 2 days back); a bad event is skipped.
 */
create or replace function public.count_prints(p_events jsonb, p_who text default null)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_day date;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 prints at a time' using errcode = '22023';
  end if;
  if p_who is not null and p_who not in ('learner', 'adult') then p_who := null; end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      v_day := coalesce((v_event ->> 'day')::date, current_date);
      if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      insert into public.print_events (day, item, kind, language, grades, who, sheets, copies)
      values (
        v_day,
        v_event ->> 'item',
        (v_event ->> 'kind')::public.print_kind,
        v_event ->> 'language',
        coalesce(
          (select array_agg(g::smallint) from jsonb_array_elements_text(
             case when jsonb_typeof(v_event -> 'grades') = 'array' then v_event -> 'grades' else '[]' end
           ) as g),
          '{}'),
        p_who,
        public.print_count_of(v_event -> 'sheets'),
        public.print_count_of(v_event -> 'copies'));
      v_kept := v_kept + 1;
    exception when others then
      -- A bad event (wrong kind, id or grade) is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

/**
 * Formal assessment prints, counted for the school (PU-2): the school's staff, signed in, name the
 * school or one of its classes. Only the organisation is kept with the event, never the person.
 */
create function public.count_school_prints(p_events jsonb, p_org uuid default null,
  p_class uuid default null)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := p_org;
  v_event jsonb;
  v_day date;
  v_kept int := 0;
begin
  if p_class is not null then
    select c.organisation_id into v_org from public.classes c where c.id = p_class;
    if v_org is null or not (public.is_class_staff(p_class) or public.is_org_staff(v_org)) then
      raise exception 'only the school''s staff count these' using errcode = '42501';
    end if;
  elsif v_org is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff count these' using errcode = '42501';
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 prints at a time' using errcode = '22023';
  end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      if (v_event ->> 'kind') not in ('task_brief', 'task_staff', 'teacher_file', 'record_sheet',
          'sa_sams_sheet') then
        continue;
      end if;
      v_day := coalesce((v_event ->> 'day')::date, current_date);
      if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      insert into public.print_events (day, item, kind, language, grades, who, sheets, copies,
          organisation_id)
      values (
        v_day,
        v_event ->> 'item',
        (v_event ->> 'kind')::public.print_kind,
        v_event ->> 'language',
        coalesce(
          (select array_agg(g::smallint) from jsonb_array_elements_text(
             case when jsonb_typeof(v_event -> 'grades') = 'array' then v_event -> 'grades' else '[]' end
           ) as g),
          '{}'),
        'adult',
        public.print_count_of(v_event -> 'sheets'),
        public.print_count_of(v_event -> 'copies'),
        v_org);
      v_kept := v_kept + 1;
    exception when others then
      null;
    end;
  end loop;
  return v_kept;
end
$$;
revoke all on function public.count_school_prints(jsonb, uuid, uuid) from public, anon;
grant execute on function public.count_school_prints(jsonb, uuid, uuid) to authenticated;
