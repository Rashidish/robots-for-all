-- Electronics lab EL-k2b1 (docs/specs/electronics-lab.md EL-40; lawyer review §3.4): an
-- organisation marks its boards lost or stolen. Its admin sees the organisation's boards (model,
-- a short label from the keyed hash, first and last seen) and marks one lost, or found. When a
-- board marked lost is seen again, anywhere, the organisation that lost it sees the date it was
-- seen, and nothing else: never where, by whom, or in which organisation. Behind the
-- `board_register` legal switch like the register itself.

alter table public.boards
  add column lost_at date,
  add column seen_after_lost date,
  add check (seen_after_lost is null or lost_at is not null);

/**
 * A board was seen (inserted, or board_seen moved its dates): every row of the same board that is
 * marked lost gets today's date as seen again. Changes to lost_at or seen_after_lost themselves
 * aren't sightings, so the update below doesn't call itself again.
 */
create function public.board_lost_seen() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (old.lost_at is distinct from new.lost_at
      or old.seen_after_lost is distinct from new.seen_after_lost) then
    return null;
  end if;
  update public.boards
     set seen_after_lost = current_date
   where board_hash = new.board_hash
     and lost_at is not null
     and seen_after_lost is distinct from current_date;
  return null;
end
$$;
revoke all on function public.board_lost_seen() from public, anon, authenticated;

create trigger board_lost_seen after insert or update on public.boards
  for each row execute function public.board_lost_seen();

/** The organisation's boards, for its admin only, while the register is open (EL-40). */
create function public.org_boards(p_org uuid)
returns table (id uuid, label text, model text, first_seen date, last_seen date, lost_at date,
  seen_after_lost date)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  if not public.legal_switch_on('board_register') then return; end if;
  return query
    select b.id, upper(left(b.board_hash, 6)), b.model, b.first_seen, b.last_seen, b.lost_at,
           b.seen_after_lost
      from public.boards b
     where b.organisation_id = p_org
     order by b.lost_at is null, b.last_seen desc, b.board_hash;
end
$$;

/** The organisation's admin marks one of its boards lost or stolen (p_lost), or found again. */
create function public.set_board_lost(p_org uuid, p_board uuid, p_lost boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin marks boards' using errcode = '42501';
  end if;
  if not public.legal_switch_on('board_register') then
    raise exception 'the board register is closed' using errcode = '42501';
  end if;
  update public.boards
     set lost_at = case when p_lost then coalesce(lost_at, current_date) end,
         seen_after_lost = case when p_lost then seen_after_lost end
   where id = p_board and organisation_id = p_org;
  if not found then
    raise exception 'not a board of this organisation' using errcode = 'P0002';
  end if;
end
$$;

revoke all on function public.org_boards(uuid), public.set_board_lost(uuid, uuid, boolean)
  from public, anon;
grant execute on function public.org_boards(uuid), public.set_board_lost(uuid, uuid, boolean)
  to authenticated;
