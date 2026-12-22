-- Partners and funders register: upkeep and reminders (docs/specs/funders-register.md FR-c:
-- FR-20 to FR-25). Re-checks of kept organisations' sources every 90 days (read from the back
-- office's Re-check now, as the collectors are, FR-b1), deadline reminders at 30, 14 and 3 days,
-- the pipeline moving on events, a facts library (typed facts and live impact counts, groups under
-- the minimum size hidden) merged into letter, proposal and report templates by simple fields,
-- and a weekly digest to the owners (on the register's page, or by email through the notify
-- service). Nothing is sent to a funder from here (FR-19); no AI calls (FR-27).

-- --- Records for the pipeline (FR-22) ------------------------------------------------------

/** When money came in, when the grant ends and when its report is due. */
alter table public.fr_opportunities
  add column received_on date,
  add column ends_on date,
  add column report_on date;

/** A source's last re-check (FR-20): the page text's hash and a flag for a look. */
alter table public.fr_sources
  add column text_hash text check (text_hash ~ '^[0-9a-f]{64}$'),
  add column flag text check (flag in ('dead', 'changed')),
  add column flag_note text check (char_length(flag_note) <= 300);

/** The order of the stages, so a move on an event only ever goes forward (Declined restarts). */
create function public.fr_stage_rank(p_stage text) returns int
language sql immutable
set search_path = ''
as $$
  select array_position(array['to_check', 'researched', 'contacted', 'meeting', 'proposal_sent',
    'funded', 'reporting', 'renewal']::text[], p_stage)
$$;
revoke all on function public.fr_stage_rank(text) from public, anon, authenticated;

