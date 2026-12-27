-- No card numbers in free text (event builder EV-75, EV-PAY-e1; public class). Card details are
-- only ever typed on the payment provider's own page (redirect checkout, PCI DSS SAQ A), so no
-- card number may be kept in our notes, messages or support mail either. One check for the whole
-- database: a run of 13 to 19 digits (spaces or dashes between them allowed) that passes the Luhn
-- check, also when it is the start of a longer run ("4111 1111 1111 1111 123", the code after the
-- number). Typed free text is refused with "no card numbers"; mail that reaches our mailboxes is
-- kept with the number masked, since the sender can't be asked again.
--
-- Covered here: ticket buyers' names and door notes, ticket type names, door cash notes, cash-up
-- explanations and refund notes (0286, 0287), merchandise names and about (k3g), feedback answers (0298),
-- judges' notes and feedback (0055), the donation note on an event (0302), sponsors' messages
-- (0057), "Talk to us" enquiries (0315) and mail kept for a mailbox (0372). Announcements on the
-- Follow page and the big screen already refuse any long digit run (0357, 0464).

/** True when a string of digits passes the Luhn check (and is not one digit repeated). */
create function public.luhn_ok(p_digits text) returns boolean
language plpgsql immutable strict
set search_path = ''
as $$
declare
  v_sum int := 0;
  v_d int;
  v_double boolean := false;
begin
  if p_digits !~ '^[0-9]+$' or p_digits ~ '^(.)\1*$' then
    return false;
  end if;
  for i in reverse char_length(p_digits)..1 loop
    v_d := substr(p_digits, i, 1)::int;
    if v_double then
      v_d := v_d * 2;
      if v_d > 9 then
        v_d := v_d - 9;
      end if;
    end if;
    v_sum := v_sum + v_d;
    v_double := not v_double;
  end loop;
  return v_sum % 10 = 0;
end;
$$;

/**
 * True when the text holds something that looks like a payment card number: groups of digits
 * joined by single spaces or dashes whose first groups make 13 to 19 digits passing the Luhn check.
 */
create function public.has_card_number(p_text text) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_run text;
  v_groups text[];
  v_digits text;
begin
  if p_text is null or p_text !~ '[0-9]{4}' then
    return false;
  end if;
  for v_run in
    select (regexp_matches(p_text, '[0-9](?:[ -]?[0-9]){12,}', 'g'))[1]
  loop
    v_groups := regexp_split_to_array(v_run, '[ -]');
    for i in 1..cardinality(v_groups) loop
      v_digits := '';
      for j in i..cardinality(v_groups) loop
        v_digits := v_digits || v_groups[j];
        exit when char_length(v_digits) > 19;
        if char_length(v_digits) >= 13 and public.luhn_ok(v_digits) then
          return true;
        end if;
      end loop;
    end loop;
  end loop;
  return false;
end;
$$;

/** The text with every run that looks like a card number replaced by "[card number removed]". */
create function public.mask_card_numbers(p_text text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  v_run text;
  v_out text := p_text;
begin
  if not public.has_card_number(p_text) then
    return p_text;
  end if;
  for v_run in
    select (regexp_matches(p_text, '[0-9](?:[ -]?[0-9]){12,}', 'g'))[1]
  loop
    if public.has_card_number(v_run) then
      v_out := replace(v_out, v_run, '[card number removed]');
    end if;
  end loop;
  return v_out;
end;
$$;

grant execute on function public.has_card_number(text) to anon, authenticated;
grant execute on function public.luhn_ok(text) to anon, authenticated;

/** Refuses a row whose named text columns (the trigger's arguments) hold a card number. */
create function public.refuse_card_numbers() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
begin
  for i in 0..tg_nargs - 1 loop
    if public.has_card_number(v_row ->> tg_argv[i]) then
      raise exception 'no card numbers: card details are only typed on the payment page'
        using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;

create trigger ticket_orders_no_card before insert or update of buyer_name, door_note
  on public.ticket_orders for each row
  execute function public.refuse_card_numbers('buyer_name', 'door_note');
create trigger ticket_types_no_card before insert or update of name
  on public.ticket_types for each row execute function public.refuse_card_numbers('name');
create trigger door_cashups_no_card before insert or update of explanation
  on public.door_cashups for each row execute function public.refuse_card_numbers('explanation');
create trigger event_merch_items_no_card before insert or update of name, about
  on public.event_merch_items for each row
  execute function public.refuse_card_numbers('name', 'about');
create trigger door_cash_entries_no_card before insert or update of note
  on public.door_cash_entries for each row execute function public.refuse_card_numbers('note');
create trigger ticket_refunds_no_card before insert or update of note
  on public.ticket_refunds for each row execute function public.refuse_card_numbers('note');
create trigger event_feedback_answers_no_card before insert or update of answer
  on public.event_feedback_answers for each row
  execute function public.refuse_card_numbers('answer');
create trigger competition_judge_notes_no_card before insert or update of notes, strengths, next_step
  on public.competition_judge_notes for each row
  execute function public.refuse_card_numbers('notes', 'strengths', 'next_step');
create trigger competitions_donation_note_no_card before insert or update of donation_note
  on public.competitions for each row execute function public.refuse_card_numbers('donation_note');
create trigger sponsors_no_card before insert or update of message
  on public.sponsors for each row execute function public.refuse_card_numbers('message');
create trigger partner_enquiries_no_card before insert or update of message
  on public.partner_enquiries for each row execute function public.refuse_card_numbers('message');

/** Mail that reaches a mailbox is kept with any card number masked (the sender isn't asked). */
create function public.mail_inbox_mask_cards() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.subject := left(public.mask_card_numbers(new.subject), 200);
  new.body := public.mask_card_numbers(new.body);
  return new;
end;
$$;

create trigger mail_inbox_mask_cards before insert or update of subject, body
  on public.mail_inbox for each row execute function public.mail_inbox_mask_cards();
