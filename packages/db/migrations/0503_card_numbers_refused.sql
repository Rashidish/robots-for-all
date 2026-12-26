-- Event builder EV-75, EV-PAY-e1 (PCI DSS v4.0.1, SAQ A): no card numbers in free text. Buyers pay
-- only on the provider's own page by redirect, so card data never reaches us; this keeps it out of
-- the places people type: event descriptions and terms, inspection notes, notes at the door and
-- on refunds, programme sessions, stands, merchandise, feedback answers, shared templates, the
-- Talk to us form and live session questions.
--   * has_card_number(text): a run of 13 to 19 digits, spaces and dashes between them allowed,
--     that passes the Luhn check (the check digit every card number carries). Phone numbers,
--     invoice references and bank account numbers are shorter or fail the check, so they pass.
--   * refuse_card_numbers(): a trigger that raises 22023 "no card numbers here" when any column
--     it is given (by name) holds one, on insert and on update. Rows already stored are not
--     changed. The Follow and voice announcements keep their own, stricter check (0357, 0464).
--   * The same rule in apps/web/src/security/card-number.ts (hasCardNumber) lets the event
--     description, programme session and merchandise forms say so before they are sent.

/** True when the text holds a card number: 13 to 19 digits (spaces or dashes between) that pass Luhn. */
create function public.has_card_number(p_text text) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  v_run text;
  v_digits text;
  v_len integer;
  v_sum integer;
  v_d integer;
  j integer;
begin
  if p_text is null or p_text !~ '[0-9]' then
    return false;
  end if;
  -- Runs of digits with single spaces or dashes between them, not touching other digits.
  for v_run in
    select m[1] from regexp_matches(p_text, '([0-9](?:[ -]?[0-9])*)', 'g') as m
  loop
    v_digits := regexp_replace(v_run, '[^0-9]', '', 'g');
    v_len := char_length(v_digits);
    if v_len between 13 and 19 then
      v_sum := 0;
      for j in 0 .. v_len - 1 loop
        v_d := substr(v_digits, v_len - j, 1)::integer;
        if j % 2 = 1 then
          v_d := v_d * 2;
          if v_d > 9 then
            v_d := v_d - 9;
          end if;
        end if;
        v_sum := v_sum + v_d;
      end loop;
      if v_sum % 10 = 0 then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$$;
grant execute on function public.has_card_number(text) to anon, authenticated, service_role;

/** Trigger: refuses the row when any named text column holds a card number. */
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
      raise exception 'no card numbers here: pay only on the payment page' using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;

create trigger competitions_no_card_numbers
  before insert or update of description, extra_terms, impact_story, hackathon_brief, donation_note,
    hidden_reason
  on public.competitions for each row
  execute function public.refuse_card_numbers(
    'description', 'extra_terms', 'impact_story', 'hackathon_brief', 'donation_note',
    'hidden_reason');
create trigger competition_teams_no_card_numbers
  before insert or update of inspection_reason on public.competition_teams for each row
  execute function public.refuse_card_numbers('inspection_reason');
create trigger door_cash_entries_no_card_numbers
  before insert or update of note on public.door_cash_entries for each row
  execute function public.refuse_card_numbers('note');
create trigger ticket_refunds_no_card_numbers
  before insert or update of note on public.ticket_refunds for each row
  execute function public.refuse_card_numbers('note');
create trigger event_sessions_no_card_numbers
  before insert or update of about on public.event_sessions for each row
  execute function public.refuse_card_numbers('about');
create trigger event_stands_no_card_numbers
  before insert or update of about on public.event_stands for each row
  execute function public.refuse_card_numbers('about');
create trigger event_merch_items_no_card_numbers
  before insert or update of about on public.event_merch_items for each row
  execute function public.refuse_card_numbers('about');
create trigger event_feedback_answers_no_card_numbers
  before insert or update of answer on public.event_feedback_answers for each row
  execute function public.refuse_card_numbers('answer');
create trigger shared_event_templates_no_card_numbers
  before insert or update of about, note on public.shared_event_templates for each row
  execute function public.refuse_card_numbers('about', 'note');
create trigger partner_enquiries_no_card_numbers
  before insert or update of message on public.partner_enquiries for each row
  execute function public.refuse_card_numbers('message');
create trigger live_questions_no_card_numbers
  before insert or update of body on public.live_questions for each row
  execute function public.refuse_card_numbers('body');
