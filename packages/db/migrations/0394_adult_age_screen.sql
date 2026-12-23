-- Access and profile AP-b1 (docs/specs/access-and-profile.md AP-6, AP-6a, owner 2026-12-16): the
-- neutral age screen for adult accounts.
--   * After the one-time code, an adult with no answer gives their full birth date once (no
--     default on the page). The server checks 18 or older with the day, then keeps only the year
--     and month (the first of the month); the day is never stored.
--   * The year and month live in their own table that no app role can read; the adult sees only
--     whether they answered. They are for age groups in impact reports (counts only, IR, later).
--   * A date under 18 pauses the account at once (require_adult refuses it), and the page then
--     leads to the learner route; the phone waits 24 hours before anyone tries again there. The
--     answer cannot be changed afterwards (no quick retry).
--   * While the switch is on, an adult account without an answer can do nothing else until it
--     answers (require_adult refuses it with "answer the age question first").
-- Behind a new adult_age_screen legal switch, off (lawyer review §3.6): while it is off nothing
-- is asked or kept and every account works as before. Public class.
-- Not yet here (AP-b2): signs that an adult account is a child, moving a paused account to the
-- learner route and deleting it after 14 days without a parent's consent.

insert into public.legal_switches (key, about, review_ref) values
  ('adult_age_screen',
   'The neutral age screen for adult accounts: the full birth date is asked once, only the year and month are kept, an under-18 date pauses the account (access and profile AP-6a).',
   '§3.6 Access tiers and the learner profile for life (adult age screen)');

alter table public.adults add column age_paused_at timestamptz;

/** One row per adult who answered 18 or older: the year and month only, never the day. */
create table public.adult_birth_months (
  user_id uuid primary key references public.adults (user_id) on delete cascade,
  birth_month date not null check (birth_month = date_trunc('month', birth_month)::date),
  answered_at timestamptz not null default now()
);
alter table public.adult_birth_months enable row level security;
revoke all on public.adult_birth_months from public, anon, authenticated;

/**
 * Signing in (touch_adult) and the age screen check only this: a signed-in adult whose account
 * is not locked (0015). Internal.
 */
create function public.require_adult_signin() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_adult();
begin
  if v is null then
    raise exception 'sign in as an adult first' using errcode = '42501';
  end if;
  if exists (select 1 from public.adults where user_id = v and locked_until > now()) then
    raise exception 'this account is locked because it was not used for over a year; contact Robots For All to keep it, or it will be deleted' using errcode = '42501';
  end if;
  return v;
end
$$;
revoke all on function public.require_adult_signin() from public, anon, authenticated;

/**
 * Every adult action checks this. Refuses a locked account (0015), an account paused by the age
 * screen, and, while the adult_age_screen switch is on, an account that has not answered yet.
 */
create or replace function public.require_adult() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.require_adult_signin();
begin
  if exists (select 1 from public.adults where user_id = v and age_paused_at is not null) then
    raise exception 'this account is paused: ask a parent or your school to register you' using errcode = '42501';
  end if;
  if public.legal_switch_on('adult_age_screen')
     and not exists (select 1 from public.adult_birth_months b where b.user_id = v) then
    raise exception 'answer the age question first' using errcode = '42501';
  end if;
  return v;
end
$$;

/**
 * For the account page: whether the age screen is on, whether this adult has answered, and
 * whether the account is paused. Never the year or month.
 */
create function public.adult_age_state() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.require_adult_signin();
begin
  return jsonb_build_object(
    'open', public.legal_switch_on('adult_age_screen'),
    'answered', exists (select 1 from public.adult_birth_months b where b.user_id = v),
    'paused', exists (select 1 from public.adults a where a.user_id = v and a.age_paused_at is not null));
end
$$;
revoke all on function public.adult_age_state() from public, anon;
grant execute on function public.adult_age_state() to authenticated;

/**
 * AP-6a: the adult's full birth date, answered once. Returns 'adult' (the year and month kept)
 * or 'under_18' (nothing kept; the account is paused). Refused while the switch is off, when
 * already answered, and for a date in the future or before 1900. The day is used for the check
 * only. Ages are worked out on South Africa's date.
 */
create function public.answer_adult_age(p_birth date) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v uuid := public.require_adult_signin();
  v_today date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if not public.legal_switch_on('adult_age_screen') then
    raise exception 'the age question is not open yet' using errcode = '42501';
  end if;
  if not exists (select 1 from public.adults a where a.user_id = v) then
    raise exception 'sign in as an adult first' using errcode = '42501';
  end if;
  if exists (select 1 from public.adult_birth_months b where b.user_id = v)
     or exists (select 1 from public.adults a where a.user_id = v and a.age_paused_at is not null) then
    raise exception 'the age question was already answered' using errcode = '42501';
  end if;
  if p_birth is null or p_birth > v_today or p_birth < date '1900-01-01' then
    raise exception 'give a real birth date' using errcode = '22023';
  end if;
  if (p_birth + interval '18 years')::date > v_today then
    update public.adults set age_paused_at = now() where user_id = v;
    return 'under_18';
  end if;
  insert into public.adult_birth_months (user_id, birth_month)
    values (v, date_trunc('month', p_birth)::date);
  return 'adult';
end
$$;
revoke all on function public.answer_adult_age(date) from public, anon;
grant execute on function public.answer_adult_age(date) to authenticated;

/** Signing in still works for an account that has not answered or is paused (0343's body). */
create or replace function public.touch_adult(p_display_name text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v uuid := public.require_adult_signin();
begin
  insert into public.adults (user_id, display_name)
  values (v, coalesce(nullif(btrim(p_display_name), ''), 'Robots For All member'))
  on conflict (user_id) do update
    set last_seen_at = now(), dormancy_notices = 0, deletion_due_at = null,
        display_name = coalesce(nullif(btrim(p_display_name), ''), public.adults.display_name);
  perform public.count_place('adult', v, null, public.request_area());
end
$$;