/** Moves a kept organisation on an event (FR-22), forward only, audited as automatic. */
create function public.fr_move(p_org uuid, p_stage text, p_why text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  select o.stage into v_before from public.fr_organisations o
   where o.id = p_org and o.card = 'kept' for update;
  if not found or v_before = p_stage then
    return false;
  end if;
  if v_before <> 'declined'
     and public.fr_stage_rank(v_before) >= public.fr_stage_rank(p_stage) then
    return false;
  end if;
  update public.fr_organisations o set stage = p_stage, declined_reason = null,
    try_again_on = null, updated_at = now() where o.id = p_org;
  perform public.write_audit('funders.stage_moved', 'fr_organisation:' || p_org,
    jsonb_build_object('stage', v_before), jsonb_build_object('stage', p_stage, 'why', p_why),
    null);
  return true;
end
$$;
revoke all on function public.fr_move(uuid, text, text) from public, anon, authenticated;

/** Proposal sent → Proposal sent; a report date → Reporting (FR-22). */
create function public.fr_activity_moves() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind = 'proposal_sent' then
    perform public.fr_move(new.organisation_id, 'proposal_sent', 'proposal sent');
  elsif new.kind = 'report_due' then
    perform public.fr_move(new.organisation_id, 'reporting', 'report date set');
  end if;
  return new;
end
$$;
revoke all on function public.fr_activity_moves() from public, anon, authenticated;
create trigger fr_activity_moves after insert on public.fr_activities
  for each row execute function public.fr_activity_moves();

/** Money received → Funded (and the call won); a report date → Reporting (FR-22). */
create function public.fr_opportunity_moves() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.received_on is not null
     and (tg_op = 'INSERT' or old.received_on is distinct from new.received_on) then
    perform public.fr_move(new.organisation_id, 'funded', 'money received');
  end if;
  if new.report_on is not null
     and (tg_op = 'INSERT' or old.report_on is distinct from new.report_on) then
    perform public.fr_move(new.organisation_id, 'reporting', 'report date set');
  end if;
  return new;
end
$$;
revoke all on function public.fr_opportunity_moves() from public, anon, authenticated;
create trigger fr_opportunity_moves after insert or update on public.fr_opportunities
  for each row execute function public.fr_opportunity_moves();

/** Money received also marks the call won. */
create function public.fr_opportunity_won() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.received_on is not null and new.status in ('open', 'applied') then
    new.status := 'won';
  end if;
  return new;
end
$$;
revoke all on function public.fr_opportunity_won() from public, anon, authenticated;
create trigger fr_opportunity_won before insert or update on public.fr_opportunities
  for each row execute function public.fr_opportunity_won();

/** Saves a funding call with its dates (replaces 0355's, adding received, ends and report). */
create or replace function public.fr_save_opportunity(p_id uuid, p_org uuid, p jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform public.fr_require();
  if v_id is null then
    insert into public.fr_opportunities (organisation_id, title, amount_min, amount_max, deadline,
      pays_for, eligibility, link, status, received_on, ends_on, report_on)
    values (p_org, btrim(p ->> 'title'), nullif(p ->> 'amount_min', '')::integer,
      nullif(p ->> 'amount_max', '')::integer, nullif(p ->> 'deadline', '')::date,
      btrim(coalesce(p ->> 'pays_for', '')), btrim(coalesce(p ->> 'eligibility', '')),
      nullif(btrim(coalesce(p ->> 'link', '')), ''), coalesce(nullif(p ->> 'status', ''), 'open'),
      nullif(p ->> 'received_on', '')::date, nullif(p ->> 'ends_on', '')::date,
      nullif(p ->> 'report_on', '')::date)
    returning id into v_id;
  else
    update public.fr_opportunities x set title = btrim(p ->> 'title'),
      amount_min = nullif(p ->> 'amount_min', '')::integer,
      amount_max = nullif(p ->> 'amount_max', '')::integer,
      deadline = nullif(p ->> 'deadline', '')::date,
      pays_for = btrim(coalesce(p ->> 'pays_for', '')),
      eligibility = btrim(coalesce(p ->> 'eligibility', '')),
      link = nullif(btrim(coalesce(p ->> 'link', '')), ''),
      status = coalesce(nullif(p ->> 'status', ''), 'open'),
      received_on = nullif(p ->> 'received_on', '')::date,
      ends_on = nullif(p ->> 'ends_on', '')::date,
      report_on = nullif(p ->> 'report_on', '')::date,
      updated_at = now()
      where x.id = v_id and x.organisation_id = p_org;
    if not found then
      raise exception 'no such funding call' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('funders.opportunity', 'fr_opportunity:' || v_id, null, p, null);
  return v_id;
end
$$;

-- --- Reminders (FR-21) and the renewal move (FR-22) ----------------------------------------

/** One reminder per call, deadline and step (30, 14 or 3 days before). */
create table public.fr_reminders (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.fr_opportunities (id) on delete cascade,
  deadline date not null,
  days smallint not null check (days in (30, 14, 3)),
  made_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (opportunity_id, deadline, days)
);
alter table public.fr_reminders enable row level security;
revoke all on public.fr_reminders from public, anon, authenticated;

-- --- The digest (FR-25) ---------------------------------------------------------------------

alter table public.fr_settings
  add column digest text not null default 'page' check (digest in ('page', 'email', 'off'));

/** One weekly digest: what it held, and when each owner's email went. */
create table public.fr_digests (
  id uuid primary key default gen_random_uuid(),
  week date not null unique,
  body jsonb not null,
  made_at timestamptz not null default now()
);
create table public.fr_digest_mails (
  id uuid primary key default gen_random_uuid(),
  digest_id uuid not null references public.fr_digests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (digest_id, user_id)
);
alter table public.fr_digests enable row level security;
alter table public.fr_digest_mails enable row level security;
revoke all on public.fr_digests, public.fr_digest_mails from public, anon, authenticated;

/**
 * This week's upkeep, as the register's page and the digest show it: the top 10 new cards (last
 * 7 days, highest score), deadlines in the next 30 days, follow-ups due (reminders not yet seen,
 * snoozed cards and declined ones to try again), reports owed, and sources flagged by a re-check.
 */
create function public.fr_week_body(p_today date) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'today', p_today,
    'new_cards', coalesce((select jsonb_agg(x.r) from (
      select public.fr_row(o) r from public.fr_organisations o
       where o.card = 'to_check' and o.created_at >= p_today - 7
       order by (public.fr_row(o) ->> 'score')::int desc, o.name limit 10) x), '[]'),
    'deadlines', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', o.id,
        'name', o.name, 'title', p.title, 'deadline', p.deadline, 'link', p.link)
        order by p.deadline, o.name)
      from public.fr_opportunities p join public.fr_organisations o on o.id = p.organisation_id
      where o.card = 'kept' and p.status in ('open', 'applied')
        and p.deadline between p_today and p_today + 30), '[]'),
    'reminders', coalesce((select jsonb_agg(jsonb_build_object('id', m.id,
        'organisation_id', o.id, 'name', o.name, 'title', p.title, 'deadline', m.deadline,
        'days', m.days) order by m.deadline, o.name)
      from public.fr_reminders m join public.fr_opportunities p on p.id = m.opportunity_id
      join public.fr_organisations o on o.id = p.organisation_id
      where m.seen_at is null and m.deadline >= p_today and p.deadline = m.deadline
        and p.status in ('open', 'applied')), '[]'),
    'follow_ups', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', o.id,
        'name', o.name, 'why', case when o.card = 'snoozed' then 'snoozed'
          else 'try_again' end, 'on', coalesce(o.snoozed_until, o.try_again_on))
        order by coalesce(o.snoozed_until, o.try_again_on), o.name)
      from public.fr_organisations o
      where (o.card = 'snoozed' and o.snoozed_until <= p_today)
         or (o.card = 'kept' and o.stage = 'declined' and o.try_again_on <= p_today)), '[]'),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', o.id,
        'name', o.name, 'due', r.due) order by r.due, o.name)
      from (select x.organisation_id, min(x.due) due from (
          select a.organisation_id, a.happened_on due from public.fr_activities a
           where a.kind = 'report_due' and a.happened_on between p_today - 30 and p_today + 60
          union all
          select p.organisation_id, p.report_on from public.fr_opportunities p
           where p.report_on between p_today - 30 and p_today + 60) x
        group by x.organisation_id) r
      join public.fr_organisations o on o.id = r.organisation_id where o.card = 'kept'), '[]'),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'organisation_id', o.id,
        'name', o.name, 'fact', s.fact, 'url', s.url, 'flag', s.flag, 'note', s.flag_note,
        'checked_on', s.checked_on) order by s.checked_on desc, o.name)
      from public.fr_sources s join public.fr_organisations o on o.id = s.organisation_id
      where s.flag is not null and o.card = 'kept'), '[]'),
    'rechecks_due', (select count(*) from public.fr_sources s
      join public.fr_organisations o on o.id = s.organisation_id
      where o.card = 'kept' and s.checked_on <= p_today - 90))
