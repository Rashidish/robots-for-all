-- Electronics lab EL-l2 (docs/specs/electronics-lab.md EL-45, EL-46): the finder and the way home.
--
-- When a board listed as lost by its owner is used in another organisation, only that
-- organisation's adult admin (or the parent of a family group) sees a neutral note on its Boards
-- list: "This board is listed as lost by its owner. You can return it through Robots For All."
-- Learners and children never see it, and nothing tells the owner where the board is.
--
-- The finder may ask to return it. The owner answers yes or no without giving a reason. Email
-- addresses are exchanged only when both sides chose to share them; a yes without both is
-- arranged by Robots For All support (courier). A no, or the finder withdrawing, tells the other
-- side nothing more than "not taken up". Everything sits behind the `board_register` legal switch,
-- and every step goes into the audit log.

create table public.board_returns (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.board_reports (id) on delete cascade,
  -- The organisation where the board was found, and the adult admin who asked.
  finder_org uuid not null references public.organisations (id) on delete cascade,
  finder_adult uuid not null references auth.users (id) on delete cascade,
  finder_share boolean not null,
  -- The owner's adult who answered (the organisation's admin, or the person who reported it).
  owner_adult uuid references auth.users (id) on delete set null,
  owner_share boolean,
  status text not null default 'asked'
    check (status in ('asked', 'contacts', 'courier', 'declined', 'withdrawn', 'done')),
  asked_on date not null default current_date,
  asked_at timestamptz not null default clock_timestamp(),
  answered_on date,
  closed_on date
);
create unique index board_returns_open on public.board_returns (report_id, finder_org)
  where status in ('asked', 'contacts', 'courier');
alter table public.board_returns enable row level security;
revoke all on public.board_returns from public, anon, authenticated;

/** A report others may be told about: open, and not held for the misuse check. */
create function public.board_report_listed(r public.board_reports) returns boolean
language sql stable
set search_path = ''
as $$
  select r.ended_on is null and r.expires_on >= current_date and not r.held
$$;

