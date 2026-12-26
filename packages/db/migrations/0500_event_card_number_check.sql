-- Event builder EV-PAY-e1 (docs/specs/event-builder.md EV-75): no card numbers in free text.
-- Buyers pay only on the provider's own page, by redirect, so no card data reaches our pages,
-- Workers or database (SAQ A). People still type things: a buyer's card number pasted into a
-- door-sale note, a refund note, a sponsor's message or a feedback answer would put card data in
-- our database and take us out of SAQ A. This check refuses it where it is written, whoever
-- writes it and however (every function and every direct write goes through the table).
-- Threat notes:
--   * "Looks like a card number" is a run of 13 to 19 digits once spaces, dashes and dots are
--     taken out, as the Follow page (0357) and voice announcements (0464) already check. It
--     refuses some things that are not cards (a 13-digit ID number too, which never belongs in
--     these fields either); it never lets a card number through, as no Luhn check is needed to
--     refuse.
--   * The trigger names the field, never the text, so the refused number is not written to logs.
--   * Only the event tables' free text is covered here; each new free-text field on an event or
--     payment table adds itself to public.card_number_fields() (checked by a test).

/** True when the text holds a run of 13 to 19 digits once spaces, dashes and dots are removed. */
create function public.has_card_number(p_text text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(regexp_replace(p_text, '[ .\-]', '', 'g') ~ '[0-9]{13,19}', false)
$$;
grant execute on function public.has_card_number(text) to anon, authenticated, service_role;

/**
 * Trigger: refuses a row whose named columns (the trigger's arguments) hold what looks like a
 * card number. A column may be text or an array of text. On an update, only changed fields.
 */
create function public.refuse_card_numbers() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_col text;
  v_val jsonb;
begin
  foreach v_col in array tg_argv loop
    v_val := v_row -> v_col;
    -- An update that leaves the field as it was isn't refused for older text.
    if v_val is null or jsonb_typeof(v_val) = 'null' or v_val = v_old -> v_col then
      continue;
    end if;
    if jsonb_typeof(v_val) = 'array' then
      if exists (select 1 from jsonb_array_elements_text(v_val) x
                 where public.has_card_number(x)) then
        raise exception 'no card numbers in %: payments are made on the provider''s page', v_col
          using errcode = '22023';
      end if;
    elsif public.has_card_number(v_val #>> '{}') then
      raise exception 'no card numbers in %: payments are made on the provider''s page', v_col
        using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;

/** The event and payment tables' free-text fields the card-number check covers. */
create function public.card_number_fields()
returns table (table_name text, column_names text[])
language sql immutable set search_path = '' as $$
  values
    ('competitions', array['name', 'description']),
    ('competition_judge_notes', array['notes']),
    ('sponsors', array['message']),
    ('event_terms', array['body']),
    ('door_cash_entries', array['note']),
    ('ticket_refunds', array['note']),
    ('ticket_orders', array['buyer_name']),
    ('event_sessions', array['title', 'about']),
    ('event_stands', array['about']),
    ('event_merch_items', array['name', 'about']),
    ('event_sponsor_packages', array['name', 'benefits']),
    ('shared_event_templates', array['name', 'about', 'note']),
    ('event_feedback_answers', array['answer']),
    ('event_shifts', array['name', 'place']),
    ('event_announcements', array['body']),
    ('event_voice_announcements', array['body'])
$$;

do $$
declare
  r record;
begin
  for r in select * from public.card_number_fields() loop
    execute format(
      'create trigger no_card_numbers before insert or update on public.%I '
      'for each row execute function public.refuse_card_numbers(%s)',
      r.table_name,
      (select string_agg(quote_literal(c), ', ') from unnest(r.column_names) c));
  end loop;
end $$;