$$;
revoke all on function public.fr_week_body(date) from public, anon, authenticated;

/**
 * The upkeep run (the notify service, every five minutes; does nothing new most runs): makes the
 * reminders due (a step is made once the deadline is that close, and only the nearest step when
 * several are), moves funded and reporting organisations to Renewal 60 days before a grant ends,
 * and on Mondays (South Africa) makes the week's digest and queues its emails to the owners (and
 * super admins) when they chose email. Returns what it made. Service role only.
 */
create function public.fr_upkeep(p_now timestamptz default now()) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date := (p_now at time zone 'Africa/Johannesburg')::date;
  v_week date := date_trunc('week', (p_now at time zone 'Africa/Johannesburg'))::date;
  v_reminders int;
  v_renewals int := 0;
  v_digest uuid;
  v_org uuid;
begin
  insert into public.fr_reminders (opportunity_id, deadline, days)
  select p.id, p.deadline, s.days
    from public.fr_opportunities p
    join public.fr_organisations o on o.id = p.organisation_id
    cross join lateral (select min(d) days from unnest(array[30, 14, 3]) d
                         where p.deadline - v_today <= d) s
   where o.card = 'kept' and p.status in ('open', 'applied') and p.deadline >= v_today
     and s.days is not null
  on conflict do nothing;
  get diagnostics v_reminders = row_count;

  for v_org in
    select distinct p.organisation_id from public.fr_opportunities p
      join public.fr_organisations o on o.id = p.organisation_id
     where o.card = 'kept' and o.stage in ('funded', 'reporting') and p.ends_on is not null
       and p.ends_on - 60 <= v_today and p.ends_on >= v_today - 365
  loop
    if public.fr_move(v_org, 'renewal', 'grant ends within 60 days') then
      v_renewals := v_renewals + 1;
    end if;
  end loop;

  if extract(isodow from (p_now at time zone 'Africa/Johannesburg')) = 1
     and (select s.digest from public.fr_settings s where s.id = 1) <> 'off'
     and not exists (select 1 from public.fr_digests d where d.week = v_week) then
    insert into public.fr_digests (week, body) values (v_week, public.fr_week_body(v_today))
      returning id into v_digest;
    if (select s.digest from public.fr_settings s where s.id = 1) = 'email' then
      insert into public.fr_digest_mails (digest_id, user_id)
      select v_digest, o.user_id from public.telemetry_owner_ids() o;
    end if;
  end if;
  return jsonb_build_object('reminders', v_reminders, 'renewals', v_renewals,
    'digest', v_digest is not null);
