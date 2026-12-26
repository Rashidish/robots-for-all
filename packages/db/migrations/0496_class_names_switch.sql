-- Modules MOD-g4ak (docs/specs/modules.md §5.8, Classes and accounts): nicknames shown to
-- classmates, the class's list of nicknames on the class-code sign-in (M5 step 5a, migration
-- 0015's sign_in_roster), are a sub-switch of the accounts module in the module register's mirror
-- (migration 0187), with its site switch class_names, on (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform, the class's kind of organisation, the organisation and the class
--     (class_accounts_sub_on, migration 0457), so a school or one class can stop the list.
--   * Off, sign_in_roster gives no names for that class, so nobody typing its code sees who is in
--     it; learners sign in with their robot name (AP-c1) or their picture name (AP-c2) and their
--     picture PIN, or tap their nickname among those already signed in on that phone (kept on the
--     phone itself). The page says so in plain words.
--   * Nothing is stored or deleted: nicknames stay, and teachers, parents and the learner still
--     see them as before.
--   * The body below is migration 0015's, with the check added; signature and grants unchanged.

insert into public.module_subs (id, module, feature) values
  ('accounts.class_names', 'accounts', 'class_names');

create or replace function public.sign_in_roster(p_class_code text)
returns table (learner_id uuid, nickname text, avatar text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.nickname, l.avatar
    from public.classes c
    join public.class_learners cl on cl.class_id = c.id
    join public.learners l on l.id = cl.learner_id
   where c.class_code = upper(p_class_code)
     -- MOD-g4ak: the class's names, off for the platform, its kind, its organisation or itself.
     and coalesce(public.class_accounts_sub_on('accounts.class_names', c.id), false)
     and public.has_consent(l.id, 'record') and public.has_consent(l.id, 'class', c.id)
     and exists (select 1 from public.learner_guardians g
                   left join public.adults a on a.user_id = g.user_id
                  where g.learner_id = l.id
                    and (a.locked_until is null or a.locked_until <= now()))
   order by lower(l.nickname)
$$;