/** The open report another reporter has on this board, as seen from organisation p_org. */
create function public.board_report_elsewhere(p_hash text, p_org uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select r.id from public.board_reports r
   where r.board_hash = p_hash and public.board_report_listed(r)
     and r.organisation_id is distinct from p_org
   order by r.reported_on
   limit 1
$$;
revoke all on function public.board_report_elsewhere(text, uuid) from public, anon, authenticated;

/** May the signed-in adult answer for this report's owner? */
create function public.board_report_owner(p_report uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.board_reports r
     where r.id = p_report
       and ((r.organisation_id is not null and public.is_org_staff(r.organisation_id, true))
         or (r.reporter is not null and r.reporter = public.current_adult()))
  )
$$;
revoke all on function public.board_report_owner(uuid) from public, anon, authenticated;

-- When a report ends (back, refused, expired), its returns close: one already agreed is done.
create function public.board_report_ended() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.board_returns
     set status = case when status = 'asked' then 'withdrawn' else 'done' end,
         closed_on = current_date
   where report_id = new.id and status in ('asked', 'contacts', 'courier');
  return new;
end
$$;
create trigger board_report_ended after update of ended_on on public.board_reports
  for each row when (old.ended_on is null and new.ended_on is not null)
  execute function public.board_report_ended();

/** The owner's view of the latest return on a report: its id and status. */
create function public.board_return_for_owner(p_report uuid)
returns table (return_id uuid, return_status text)
language sql stable security definer
set search_path = ''
as $$
  select x.id, x.status from public.board_returns x
   where x.report_id = p_report and x.status <> 'withdrawn'
   order by x.status = 'asked' desc, x.asked_at desc
   limit 1
$$;
revoke all on function public.board_return_for_owner(uuid) from public, anon, authenticated;

/**
 * The organisation's boards (EL-42, EL-44, EL-45). Adds, for the finder: lost_elsewhere (listed
 * as lost by its owner) and finding (their own return's status, a decline shown only as
 * 'declined'); for the owner: return_id and return_status on their own open report.
 */
drop function public.org_boards(uuid);
create function public.org_boards(p_org uuid)
returns table (id uuid, code text, model text, first_seen date, last_seen date, reason text,
  reported_on date, expires_on date, held boolean, seen_again text, lost_elsewhere boolean,
  finding text, return_id uuid, return_status text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.board_org_admin(p_org);
  if not public.legal_switch_on('board_register') then return; end if;
  return query
    select b.id, public.board_code(b.board_hash), b.model, b.first_seen, b.last_seen, r.reason,
           r.reported_on, r.expires_on, r.held, to_char(r.seen_again, 'YYYY-MM'),
           e.report_id is not null,
           (select x.status from public.board_returns x
             where x.report_id = e.report_id and x.finder_org = p_org and x.status <> 'withdrawn'
             order by x.asked_at desc limit 1),
           o.return_id, o.return_status
      from public.boards b
      left join public.board_reports r
        on r.board_hash = b.board_hash and r.organisation_id = p_org
       and r.ended_on is null and r.expires_on >= current_date
      left join lateral (select public.board_report_elsewhere(b.board_hash, p_org) as report_id) e
        on true
      left join lateral public.board_return_for_owner(r.id) o on r.id is not null
     where b.organisation_id = p_org
     order by e.report_id is null, r.id is null, b.last_seen desc, b.board_hash;
end
$$;

/** A person's own reports, with any return on them (EL-43, EL-46). */
drop function public.my_board_reports();
create function public.my_board_reports()
returns table (id uuid, code text, model text, reason text, reported_on date, expires_on date,
  held boolean, seen_again text, return_id uuid, return_status text)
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
           r.reason, r.reported_on, r.expires_on, r.held, to_char(r.seen_again, 'YYYY-MM'),
           o.return_id, o.return_status
      from public.board_reports r
      left join lateral public.board_return_for_owner(r.id) o on true
     where r.reporter = public.current_adult()
       and r.ended_on is null and r.expires_on >= current_date
     order by r.reported_on desc;
end
$$;

/** The finder's admin asks to return a board listed as lost (EL-46). */
create function public.ask_board_return(p_org uuid, p_board uuid, p_share boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_report uuid;
begin
  perform public.board_org_admin(p_org);
  perform public.board_register_check();
  select board_hash into v_hash from public.boards where id = p_board and organisation_id = p_org;
  v_report := public.board_report_elsewhere(v_hash, p_org);
  if v_report is null then
    raise exception 'this board is not listed as lost' using errcode = 'P0002';
  end if;
  begin
    insert into public.board_returns (report_id, finder_org, finder_adult, finder_share)
    values (v_report, p_org, public.current_adult(), coalesce(p_share, false));
  exception when unique_violation then
    raise exception 'a return is already asked for' using errcode = '23505';
  end;
  perform public.write_audit('boards.return_asked', 'boards:' || p_board, null,
    jsonb_build_object('organisation', p_org, 'share', coalesce(p_share, false)), null);
end
$$;

/** The finder's admin withdraws their return before it is done. */
create function public.withdraw_board_return(p_org uuid, p_board uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  perform public.board_org_admin(p_org);
  perform public.board_register_check();
  select board_hash into v_hash from public.boards where id = p_board and organisation_id = p_org;
  update public.board_returns x
     set status = 'withdrawn', closed_on = current_date
    from public.board_reports r
   where x.report_id = r.id and r.board_hash = v_hash and x.finder_org = p_org
     and x.status in ('asked', 'contacts', 'courier');
  if not found then
    raise exception 'no return to withdraw' using errcode = 'P0002';
  end if;
  perform public.write_audit('boards.return_withdrawn', 'boards:' || p_board, null,
    jsonb_build_object('organisation', p_org), null);
end
$$;

/**
 * The owner answers (EL-46): no; yes sharing their email (exchanged only if the finder shared
 * too); or yes through Robots For All, which support arranges.
 */
create function public.answer_board_return(p_return uuid, p_yes boolean, p_share boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ret public.board_returns;
  v_status text;
begin
  perform public.board_register_check();
  select * into v_ret from public.board_returns where id = p_return;
  if v_ret.id is null or not public.board_report_owner(v_ret.report_id) then
    raise exception 'only the board''s owner answers' using errcode = '42501';
  end if;
  if v_ret.status <> 'asked' then
    raise exception 'this return is already answered' using errcode = '22023';
  end if;
  v_status := case
    when not coalesce(p_yes, false) then 'declined'
    when coalesce(p_share, false) and v_ret.finder_share then 'contacts'
    else 'courier' end;
  update public.board_returns
     set status = v_status, owner_adult = public.current_adult(),
         owner_share = coalesce(p_yes, false) and coalesce(p_share, false),
         answered_on = current_date,
         closed_on = case when v_status = 'declined' then current_date end
   where id = p_return;
  perform public.write_audit('boards.return_answered', 'board_returns:' || p_return, null,
    jsonb_build_object('status', v_status), null);
  return v_status;
end
$$;

/** The other side's name and email, once both agreed to share them (EL-46). */
create function public.board_return_contact(p_return uuid)
returns table (name text, email text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_ret public.board_returns;
  v_other uuid;
begin
  perform public.board_register_check();
  select * into v_ret from public.board_returns where id = p_return and status = 'contacts';
  if v_ret.id is null then return; end if;
  if public.board_report_owner(v_ret.report_id) then
    v_other := v_ret.finder_adult;
  elsif public.is_org_staff(v_ret.finder_org, true) then
    v_other := v_ret.owner_adult;
  else
    return;
  end if;
  return query
    select a.display_name, u.email::text
      from auth.users u left join public.adults a on a.user_id = u.id
     where u.id = v_other;
end
$$;

/** The finder's view of their return's contact, by board (the finder has no return id). */
create function public.board_return_id(p_org uuid, p_board uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  perform public.board_org_admin(p_org);
  select board_hash into v_hash from public.boards where id = p_board and organisation_id = p_org;
  return (
    select x.id from public.board_returns x join public.board_reports r on r.id = x.report_id
     where r.board_hash = v_hash and x.finder_org = p_org and x.status = 'contacts'
     limit 1
  );
end
$$;

/** Back office: returns support arranges, with both sides' contacts (support and the DPO). */
create function public.courier_board_returns()
returns table (id uuid, code text, asked_on date, answered_on date, finder text,
  finder_email text, owner text, owner_email text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.board_misuse_checker();
  return query
    select x.id, public.board_code(r.board_hash), x.asked_on, x.answered_on, fo.name,
           (select u.email::text from auth.users u where u.id = x.finder_adult),
           coalesce(oo.name, 'A person on their own'),
           (select u.email::text from auth.users u where u.id = x.owner_adult)
      from public.board_returns x
      join public.board_reports r on r.id = x.report_id
      join public.organisations fo on fo.id = x.finder_org
      left join public.organisations oo on oo.id = r.organisation_id
     where x.status = 'courier'
     order by x.answered_on, x.id;
end
$$;

/** Back office: a courier return is finished (or could not be arranged), with a note. */
create function public.close_board_return(p_return uuid, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.board_misuse_checker();
  if p_note is null or length(trim(p_note)) < 5 or length(p_note) > 300 then
    raise exception 'give a note in 5 to 300 characters' using errcode = '22023';
  end if;
  update public.board_returns set status = 'done', closed_on = current_date
   where id = p_return and status = 'courier';
  if not found then
    raise exception 'no courier return to close' using errcode = 'P0002';
  end if;
  perform public.write_audit('boards.return_closed', 'board_returns:' || p_return, null, null,
    trim(p_note));
end
$$;

revoke all on function public.org_boards(uuid), public.my_board_reports(),
  public.ask_board_return(uuid, uuid, boolean), public.withdraw_board_return(uuid, uuid),
  public.answer_board_return(uuid, boolean, boolean), public.board_return_contact(uuid),
  public.board_return_id(uuid, uuid), public.courier_board_returns(),
  public.close_board_return(uuid, text)
  from public, anon;
grant execute on function public.org_boards(uuid), public.my_board_reports(),
  public.ask_board_return(uuid, uuid, boolean), public.withdraw_board_return(uuid, uuid),
  public.answer_board_return(uuid, boolean, boolean), public.board_return_contact(uuid),
  public.board_return_id(uuid, uuid), public.courier_board_returns(),
  public.close_board_return(uuid, text)
  to authenticated;