end
$$;
revoke all on function public.fr_upkeep(timestamptz) from public, anon, authenticated;
grant execute on function public.fr_upkeep(timestamptz) to service_role;

/** The digest emails to send: the owner's address and the digest. Service role only. */
create function public.fr_digest_mail_due()
returns table (id uuid, email text, week date, body jsonb)
language sql stable security definer
set search_path = ''
as $$
  select m.id, u.email::text, d.week, d.body
    from public.fr_digest_mails m
    join public.fr_digests d on d.id = m.digest_id
    join auth.users u on u.id = m.user_id
   where m.sent_at is null and u.email is not null and m.queued_at > now() - interval '14 days'
     and exists (select 1 from public.telemetry_owner_ids() o where o.user_id = m.user_id)
   order by m.queued_at
   limit 25
$$;
revoke all on function public.fr_digest_mail_due() from public, anon, authenticated;
grant execute on function public.fr_digest_mail_due() to service_role;

/** The notify service reports a digest email sent. Service role only. */
create function public.fr_digest_mailed(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.fr_digest_mails set sent_at = now() where id = p_id and sent_at is null
$$;
revoke all on function public.fr_digest_mailed(uuid) from public, anon, authenticated;
grant execute on function public.fr_digest_mailed(uuid) to service_role;

/** This week's upkeep for the register's page, with the digest setting and the last digest. */
create function public.fr_week() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return public.fr_week_body((now() at time zone 'Africa/Johannesburg')::date)
    || jsonb_build_object(
      'digest', (select s.digest from public.fr_settings s where s.id = 1),
      'last_digest', (select d.week from public.fr_digests d order by d.week desc limit 1));
end
$$;
revoke all on function public.fr_week() from public, anon;
grant execute on function public.fr_week() to authenticated;

/** Marks a reminder seen, so it leaves the follow-ups. */
create function public.fr_reminder_seen(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_reminders set seen_at = now() where id = p_id and seen_at is null;
  if not found then
    raise exception 'no such reminder' using errcode = 'P0002';
  end if;
end
$$;
revoke all on function public.fr_reminder_seen(uuid) from public, anon;
grant execute on function public.fr_reminder_seen(uuid) to authenticated;

/** Where the weekly digest goes: on the register's page only, also by email, or off. Owners. */
create function public.fr_set_digest(p_digest text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  perform public.fr_require();
  if not public.has_role('owner') then
    raise exception 'only an owner chooses where the digest goes' using errcode = '42501';
  end if;
  select s.digest into v_before from public.fr_settings s where s.id = 1;
  update public.fr_settings set digest = p_digest, updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('funders.digest', 'fr_settings', jsonb_build_object('digest', v_before),
    jsonb_build_object('digest', p_digest), null);
end
$$;
revoke all on function public.fr_set_digest(text) from public, anon;
grant execute on function public.fr_set_digest(text) to authenticated;

-- --- Re-checks (FR-20) ----------------------------------------------------------------------

/** The sources due a re-check (kept organisations, last checked 90 or more days ago). */
create function public.fr_recheck_plan(p_limit int) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'url', x.url,
      'text_hash', x.text_hash, 'name', x.name) order by x.checked_on, x.id)
    from (select s.id, s.url, s.text_hash, s.checked_on, o.name
            from public.fr_sources s join public.fr_organisations o on o.id = s.organisation_id
           where o.card = 'kept' and s.checked_on <= current_date - 90
           order by s.checked_on, s.id limit least(greatest(coalesce(p_limit, 10), 1), 20)) x),
    '[]');
end
$$;
revoke all on function public.fr_recheck_plan(int) from public, anon;
grant execute on function public.fr_recheck_plan(int) to authenticated;

/**
 * One source re-checked: 'ok' with the page text's hash, or why it couldn't be read. A failure
 * flags it dead; a hash unlike the last one flags it changed (the first check only stores it).
 */
