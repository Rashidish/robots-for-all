-- One historical fact on every lesson, Machines and Electronics topic and Electronics map (owner,
-- 2026-11-29): a reviewer ticks "history fact checked" before approving any of them. Only the
-- checklist keys change; record_review reads them from these two functions.

create or replace function public.review_checklist_keys() returns text[]
language sql immutable
as $$
  select array['safety', 'electrical', 'age_language', 'caps', 'parts_cost', 'ai_read', 'templates', 'history']
$$;

create or replace function public.review_checklist_keys_for(p_type text) returns text[]
language sql immutable
as $$
  select case p_type
    when 'world' then array['challenge_clear', 'can_finish', 'fair_points', 'fits_floor', 'child_theme']
    when 'language' then array['meaning_kept', 'safety_exact', 'child_words', 'local_terms', 'no_english_left']
    when 'translation' then array['meaning_kept', 'safety_exact', 'child_words', 'local_terms', 'no_english_left', 'ai_read']
    when 'badge' then array['picture_clear', 'no_words', 'words_right', 'rule_fair', 'child_safe']
    when 'machine' then array['explains_right', 'safety', 'stand_ins', 'picture_no_words', 'age_language', 'caps', 'history', 'ai_read']
    when 'electronics' then array['explains_right', 'electrical_safety', 'stand_ins', 'picture_no_words', 'age_language', 'caps', 'prices', 'history', 'ai_read']
    when 'electronics_map' then array['parts_right', 'all_families', 'electrical_safety', 'picture_no_words', 'list_alone', 'history', 'ai_read']
    else public.review_checklist_keys()
  end
$$;
