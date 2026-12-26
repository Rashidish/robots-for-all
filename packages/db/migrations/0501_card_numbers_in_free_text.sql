-- Event builder EV-PAY-e1 (docs/specs/event-builder.md EV-75; owner 2026-12-21): no card numbers
-- in free text.
--
-- Buyers pay only on the provider's own page (redirect, SAQ A), so no card data should ever reach
-- our database. People still type things into notes: a door volunteer jotting down a buyer's card,
-- an organiser pasting one into an announcement. This migration refuses that everywhere free text
-- sits next to money or is sent to other people at an event.
--
-- * public.has_card_number(text): true when the text holds 13 to 19 digits that start with 2 to 6
--   (the card networks' first digits) and pass the Luhn check: one group, or whole groups next
--   to each other (3 digits or more each) with a single space or dash between them, as people
--   write cards (4111 1111 1111 1111). A group longer than 19 digits is checked from its start
--   (a card typed straight before its expiry date).
--   The same rule is in apps/web/src/security/card-number.ts, so pages say so before sending.
-- * A check on each free-text column below, NOT VALID: rows already there are left alone (none
--   is expected), every new or changed row is checked. A refused row raises check_violation
--   (23514) naming the constraint `<table>_<column>_no_card`, before anything is audited.
-- * Phone numbers (start with 0, or +27 and only 11 digits), our references (T-, M-, INV-) and
--   bank account numbers (up to 11 digits in South Africa) are never caught.

create function public.luhn_ok(d text) returns boolean
language plpgsql immutable parallel safe
set search_path = ''
as $$
declare
  s integer := 0;
  x integer;
  i integer;
begin
  for i in 1 .. char_length(d) loop
    x := substr(d, char_length(d) - i + 1, 1)::integer;
    if i % 2 = 0 then
      x := x * 2;
      if x > 9 then
        x := x - 9;
      end if;
    end if;
    s := s + x;
  end loop;
  return s % 10 = 0;
end
$$;

create function public.has_card_number(p text) returns boolean
language plpgsql immutable parallel safe
set search_path = ''
as $$
declare
  m text[];
  g text[];
  d text;
  a integer;
  b integer;
  n integer;
begin
  if p is null then
    return false;
  end if;
  -- Groups of 3 or more digits with a single space or dash between them (so dates like
  -- 2026-12-26 never join up).
  for m in select regexp_matches(p, '[0-9]{3,}(?:[ -][0-9]{3,})*', 'g') loop
    g := regexp_split_to_array(m[1], '[ -]');
    for a in 1 .. cardinality(g) loop
      d := '';
      for b in a .. cardinality(g) loop
        d := d || g[b];
        if char_length(d) > 19 then
          -- A long group typed without spaces: its own starts 13 to 19 long.
          if b = a then
            for n in 13 .. 19 loop
              if substr(d, 1, 1) between '2' and '6' and public.luhn_ok(substr(d, 1, n)) then
                return true;
              end if;
            end loop;
          end if;
          exit;
        end if;
        if char_length(d) >= 13 and substr(d, 1, 1) between '2' and '6'
           and public.luhn_ok(d) then
          return true;
        end if;
      end loop;
    end loop;
  end loop;
  return false;
end
$$;
grant execute on function public.has_card_number(text) to authenticated, anon, service_role;
grant execute on function public.luhn_ok(text) to authenticated, anon, service_role;

-- Door sales and their cash-ups (EV-44, 0286).
alter table public.door_cash_entries
  add constraint door_cash_entries_note_no_card check (not public.has_card_number(note)) not valid;
alter table public.door_cashups
  add constraint door_cashups_explanation_no_card
    check (not public.has_card_number(explanation)) not valid;

-- Refunds, transfers and the waiting list (EV-42, EV-43; 0284, 0287).
alter table public.ticket_refunds
  add constraint ticket_refunds_note_no_card check (not public.has_card_number(note)) not valid;
alter table public.ticket_transfers
  add constraint ticket_transfers_name_no_card check (not public.has_card_number(name)) not valid;
alter table public.ticket_waitlist
  add constraint ticket_waitlist_name_no_card check (not public.has_card_number(name)) not valid;

-- What buyers see and type (EV-39; 0284).
alter table public.ticket_types
  add constraint ticket_types_name_no_card check (not public.has_card_number(name)) not valid;
alter table public.ticket_orders
  add constraint ticket_orders_buyer_name_no_card
    check (not public.has_card_number(buyer_name)) not valid,
  -- The card machine slip's reference at the door (0286): the slip's number, never the card's.
  add constraint ticket_orders_door_note_no_card
    check (not public.has_card_number(door_note)) not valid;

-- Merchandise, donations and sponsor packages (EV-48, EV-49; 0302, 0303).
alter table public.event_merch_items
  add constraint event_merch_items_name_no_card check (not public.has_card_number(name)) not valid,
  add constraint event_merch_items_about_no_card check (not public.has_card_number(about)) not valid;
alter table public.competitions
  add constraint competitions_donation_note_no_card
    check (not public.has_card_number(donation_note)) not valid;
alter table public.event_sponsor_packages
  add constraint event_sponsor_packages_name_no_card
    check (not public.has_card_number(name)) not valid;

-- Messages to everyone at an event: Follow announcements (0357) and voice announcements (0464),
-- which already refuse 13 to 19 digits in a row in their own functions.
alter table public.event_announcements
  add constraint event_announcements_body_no_card check (not public.has_card_number(body)) not valid;
alter table public.event_voice_announcements
  add constraint event_voice_announcements_body_no_card
    check (not public.has_card_number(body)) not valid;
