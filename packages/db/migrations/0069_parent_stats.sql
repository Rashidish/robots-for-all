-- Parent engagement PE-f3 (spec PE-20): parent statistics into impact reporting. Counts only, built
-- into stats_daily like every other measure and hidden below the minimum group size by stats_cells.
-- Parents are split by their own province, gender and age band; a weekly question also by its
-- child's grade, quintile and area and the message's language. Try at home pages opened are an
-- anonymous counter: the day, the lesson and the page's language, nothing else.

-- --- Try at home pages opened (anonymous) --------------------------------------------------------

create table public.home_views (
  day date not null default current_date,
  lesson_id text not null check (lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  language text not null check (language ~ '^[a-z]{2,3}$'),
  views int not null default 0 check (views >= 0),
  primary key (day, lesson_id, language)
);
alter table public.home_views enable row level security;
revoke all on public.home_views from public, anon, authenticated;

/** One Try at home page opened. Anonymous: the day, the lesson and the page's language. */
create function public.count_home_view(p_lesson text, p_language text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_lesson is null or p_lesson !~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'
     or p_language is null or p_language !~ '^[a-z]{2,3}$' then
    return false;
  end if;
  if not public.counter_room() then return false; end if;
  insert into public.home_views as v (lesson_id, language, views)
  values (p_lesson, p_language, 1)
  on conflict (day, lesson_id, language) do update set views = v.views + 1;
  return true;
end
$$;

-- --- Building the counts ---------------------------------------------------------------------------

/** Every parent (an adult with a child) and their own province, gender and age band. */
create view public.stats_parent_facts as
  select g.user_id, a.province, a.gender::text as gender, a.age_band
    from (select distinct user_id from public.learner_guardians) g
    left join public.adults a on a.user_id = g.user_id;
revoke all on public.stats_parent_facts from public, anon, authenticated;

create function public.build_parent_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  -- Deliveries change status for a few days after they are queued.
  v_deliveries date := current_date - 7;
  v_month date := date_trunc('month', current_date)::date;
  v_last_month date := (date_trunc('month', current_date) - interval '1 month')::date;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('parent_messages', 'parent_replies', 'home_views',
     'parent_badges', 'parent_showcases', 'parent_opt_outs');
  delete from public.stats_daily where day >= v_deliveries and measure = 'parent_deliveries';
  delete from public.stats_daily
   where day >= v_last_month and measure in ('parents_reached', 'parent_spend_cents');
  delete from public.stats_daily where day = current_date and measure = 'parents_opted_in';

  -- Messages in the inbox (every message), by kind; a weekly question with its child's facts.
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select m.created_at::date, 'parent_messages', m.kind::text, m.language, f.grade,
         coalesce(p.province, f.province), f.quintile, f.area, p.gender, p.age_band, 'parent',
         f.organisation_id, count(*)
    from public.parent_messages m
    left join public.stats_parent_facts p on p.user_id = m.user_id
    left join public.stats_learner_facts f on f.learner_id = m.learner_id
   where m.created_at >= v_from
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- WhatsApp, SMS and email: each delivery by channel (Kind) and where it got to (Item).
  insert into public.stats_daily as s
    (day, measure, item, kind, language, province, gender, age_band, user_type, value)
  select d.queued_at::date, 'parent_deliveries', d.status::text, d.channel::text, m.language,
         p.province, p.gender, p.age_band, 'parent', count(*)
    from public.parent_deliveries d
    join public.parent_messages m on m.id = d.message_id
    left join public.stats_parent_facts p on p.user_id = m.user_id
   where d.queued_at >= v_deliveries
   group by 1, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- We did it, Not yet and Help taps, on the day of the tap.
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select m.replied_at::date, 'parent_replies', m.reply::text, m.language, f.grade,
         coalesce(p.province, f.province), f.quintile, f.area, p.gender, p.age_band, 'parent',
         f.organisation_id, count(*)
    from public.parent_messages m
    left join public.stats_parent_facts p on p.user_id = m.user_id
    left join public.stats_learner_facts f on f.learner_id = m.learner_id
   where m.replied_at >= v_from
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Try at home pages opened (anonymous), by lesson and language.
  insert into public.stats_daily as s (day, measure, item, language, value)
  select v.day, 'home_views', v.lesson_id, v.language, sum(v.views)
    from public.home_views v
   where v.day >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Parent badges earned, by badge.
  insert into public.stats_daily as s
    (day, measure, item, province, gender, age_band, user_type, value)
  select b.awarded_at::date, 'parent_badges', b.badge_id, p.province, p.gender, p.age_band,
         'parent', count(*)
    from public.parent_badge_awards b
    left join public.stats_parent_facts p on p.user_id = b.user_id
   where b.awarded_at >= v_from
   group by 1, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- The Showcase questions: went and enjoyed it, went and didn't, or didn't go.
  insert into public.stats_daily as s
    (day, measure, kind, province, gender, age_band, user_type, value)
  select c.answered_at::date, 'parent_showcases',
         case when not c.went then 'did_not_go' when c.enjoyed then 'enjoyed'
              when c.enjoyed is null then 'went' else 'not_enjoyed' end,
         p.province, p.gender, p.age_band, 'parent', count(*)
    from public.parent_showcases c
    left join public.stats_parent_facts p on p.user_id = c.user_id
   where c.answered_at >= v_from
   group by 1, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Opt-outs (PE-11), by channel.
  insert into public.stats_daily as s
    (day, measure, kind, province, gender, age_band, user_type, value)
  select c.at::date, 'parent_opt_outs', c.channel::text, p.province, p.gender, p.age_band, 'parent',
         count(*)
    from public.parent_channel_consents c
    left join public.stats_parent_facts p on p.user_id = c.user_id
   where not c.given and c.at >= v_from
   group by 1, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Parents reached in the month, once each: a message delivered or read, or a reply.
  insert into public.stats_daily (day, measure, province, gender, age_band, user_type, value)
  select r.month, 'parents_reached', p.province, p.gender, p.age_band, 'parent',
         count(distinct r.user_id)
    from (
      select date_trunc('month', d.updated_at)::date as month, m.user_id
        from public.parent_deliveries d
        join public.parent_messages m on m.id = d.message_id
       where d.status in ('delivered', 'read') and d.updated_at >= v_last_month
      union
      select date_trunc('month', m.replied_at)::date, m.user_id from public.parent_messages m
       where m.replied_at >= v_last_month
    ) r
    left join public.stats_parent_facts p on p.user_id = r.user_id
   group by 1, 3, 4, 5;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- What the messages cost in the month (each channel's estimated price per message, PE-14).
  insert into public.stats_daily (day, measure, kind, value)
  select date_trunc('month', d.sent_at)::date, 'parent_spend_cents', d.channel::text,
         count(*) * max(c.cost_cents)
    from public.parent_deliveries d
    join public.channel_settings c on c.channel = d.channel
   where d.sent_at >= v_last_month
   group by 1, 3
  having count(*) * max(c.cost_cents) > 0;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Today's snapshot: parents on each channel (every parent has the in-app inbox).
  insert into public.stats_daily (day, measure, kind, province, gender, age_band, user_type, value)
  select current_date, 'parents_opted_in', ch.channel, p.province, p.gender, p.age_band, 'parent',
         count(*)
    from public.stats_parent_facts p
    cross join lateral (
      select 'inbox' as channel
      union
      select c::text from public.parent_settings s, unnest(s.channels) c where s.user_id = p.user_id
    ) ch
   group by 3, 4, 5, 6;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats()
$$;

-- --- Reports: the new monthly and snapshot measures --------------------------------------------

/**
 * As in 0040, with the parent measures: parents reached and what messages cost are counted per
 * month; parents on each channel is a snapshot.
 */
create or replace function public.stats_cells(
  p_measure text, p_from date, p_to date, p_splits text[] default '{}',
  p_filters jsonb default '{}', p_scope uuid default null
)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array['item', 'kind', 'language', 'grade', 'province', 'quintile', 'area',
                            'gender', 'age_band', 'user_type'];
  v_split text;
  v_key text;
  v_cols text := '';
  v_cell text := '''{}''::jsonb';
  v_where text := '';
  v_from date := p_from;
  v_to date := p_to;
  v_min int;
  v_orgs uuid[];
begin
  perform public.require_reports();
  select min_group into v_min from public.report_settings;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'choose a period' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_splits, '{}')) > 2 then
    raise exception 'at most two splits at a time' using errcode = '22023';
  end if;
  foreach v_split in array coalesce(p_splits, '{}') loop
    if not v_split = any (v_allowed) then
      raise exception 'not a split: %', v_split using errcode = '22023';
    end if;
    v_cols := v_cols || format(', %I', v_split);
    v_cell := v_cell || format(' || jsonb_build_object(%L, %I)', v_split, v_split);
  end loop;
  if jsonb_typeof(coalesce(p_filters, '{}')) <> 'object' then
    raise exception 'filters must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(coalesce(p_filters, '{}')) loop
    if v_key = 'phase' then
      v_where := v_where || format(' and item like %L',
        case when p_filters ->> 'phase' = '0' then 'j-%' else 'p' || (p_filters ->> 'phase') || '-%' end);
    elsif v_key = any (v_allowed) then
      v_where := v_where || format(' and %I::text = %L', v_key, p_filters ->> v_key);
    else
      raise exception 'not a filter: %', v_key using errcode = '22023';
    end if;
  end loop;
  if p_scope is not null then
    select organisation_ids into v_orgs from public.report_scopes where id = p_scope;
    if v_orgs is null then raise exception 'no such scope' using errcode = 'P0002'; end if;
    if cardinality(v_orgs) < 3 and (
         p_splits && array['gender', 'age_band'] or p_filters ?| array['gender', 'age_band']) then
      raise exception 'too narrow: a scope of fewer than 3 schools or clubs can''t be split by gender or age band'
        using errcode = '22023';
    end if;
    v_where := v_where || format(' and organisation_id = any (%L::uuid[])', v_orgs);
  end if;
  if p_measure in ('active_learners', 'adults_active', 'parents_reached', 'parent_spend_cents') then
    if p_from <> date_trunc('month', p_from)::date or p_to >= (p_from + interval '1 month')::date then
      raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
    end if;
  elsif p_measure in ('learners_enrolled', 'organisations', 'parents_opted_in') then
    select max(s.day) into v_from from public.stats_daily s
     where s.measure = p_measure and s.day between p_from and p_to;
    v_to := v_from;
  end if;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', p_measure,
          jsonb_build_object('from', p_from, 'to', p_to, 'splits', to_jsonb(coalesce(p_splits, '{}')),
                             'filters', coalesce(p_filters, '{}'), 'scope', p_scope));

  return query execute format(
    $q$
    with cells as (
      select %s as cell, sum(value)::bigint as value from public.stats_daily
       where measure = $1 and day between $2 and $3 %s
       group by () %s
    ), ranked as (
      select c.*, c.value < $4 as small,
             row_number() over (order by c.value, c.cell::text) as n,
             count(*) filter (where c.value < $4) over () as smalls,
             count(*) over () as cells
        from cells c
    )
    select cell,
           case when small or (smalls = 1 and cells > 1 and n = 2) then null else value end,
           small or (smalls = 1 and cells > 1 and n = 2)
      from ranked order by cell::text
    $q$, v_cell, v_where, v_cols)
  using p_measure, v_from, v_to, v_min;
end
$$;

-- --- Who may call what ----------------------------------------------------------------------------

revoke all on function public.count_home_view(text, text), public.build_parent_stats(),
  public.build_stats()
from public, anon, authenticated;
grant execute on function public.count_home_view(text, text) to anon, authenticated;
grant execute on function public.build_parent_stats(), public.build_stats() to service_role;