create function public.fr_source_checked(p_id uuid, p_status text, p_hash text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
  v_flag text;
begin
  perform public.fr_require();
  select s.text_hash into v_before from public.fr_sources s where s.id = p_id for update;
  if not found then
    raise exception 'no such source' using errcode = 'P0002';
  end if;
  if p_status <> 'ok' then
    v_flag := 'dead';
  elsif v_before is not null and v_before <> p_hash then
    v_flag := 'changed';
  end if;
  update public.fr_sources s set checked_on = current_date,
    text_hash = case when p_status = 'ok' then p_hash else s.text_hash end,
    flag = coalesce(v_flag, s.flag),
    flag_note = case when v_flag = 'dead' then left(p_status, 300)
                     when v_flag = 'changed' then 'The page changed since the last check.'
                     else s.flag_note end
   where s.id = p_id;
  return v_flag;
end
$$;
revoke all on function public.fr_source_checked(uuid, text, text) from public, anon;
grant execute on function public.fr_source_checked(uuid, text, text) to authenticated;

/** A person looked at a flagged source: clears the flag (audited). */
create function public.fr_clear_flag(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  perform public.fr_require();
  update public.fr_sources s set flag = null, flag_note = null
   where s.id = p_id and s.flag is not null returning s.organisation_id into v_org;
  if v_org is null then
    raise exception 'no such flagged source' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.flag_cleared', 'fr_organisation:' || v_org, null,
    jsonb_build_object('source', p_id), null);
end
$$;
revoke all on function public.fr_clear_flag(uuid) from public, anon;
grant execute on function public.fr_clear_flag(uuid) to authenticated;

-- --- Facts library and templates (FR-23, FR-24) ---------------------------------------------

/** Facts typed by a person: our mission, kit costs, budgets, each programme in a few lines. */
create table public.fr_facts (
  key text primary key check (key ~ '^[a-z]+(_[a-z]+)*$' and char_length(key) <= 40),
  label text not null check (char_length(label) between 2 and 80),
  value text not null check (char_length(value) between 1 and 4000),
  sort smallint not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.fr_facts (key, label, value, sort) values
  ('mission', 'Our mission',
   'From Cardboard to Innovation: Robotics Education for Everyone. Robots For All is a free STEM '
   || 'and robotics learning platform for learners from Grade R, with ready-made lessons for '
   || 'teachers, coaches and parents that start with cardboard and one motor.', 1),
  ('website', 'Our website', 'https://robotsforall.org.za', 2);
alter table public.fr_facts enable row level security;
revoke all on public.fr_facts from public, anon, authenticated;

/** Letter, proposal and report templates with {{fields}} (no AI). */
create table public.fr_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('letter', 'proposal', 'report')),
  name text not null check (char_length(name) between 2 and 80),
  body text not null check (char_length(body) between 1 and 20000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.fr_templates (kind, name, body) values
  ('report', 'Report to a funder',
   E'Report to {{organisation}}\n{{today}}\n\n{{mission}}\n\nWhat we reached ({{period}}):\n'
   || E'- Learners enrolled: {{learners_enrolled}}\n- Schools and clubs: {{schools_and_clubs}}\n'
   || E'- Lessons taught: {{lessons_taught}}\n- Answer sheets returned: {{answer_sheets}}\n'
   || E'- Badges earned: {{badges_awarded}}\n\nWhat your support paid for:\n\n'
   || E'What comes next:\n'),
  ('letter', 'First letter',
   E'To the {{contact_role}}, {{organisation}}\n{{today}}\n\n{{mission}}\n\n'
   || E'We would like to talk about {{opportunity}}.\n\n{{website}}\n');
alter table public.fr_templates enable row level security;
revoke all on public.fr_templates from public, anon, authenticated;

/**
 * Live impact counts for the facts library (FR-23, FR-24): platform totals from the counts
 * (impact reporting), each hidden (null) when under the minimum group size. The last 12 months.
 */
create function public.fr_live_facts() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int := coalesce((select r.min_group from public.report_settings r limit 1), 10);
  v_from date := current_date - 365;
  v_last date := (select max(d.day) from public.stats_daily d where d.measure = 'learners_enrolled');
  v jsonb;
begin
  perform public.fr_require();
  select jsonb_build_object(
    'learners_enrolled', (select sum(d.value) from public.stats_daily d
      where d.measure = 'learners_enrolled' and d.day = v_last),
    'schools_and_clubs', (select sum(d.value) from public.stats_daily d
      where d.measure = 'organisations' and d.kind in ('school', 'club')
        and d.day = (select max(x.day) from public.stats_daily x where x.measure = 'organisations')),
    'lessons_taught', (select sum(d.value) from public.stats_daily d
      where d.measure = 'lessons_taught' and d.day >= v_from),
    'answer_sheets', (select sum(d.value) from public.stats_daily d
      where d.measure = 'answer_sheets_returned' and d.day >= v_from),
    'badges_awarded', (select sum(d.value) from public.stats_daily d
      where d.measure = 'badges_awarded' and d.day >= v_from))
  into v;
  return (select jsonb_object_agg(e.key, case when (e.value #>> '{}')::bigint >= v_min
      then e.value else 'null'::jsonb end) from jsonb_each(v) e)
    || jsonb_build_object('period', 'the last 12 months', 'min_group', v_min);
end
$$;
revoke all on function public.fr_live_facts() from public, anon;
grant execute on function public.fr_live_facts() to authenticated;

/** The facts, live counts and templates. */
create function public.fr_library() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'facts', coalesce((select jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label,
      'value', f.value) order by f.sort, f.key) from public.fr_facts f), '[]'),
    'live', public.fr_live_facts(),
    'templates', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind,
      'name', t.name, 'body', t.body) order by t.kind, t.name) from public.fr_templates t), '[]'));
