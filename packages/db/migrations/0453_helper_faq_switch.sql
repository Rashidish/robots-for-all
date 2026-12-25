-- Modules MOD-g4ae (docs/specs/modules.md §5.8): Common questions (M6 FR-15 to FR-19, migration
-- 0028) are a sub-switch of the AI helper module in the module register's mirror (migration
-- 0187), with its site switch helper_faq, on (packages/modules/src/limits.ts SUB_SWITCHES; a test
-- keeps the two the same).
--   * Read for the platform: a lesson's Common questions are one public list for every reader.
--   * Off, helper_faq_for gives nothing, so the helper service serves an empty list (its edge copy
--     goes within 5 minutes), and the daily job drafts none (helper_faq_on), so no AI is paid for.
--     A trigger also refuses to store new ones, whatever calls it (an error, so helper_faq_store's
--     clearing of the 👎 votes is undone with it). Nothing is deleted: the stored
--     answers and their 👎 votes stay and show again once it is on; asking the helper carries on.

insert into public.module_subs (id, module, feature) values
  ('ai_helper.common_questions', 'ai_helper', 'helper_faq');

/** Whether Common questions are on (MOD-g4ae): the helper's daily job asks before drafting. */
create function public.helper_faq_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on('ai_helper.common_questions', null)
$$;

/** A lesson's Common questions (migration 0028), now none while they are switched off. */
create or replace function public.helper_faq_for(p_lesson text, p_language text)
returns table (item int, q text, a text)
language sql stable security definer
set search_path = ''
as $$
  select (e.n - 1)::int, e.value ->> 'q', e.value ->> 'a'
    from public.helper_faq f,
         jsonb_array_elements(f.items) with ordinality as e(value, n)
   where f.lesson_id = p_lesson and f.language = p_language
     and public.module_sub_on('ai_helper.common_questions', null)
     and (select count(*) from public.helper_faq_votes v
           where v.lesson_id = f.lesson_id and v.language = f.language and v.item = e.n - 1) < 3
   order by e.n
$$;

/** Refuses new or changed answers while Common questions are off, so the stored ones stay. */
create function public.helper_faq_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('ai_helper.common_questions', null) then
    raise exception 'common questions are switched off' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger helper_faq_switch before insert or update on public.helper_faq
  for each row execute function public.helper_faq_guard();

revoke all on function public.helper_faq_on(), public.helper_faq_guard()
  from public, anon, authenticated;
grant execute on function public.helper_faq_on() to service_role;
