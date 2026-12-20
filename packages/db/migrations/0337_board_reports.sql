-- Electronics lab EL-l1 (docs/specs/electronics-lab.md EL-41 to EL-44; lawyer review §3.4): board
-- codes and lost or stolen reports, replacing the single lost date of migration 0220.
--   * EL-41: every board has a short code anyone can read, made from its keyed hash (`B-` and six
--     characters from an alphabet without 0/O, 1/I/L or U), shown on the Boards page and when an
--     admin connects one of their boards. The code maps to the stored hash, never to a raw ID or a
--     person.
--   * EL-43: an organisation's admin (a family group's parent is its admin) reports one of its
--     boards lost, stolen or broken; an individual adult reports a board used outside any
--     organisation by typing its code. Every report, renewal and ending is in the audit log. A
--     report expires after 12 months unless renewed. Five or more reports from one organisation
--     (or one adult) in a week are held until support or the data protection officer checks them
--     for misuse; a held report sends no notice (the finder's notice is EL-l2).
--   * EL-44: when a reported board is seen again in another context, the reporter sees "seen
--     again" and the month, nothing else. The board keeps working: nothing is blocked or warned.
--   * A board row never names a person. Only an individual adult's own report keeps who made it,
--     so they can see it; an organisation's report keeps the organisation, and who did it is in the
--     audit log.
-- All of it sits behind the `board_register` legal switch, like the register.

/** The board's code (EL-41) from its keyed hash: B- and six characters, easy to read and write. */
create function public.board_code(p_hash text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_n bigint := ('x' || substr(p_hash, 1, 15))::bit(60)::bigint;
  v_out text := '';
begin
  for i in 1..6 loop
    v_out := v_out || substr(v_alphabet, (v_n % 30)::int + 1, 1);
    v_n := v_n / 30;
  end loop;
  return 'B-' || v_out;
end
$$;
revoke all on function public.board_code(text) from public, anon, authenticated;

create index boards_code on public.boards (public.board_code(board_hash));

create table public.board_reports (
  id uuid primary key default gen_random_uuid(),
  board_hash text not null check (board_hash ~ '^[0-9a-f]{64}$'),
  -- The reporting organisation; null for an individual adult's report.
  organisation_id uuid references public.organisations (id) on delete cascade,
  -- Only for an individual adult's report: who made it, so only they see it.
  reporter uuid,
  reason text not null check (reason in ('lost', 'stolen', 'broken')),
  reported_on date not null default current_date,
  expires_on date not null default (current_date + interval '12 months')::date,
  held boolean not null default false,
  checked_on date,
  seen_again date,
  ended_on date,
  ended_why text check (ended_why in ('back', 'refused', 'expired')),
  check ((organisation_id is null) <> (reporter is null)),
  check ((ended_on is null) = (ended_why is null))
);
create unique index board_reports_open on public.board_reports
  (board_hash, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where ended_on is null;
alter table public.board_reports enable row level security;
revoke all on public.board_reports from public, anon, authenticated;

-- Boards already marked lost (migration 0220) become reports, then the old columns go.
insert into public.board_reports (board_hash, organisation_id, reason, reported_on, expires_on,
  seen_again)
select b.board_hash, b.organisation_id, 'lost', b.lost_at,
       (b.lost_at + interval '12 months')::date, b.seen_after_lost
  from public.boards b
 where b.lost_at is not null and b.organisation_id is not null;

drop trigger board_lost_seen on public.boards;
drop function public.board_lost_seen();
drop function public.org_boards(uuid);
drop function public.set_board_lost(uuid, uuid, boolean);
alter table public.boards drop column seen_after_lost, drop column lost_at;

/** Open now: not ended and not past its 12 months. */
create function public.board_report_open(r public.board_reports) returns boolean
language sql stable
set search_path = ''
as $$
  select r.ended_on is null and r.expires_on >= current_date
$$;
revoke all on function public.board_report_open(public.board_reports) from public, anon, authenticated;

/**
 * A board was seen (inserted, or board_seen moved its last-seen date): an open report of the same
 * board from another context is marked seen again today (EL-44): an organisation's report by a
 * sighting anywhere else (another organisation, or an adult outside any); an individual's report by
 * a sighting inside an organisation (an individual's own use can't be told from anyone else's).
 */
create function public.board_report_seen() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.last_seen is not distinct from old.last_seen then
    return null;
  end if;
  update public.board_reports r
     set seen_again = current_date
   where r.board_hash = new.board_hash
     and r.ended_on is null
     and r.expires_on >= current_date
     and r.seen_again is distinct from current_date
     and ((r.organisation_id is not null and r.organisation_id is distinct from new.organisation_id)
       or (r.organisation_id is null and new.organisation_id is not null));
  return null;
end
$$;
revoke all on function public.board_report_seen() from public, anon, authenticated;

create trigger board_report_seen after insert or update on public.boards
  for each row execute function public.board_report_seen();

/** Holds the week's reports from one organisation or adult once there are five or more (EL-43). */
create function public.board_reports_hold(p_org uuid, p_reporter uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  select count(*) into v_count
    from public.board_reports r
   where r.reported_on > current_date - 7
     and (r.organisation_id = p_org or r.reporter = p_reporter);
  if v_count < 5 then return false; end if;
  update public.board_reports r
     set held = true
   where r.reported_on > current_date - 7
     and r.checked_on is null
     and r.ended_on is null
     and (r.organisation_id = p_org or r.reporter = p_reporter);
  return true;
end
$$;
revoke all on function public.board_reports_hold(uuid, uuid) from public, anon, authenticated;

create function public.board_register_check() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('board_register') then
    raise exception 'the board register is closed' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.board_register_check() from public, anon, authenticated;

create function public.board_org_admin(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin manages its boards' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.board_org_admin(uuid) from public, anon, authenticated;

/** The organisation's boards with their codes and open reports, for its admin (EL-42, EL-44). */
create function public.org_boards(p_org uuid)
returns table (id uuid, code text, model text, first_seen date, last_seen date, reason text,
  reported_on date, expires_on date, held boolean, seen_again text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.board_org_admin(p_org);
  if not public.legal_switch_on('board_register') then return; end if;
  return query
    select b.id, public.board_code(b.board_hash), b.model, b.first_seen, b.last_seen, r.reason,
           r.reported_on, r.expires_on, r.held, to_char(r.seen_again, 'YYYY-MM')
      from public.boards b
      left join public.board_reports r
        on r.board_hash = b.board_hash and r.organisation_id = p_org
       and r.ended_on is null and r.expires_on >= current_date
     where b.organisation_id = p_org
     order by r.id is null, b.last_seen desc, b.board_hash;
end
$$;

/** The organisation's admin reports one of its boards lost, stolen or broken. True when held. */
create function public.report_org_board(p_org uuid, p_board uuid, p_reason text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_id uuid;
begin
  perform public.board_org_admin(p_org);
  perform public.board_register_check();
  if p_reason is null or p_reason not in ('lost', 'stolen', 'broken') then
    raise exception 'say whether it is lost, stolen or broken' using errcode = '22023';
  end if;
  select board_hash into v_hash from public.boards where id = p_board and organisation_id = p_org;
  if v_hash is null then
    raise exception 'not a board of this organisation' using errcode = 'P0002';
  end if;
  -- A report past its 12 months ends before a new one starts.
  update public.board_reports
     set ended_on = current_date, ended_why = 'expired'
   where board_hash = v_hash and organisation_id = p_org and ended_on is null
     and expires_on < current_date;
  insert into public.board_reports (board_hash, organisation_id, reason)
  values (v_hash, p_org, p_reason)
  returning id into v_id;
  perform public.write_audit('boards.report', 'boards:' || p_board, null,
    jsonb_build_object('reason', p_reason, 'organisation', p_org), null);
  return public.board_reports_hold(p_org, null);
exception when unique_violation then
  raise exception 'this board is already reported' using errcode = '23505';
end
$$;

/** The organisation's admin says the board is back (p_back) or renews the report for 12 months. */
create function public.update_org_board_report(p_org uuid, p_board uuid, p_back boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  perform public.board_org_admin(p_org);
  perform public.board_register_check();
  select board_hash into v_hash from public.boards where id = p_board and organisation_id = p_org;
  update public.board_reports
     set ended_on = case when p_back then current_date end,
         ended_why = case when p_back then 'back' end,
         expires_on = case when p_back then expires_on
                           else (current_date + interval '12 months')::date end
   where board_hash = v_hash and organisation_id = p_org and ended_on is null
     and expires_on >= current_date;
  if not found then
    raise exception 'no open report for this board' using errcode = 'P0002';
  end if;
  perform public.write_audit(case when p_back then 'boards.back' else 'boards.renew' end,
    'boards:' || p_board, null, jsonb_build_object('organisation', p_org), null);
end
$$;

/**
 * An adult reports a board they used outside any organisation, by its code (EL-43). Returns
 * whether the report is held for a check. Without a code that matches exactly one such board,
 * there is nothing to report.
 */
create function public.report_board_by_code(p_code text, p_reason text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_adult();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  v_hashes text[];
begin
  if v_me is null then
    raise exception 'sign in as an adult to report a board' using errcode = '42501';
  end if;
  perform public.board_register_check();
  if p_reason is null or p_reason not in ('lost', 'stolen', 'broken') then
    raise exception 'say whether it is lost, stolen or broken' using errcode = '22023';
  end if;
  if v_code like 'B%' and length(v_code) = 7 then v_code := substr(v_code, 2); end if;
  select array_agg(distinct b.board_hash) into v_hashes
    from public.boards b
   where b.individual and public.board_code(b.board_hash) = 'B-' || v_code;
  if v_hashes is null or cardinality(v_hashes) <> 1 then
    raise exception 'no board with that code' using errcode = 'P0002';
  end if;
  update public.board_reports
     set ended_on = current_date, ended_why = 'expired'
   where board_hash = v_hashes[1] and organisation_id is null and ended_on is null
     and expires_on < current_date;
  insert into public.board_reports (board_hash, reporter, reason)
  values (v_hashes[1], v_me, p_reason);
  perform public.write_audit('boards.report', 'boards:code', null,
    jsonb_build_object('reason', p_reason, 'individual', true), null);
  return public.board_reports_hold(null, v_me);
exception when unique_violation then
  raise exception 'this board is already reported' using errcode = '23505';
end
$$;

/** The adult's own reports (EL-43, EL-44): code, model, reason, dates, and the month seen again. */
create function public.my_board_reports()
returns table (id uuid, code text, model text, reason text, reported_on date, expires_on date,
  held boolean, seen_again text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.current_adult() is null or not public.legal_switch_on('board_register') then
    return;
  end if;
  return query
    select r.id, public.board_code(r.board_hash),
           (select b.model from public.boards b where b.board_hash = r.board_hash limit 1),
           r.reason, r.reported_on, r.expires_on, r.held, to_char(r.seen_again, 'YYYY-MM')
      from public.board_reports r
     where r.reporter = public.current_adult()
       and r.ended_on is null and r.expires_on >= current_date
     order by r.reported_on desc;
end
$$;

/** The adult says their board is back (p_back) or renews their report for 12 months. */
create function public.update_my_board_report(p_report uuid, p_back boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.current_adult() is null then
    raise exception 'sign in as an adult' using errcode = '42501';
  end if;
  perform public.board_register_check();
  update public.board_reports
     set ended_on = case when p_back then current_date end,
         ended_why = case when p_back then 'back' end,
         expires_on = case when p_back then expires_on
                           else (current_date + interval '12 months')::date end
   where id = p_report and reporter = public.current_adult() and ended_on is null
     and expires_on >= current_date;
  if not found then
    raise exception 'no open report' using errcode = 'P0002';
  end if;
  perform public.write_audit(case when p_back then 'boards.back' else 'boards.renew' end,
    'board_reports:' || p_report, null, null, null);
end
$$;

create function public.board_misuse_checker() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('support') or public.has_role('data_protection_officer')) then
    raise exception 'only support or the data protection officer checks held reports'
      using errcode = '42501';
  end if;
end
$$;
revoke all on function public.board_misuse_checker() from public, anon, authenticated;

/** Held reports for the misuse check (EL-43): who reported (organisation or an adult), never where. */
create function public.held_board_reports()
returns table (id uuid, code text, reason text, reported_on date, organisation text,
  individual boolean, week_count int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.board_misuse_checker();
  return query
    select r.id, public.board_code(r.board_hash), r.reason, r.reported_on, o.name,
           r.organisation_id is null,
           (select count(*)::int from public.board_reports w
             where w.reported_on > r.reported_on - 7 and w.reported_on <= r.reported_on
               and (w.organisation_id = r.organisation_id or w.reporter = r.reporter))
      from public.board_reports r
      left join public.organisations o on o.id = r.organisation_id
     where r.held and r.ended_on is null
     order by o.name nulls last, r.reported_on, r.id;
end
$$;

/** Support or the DPO clears held reports (p_ok) or refuses them as misuse, with the reason. */
create function public.check_board_reports(p_ids uuid[], p_ok boolean, p_reason text)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  perform public.board_misuse_checker();
  if p_reason is null or length(trim(p_reason)) < 5 or length(p_reason) > 300 then
    raise exception 'give the reason in 5 to 300 characters' using errcode = '22023';
  end if;
  update public.board_reports
     set held = false,
         checked_on = current_date,
         ended_on = case when p_ok then null else current_date end,
         ended_why = case when p_ok then null else 'refused' end
   where id = any (p_ids) and held and ended_on is null;
  get diagnostics v_n = row_count;
  perform public.write_audit(
    case when p_ok then 'boards.misuse_cleared' else 'boards.misuse_refused' end,
    'board_reports', null, jsonb_build_object('count', v_n, 'ids', to_jsonb(p_ids)), p_reason);
  return v_n;
end
$$;

/** The connected board's code (EL-41) for an admin of an organisation that has it, or null. */
create or replace function public.board_label(p_model text, p_id text) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  if not public.legal_switch_on('board_register') then return null; end if;
  if p_model is null or p_model not in ('microbit', 'pico', 'esp32') then return null; end if;
  if p_id is null or p_id !~ '^[0-9A-Za-z:-]{4,64}$' then return null; end if;
  if public.current_adult() is null then return null; end if;

  select encode(sha256(convert_to(k.secret || ':' || p_model || ':' || upper(p_id), 'UTF8')), 'hex')
    into v_hash from public.board_register_key k;

  return (
    select public.board_code(b.board_hash)
      from public.boards b
     where b.board_hash = v_hash
       and (
         (b.organisation_id is not null and public.is_org_staff(b.organisation_id, true))
         -- a board used by a person on their own: holding its raw ID is the proof, and the code
         -- is what they report it lost with (EL-41)
         or b.individual
       )
     limit 1
  );
end
$$;

revoke all on function public.org_boards(uuid), public.report_org_board(uuid, uuid, text),
  public.update_org_board_report(uuid, uuid, boolean), public.report_board_by_code(text, text),
  public.my_board_reports(), public.update_my_board_report(uuid, boolean),
  public.held_board_reports(), public.check_board_reports(uuid[], boolean, text)
  from public, anon;
grant execute on function public.org_boards(uuid), public.report_org_board(uuid, uuid, text),
  public.update_org_board_report(uuid, uuid, boolean), public.report_board_by_code(text, text),
  public.my_board_reports(), public.update_my_board_report(uuid, boolean),
  public.held_board_reports(), public.check_board_reports(uuid[], boolean, text)
  to authenticated;
