-- AI Lab AI-26 (docs/specs/ai-lab.md, step AI-f6a): models trained counted for impact
-- reporting, anonymously, like Read to me plays (migration 0247). The AI Lab queues one count on
-- the phone the first time a page trains a model, and one the first time it sends a model to the
-- code editor; the queue is sent signed out through /db/ when online. Each adds 1 to the day's
-- `ai_models` count in stats_daily: the kind of model (item: the trainer, or `maze` for the maze
-- learner), what happened (kind: trained or to_code), the page's language and whether a learner
-- or an adult was signed in on the phone (user_type). Never samples, words, sounds or pictures,
-- and no account, device or time of day. The report builder's minimum group of 10 applies.

/**
 * Adds counts (at most 20 a call). Each: {item, kind: 'trained'|'to_code', language, day?}; a
 * queued count keeps its day (up to 2 days back). A bad one is skipped. Returns how many counted.
 */
create function public.count_ai_models(p_events jsonb, p_who text default null)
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
    raise exception 'send at most 20 counts at a time' using errcode = '22023';
  end if;
  if p_who is not null and p_who not in ('learner', 'adult') then p_who := null; end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      if coalesce(v_event ->> 'kind', '') not in ('trained', 'to_code')
         or coalesce(v_event ->> 'item', '') not in
            ('movement', 'drawing', 'words', 'sensors', 'prediction', 'sound', 'camera', 'maze') then
        continue;
      end if;
      v_day := coalesce((v_event ->> 'day')::date, current_date);
      if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      insert into public.stats_daily as s (day, measure, item, kind, language, user_type, value)
      values (v_day, 'ai_models', v_event ->> 'item', v_event ->> 'kind',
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

revoke all on function public.count_ai_models(jsonb, text) from public;
grant execute on function public.count_ai_models(jsonb, text) to anon, authenticated;
