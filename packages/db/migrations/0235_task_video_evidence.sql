-- Formal tasks that ask for a video (submissions §3.3, SUB-6b2c): a task's evidence may hold
-- "video": {"sound": "on" | "off"}, one clip of up to 15 seconds; "off" locks the sound off for
-- that task. Learners see the video only while video is allowed for them (my_video_rules) and
-- hand in photos instead otherwise (spec §3.3: a context that asks for video treats it as
-- optional). Everything else as before (migration 0081).

create or replace function public.task_evidence_ok(p jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and coalesce(p->>'code', '') in ('required', 'optional', 'off')
    and coalesce(p->>'notes', '') in ('required', 'optional', 'off')
    and coalesce(p->>'answer_sheet', '') in ('optional', 'off')
    and (p->'photos' is null or jsonb_typeof(p->'photos') = 'null' or (
      jsonb_typeof(p->'photos') = 'object'
      and coalesce(p->'photos'->>'min', '') ~ '^[0-5]$'
      and coalesce(p->'photos'->>'max', '') ~ '^[1-5]$'
      and (p->'photos'->>'min')::int <= (p->'photos'->>'max')::int))
    and (p->'video' is null or (
      jsonb_typeof(p->'video') = 'object'
      and coalesce(p->'video'->>'sound', '') in ('on', 'off')
      and (select count(*) from jsonb_object_keys(p->'video') k where k <> 'sound') = 0))
    and (select count(*) from jsonb_object_keys(p) k
          where k not in ('code', 'photos', 'notes', 'answer_sheet', 'video')) = 0
$$;