end
$$;
revoke all on function public.fr_library() from public, anon;
grant execute on function public.fr_library() to authenticated;

/** Adds or changes a typed fact. */
create function public.fr_save_fact(p_key text, p_label text, p_value text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  if p_key in ('learners_enrolled', 'schools_and_clubs', 'lessons_taught', 'answer_sheets',
               'badges_awarded', 'period', 'min_group', 'organisation', 'opportunity',
               'deadline', 'amount', 'contact_role', 'today') then
    raise exception 'that field is filled in for you' using errcode = '22023';
  end if;
  insert into public.fr_facts (key, label, value, sort, updated_by)
    values (p_key, btrim(p_label), btrim(p_value),
      (select coalesce(max(sort), 0) + 1 from public.fr_facts), auth.uid())
    on conflict (key) do update set label = excluded.label, value = excluded.value,
      updated_at = now(), updated_by = auth.uid();
  perform public.write_audit('funders.fact', 'fr_fact:' || p_key, null,
    jsonb_build_object('label', btrim(p_label)), null);
end
$$;
revoke all on function public.fr_save_fact(text, text, text) from public, anon;
grant execute on function public.fr_save_fact(text, text, text) to authenticated;

/** Removes a typed fact. */
create function public.fr_remove_fact(p_key text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  delete from public.fr_facts where key = p_key;
  if not found then
    raise exception 'no such fact' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.fact_removed', 'fr_fact:' || p_key, null, null, null);
end
$$;
revoke all on function public.fr_remove_fact(text) from public, anon;
grant execute on function public.fr_remove_fact(text) to authenticated;

/** Adds (no id) or changes a template. */
create function public.fr_save_template(p_id uuid, p_kind text, p_name text, p_body text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  perform public.fr_require();
  if v_id is null then
    insert into public.fr_templates (kind, name, body, updated_by)
      values (p_kind, btrim(p_name), p_body, auth.uid()) returning id into v_id;
  else
    update public.fr_templates t set kind = p_kind, name = btrim(p_name), body = p_body,
      updated_at = now(), updated_by = auth.uid() where t.id = v_id;
    if not found then
      raise exception 'no such template' using errcode = 'P0002';
    end if;
  end if;
  perform public.write_audit('funders.template', 'fr_template:' || v_id, null,
    jsonb_build_object('kind', p_kind, 'name', btrim(p_name)), null);
  return v_id;
end
$$;
revoke all on function public.fr_save_template(uuid, text, text, text) from public, anon;
grant execute on function public.fr_save_template(uuid, text, text, text) to authenticated;

/** Removes a template. */
create function public.fr_remove_template(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  delete from public.fr_templates where id = p_id;
  if not found then
    raise exception 'no such template' using errcode = 'P0002';
  end if;
  perform public.write_audit('funders.template_removed', 'fr_template:' || p_id, null, null,
    null);
end
$$;
revoke all on function public.fr_remove_template(uuid) from public, anon;
grant execute on function public.fr_remove_template(uuid) to authenticated;
