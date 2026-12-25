-- Event builder EV-PAY-e1 (docs/specs/event-builder.md EV-75; owner 2026-12-21): no card numbers
-- in free text. PCI DSS SAQ A holds only while no card data reaches us, so the free text around
-- event money refuses anything that looks like a card number: 13 to 19 digits (spaces and dashes
-- allowed between them) that pass the Luhn check. Checked by the database as rows are written,
-- whatever page or service writes them:
--   ticket orders (the buyer's name, the door sale's note), ticket types' names, door cash entries'
--   notes, cash-up explanations, refund notes, merchandise items' names and about, and the event's
--   donation note.

/** True when the text holds something that looks like a card number (13 to 19 digits, Luhn). */
create function public.has_card_number(p_text text) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_run text;
  v_digits text;
  v_len int;
  v_sum int;
  v_d int;
  i int;
begin
  if p_text is null then return false; end if;
  -- Each run of digits, with single spaces or dashes between them.
  for v_run in select m[1] from regexp_matches(p_text, '([0-9](?:[ -]?[0-9])*)', 'g') as m loop
    v_digits := regexp_replace(v_run, '[^0-9]', '', 'g');
    v_len := char_length(v_digits);
    -- The whole run, as a card number is written (windows inside longer runs would match far
    -- too often).
    if v_len < 13 or v_len > 19 then continue; end if;
    v_sum := 0;
    for i in 0 .. v_len - 1 loop
      v_d := substr(v_digits, v_len - i, 1)::int;
      if i % 2 = 1 then
        v_d := v_d * 2;
        if v_d > 9 then v_d := v_d - 9; end if;
      end if;
      v_sum := v_sum + v_d;
    end loop;
    if v_sum % 10 = 0 then return true; end if;
  end loop;
  return false;
end
$$;

/** Refuses a row whose named text columns (the trigger's arguments) hold a card number. */
create function public.refuse_card_numbers() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if public.has_card_number(v_row ->> v_col) then
      raise exception 'no card numbers here: card details are typed only on the payment provider''s page'
        using errcode = '22023';
    end if;
  end loop;
  return new;
end
$$;

create trigger ticket_orders_no_card_numbers before insert or update of buyer_name, door_note
  on public.ticket_orders
  for each row execute function public.refuse_card_numbers('buyer_name', 'door_note');
create trigger ticket_types_no_card_numbers before insert or update of name
  on public.ticket_types
  for each row execute function public.refuse_card_numbers('name');
create trigger door_cash_entries_no_card_numbers before insert or update of note
  on public.door_cash_entries
  for each row execute function public.refuse_card_numbers('note');
create trigger door_cashups_no_card_numbers before insert or update of explanation
  on public.door_cashups
  for each row execute function public.refuse_card_numbers('explanation');
create trigger ticket_refunds_no_card_numbers before insert or update of note
  on public.ticket_refunds
  for each row execute function public.refuse_card_numbers('note');
create trigger event_merch_items_no_card_numbers before insert or update of name, about
  on public.event_merch_items
  for each row execute function public.refuse_card_numbers('name', 'about');
create trigger competitions_no_card_numbers before update of donation_note
  on public.competitions
  for each row execute function public.refuse_card_numbers('donation_note');

revoke all on function public.has_card_number(text), public.refuse_card_numbers()
  from public, anon, authenticated;
