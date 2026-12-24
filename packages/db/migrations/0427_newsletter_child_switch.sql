-- Modules MOD-g4q (docs/specs/modules.md §5.8): the newsletter's child edition (newsletter spec
-- NL-0, migration 0124) is a sub-switch of the newsletter module in the module register's mirror
-- (migration 0187), with its site switch newsletter_child (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform: the newsletter is per person, with no organisation to ask (MOD-c4).
--     Only the sub-switch's own platform value is read, not module_sub_on: News in the app has
--     never waited for the newsletter module's legal switch (newsletter_subscriptions is about
--     email and WhatsApp sign-ups), so that switch being off must not empty learners' News.
--   * Off, a learner's session gets no issues (and so no new-issue dot); the adult edition carries
--     on. Issues already written keep their child edition, so switching it on again shows them.

insert into public.module_subs (id, module, feature) values
  ('newsletter.child_edition', 'newsletter', 'newsletter_child');

/**
 * The News page: the last 12 published issues in the caller's edition (a learner's session gets
 * the child edition, an adult's the adult one), in p_lang where the issue has it, else English.
 * While the child edition is switched off, a learner gets none.
 */
create or replace function public.news_issues(p_lang text default 'en')
returns table (id uuid, month text, special smallint, published_at timestamptz,
  edition text, title text, blocks jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  ed text;
begin
  if public.current_learner() is not null then
    ed := 'child';
  elsif auth.uid() is not null and coalesce(auth.jwt() ->> 'kind', '') <> 'learner' then
    ed := 'adult';
  else
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if ed = 'child' and exists (select 1 from public.module_sub_values v
      where v.sub = 'newsletter.child_edition' and v.level = 'platform' and not v.is_on) then
    return;
  end if;
  return query
    select i.id, i.month, i.special, i.published_at, ed,
           coalesce(e -> p_lang, e -> 'en') ->> 'title',
           coalesce(coalesce(e -> p_lang, e -> 'en') -> 'blocks', '[]'::jsonb)
      from public.newsletter_issues i,
           lateral (select case when ed = 'child' then i.child else i.adult end as e) x
     where i.status = 'published'
       and i.published_at <= now()
       and coalesce(e -> p_lang, e -> 'en') is not null
     order by i.published_at desc
     limit 12;
end;
$$;
revoke all on function public.news_issues(text) from public, anon;
grant execute on function public.news_issues(text) to authenticated;
