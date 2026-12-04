-- Try at home (parent engagement PE-1): lessons gain a section for families and a question for
-- parents. A reviewer ticks "Try at home checked" before approving a lesson (tick it when the
-- lesson has none). Only the lesson checklist keys change; record_review reads them from here.

create or replace function public.review_checklist_keys() returns text[]
language sql immutable
as $$
  select array['safety', 'electrical', 'age_language', 'caps', 'parts_cost', 'ai_read', 'templates', 'history', 'try_at_home']
$$;
