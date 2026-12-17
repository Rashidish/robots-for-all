-- Voice VO-b2 (spec docs/specs/voice.md VO-12): plays counted for impact reporting, anonymously.
-- The player queues one play when a page starts reading, kept on the phone and sent signed out
-- through /db/ when online (like the print counter, migration 0038). Each play adds 1 to the
-- day's `voice_plays` count in stats_daily: the item read (`<kind>.<id>`, e.g.
-- cyber.one-time-codes), which voice read it (kind: recording or phone), its language and
-- whether a learner or an adult was signed in on the phone (user_type). Nothing else is kept: no
-- account, no device, no time of day. The report builder's minimum group of 10 applies.

/**
 * Adds plays (at most 20 a call). Each: {item, voice: 'recording'|'phone', language, day?}; a
 * queued play keeps its day (up to 2 days back). A bad play is skipped. Returns how many counted.
 */
create function public.count_voice_plays(p_events jsonb, p_who text default null)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_day date;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 plays at a time' using errcode = '22023';
  end if;
  if p_who is not null and p_who not in ('learner', 'adult') then p_who := null; end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      if coalesce(v_event ->> 'voice', '') not in ('recording', 'phone')
         or coalesce(v_event ->> 'item', '') !~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'
         or length(v_event ->> 'item') > 60 then
        continue;
      end if;
      v_day := coalesce((v_event ->> 'day')::date, current_date);
      if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      insert into public.stats_daily as s (day, measure, item, kind, language, user_type, value)
      values (v_day, 'voice_plays', v_event ->> 'item', v_event ->> 'voice',
              v_event ->> 'language', p_who, 1)
      on conflict on constraint stats_daily_cell do update set value = s.value + 1;
      v_kept := v_kept + 1;
    exception when others then
      -- A bad language or day is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

revoke all on function public.count_voice_plays(jsonb, text) from public;
grant execute on function public.count_voice_plays(jsonb, text) to anon, authenticated;
