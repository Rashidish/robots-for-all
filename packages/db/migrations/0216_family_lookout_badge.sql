-- Cyber CY-d2b (spec docs/specs/cyber.md CY-13): a fifth parent badge, Family Lookout, for making
-- the Family Lookout Plan. The plan is the Try at home of the lesson *Family lock box*
-- (p2-lockbox-01: a family code word, two-step verification on one account, who to call, where
-- the bank's number is); the parent earns the badge by ticking "We built it together" on that
-- page (/home/p2-lockbox-01/), the same tick as Home builder (migration 0067). Nothing about the
-- plan itself reaches the server: it stays on the family's card.

alter table public.parent_badge_awards drop constraint parent_badge_awards_badge_id_check;
alter table public.parent_badge_awards add constraint parent_badge_awards_badge_id_check
  check (badge_id in
    ('curious-parent', 'home-builder', 'showcase-supporter', 'steady-supporter', 'family-lookout'));

create or replace function public.award_parent_badges(p_user uuid) returns text[]
language plpgsql security definer
set search_path = ''
as $$
declare
  v_earned text[] := '{}';
  v_new text[];
  v_lang text;
begin
  if (select count(*) from public.parent_messages m
       where m.user_id = p_user and m.kind = 'question' and m.reply = 'did_it') >= 4 then
    v_earned := array_append(v_earned, 'curious-parent');
  end if;
  if exists (select 1 from public.parent_home_builds h where h.user_id = p_user) then
    v_earned := array_append(v_earned, 'home-builder');
  end if;
  if exists (select 1 from public.parent_showcases s where s.user_id = p_user and s.went) then
    v_earned := array_append(v_earned, 'showcase-supporter');
  end if;
  if public.parent_steady_term(p_user) is not null then
    v_earned := array_append(v_earned, 'steady-supporter');
  end if;
  if exists (select 1 from public.parent_home_builds h
              where h.user_id = p_user and h.lesson_id = 'p2-lockbox-01') then
    v_earned := array_append(v_earned, 'family-lookout');
  end if;
  with ins as (
    insert into public.parent_badge_awards (user_id, badge_id)
      select p_user, b from unnest(v_earned) b
      on conflict do nothing
      returning badge_id
  )
  select coalesce(array_agg(badge_id order by badge_id), '{}') into v_new from ins;
  if cardinality(v_new) > 0 then
    -- The language of the parent's newest weekly question, else English.
    select coalesce((select m.language from public.parent_messages m
                      where m.user_id = p_user order by m.created_at desc limit 1), 'en')
      into v_lang;
    insert into public.parent_messages (user_id, kind, body, language)
      select p_user, 'badge', b, v_lang from unnest(v_new) b;
  end if;
  return v_new;
end
$$;
