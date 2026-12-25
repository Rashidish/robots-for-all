-- Outcome packages OP-a3 (docs/specs/outcome-packages.md §5a.1): partner trainers, verified and
-- listed like coaches.
--
-- * Teacher training days and talks (the add-on, OP-2 and OP-5) are delivered by partners, not by
--   Robots For All staff. A partner trainer is an adult account named by a coach verifier or
--   support, with the partner they work for and what they deliver (training days, talks).
-- * They pass the same safeguarding checks as volunteer coaches (live_check_kinds, migration
--   0241: the owner changes one list for both once the lawyer confirms it), recorded as dates
--   only: never a document, an ID number or a certificate number. They are also trained on our
--   material for each thing they deliver (the date only).
-- * A verifier verifies once every required check is done and in date and each thing they
--   deliver has its training; a check that runs out makes them unverified again, as for coaches.
-- * Being a partner trainer never lets anyone host a live session: that stays live_coaches.
-- * How partners are paid and the partner agreement wait for the lawyer (§5a.1); partner names
--   are never shown on the public site (Tell marketing, 2026-12-25).
--
-- Threat notes:
--   * Verifiers can't add, check or verify themselves; every step is in the audit log.
--   * Stopping a trainer needs a reason; they can't be added again without support.
--   * The list holds an account's display name, the partner's name and dates: nothing else.
-- Private class (ADR-0029: back-office people work, beside the outcome packages, migration 0461).

create table public.partner_trainers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  partner text not null check (char_length(btrim(partner)) between 2 and 120),
  offers text[] not null check (cardinality(offers) between 1 and 2
    and offers <@ array['training_days', 'talks']::text[]),
  added_at timestamptz not null default now(),
  added_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  note text check (note is null or char_length(note) <= 500)
);

/** The safeguarding checks, from the coaches' list: dates only. */
create table public.partner_trainer_checks (
  user_id uuid not null references public.partner_trainers (user_id) on delete cascade,
  kind text not null references public.live_check_kinds (key) on delete cascade,
  done_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (user_id, kind)
);

/** Trained on our material for each thing they deliver: the date only. */
create table public.partner_trainer_material (
  user_id uuid not null references public.partner_trainers (user_id) on delete cascade,
  offer text not null check (offer in ('training_days', 'talks')),
  trained_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (user_id, offer)
);

alter table public.partner_trainers enable row level security;
alter table public.partner_trainer_checks enable row level security;
alter table public.partner_trainer_material enable row level security;
revoke all on public.partner_trainers, public.partner_trainer_checks,
  public.partner_trainer_material from public, anon, authenticated;

/** Every required safeguarding check done and in date, and training for each thing delivered. */
create function public.partner_trainer_ready(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.partner_trainers t where t.user_id = p_user)
    and not exists (
      select 1 from public.live_check_kinds k
        left join public.partner_trainer_checks c on c.kind = k.key and c.user_id = p_user
       where k.required and (c.done_on is null or public.live_check_expired(c.done_on, k.valid_months)))
    and not exists (
      select 1 from public.partner_trainers t, unnest(t.offers) o(offer)
       where t.user_id = p_user
         and not exists (select 1 from public.partner_trainer_material m
                          where m.user_id = p_user and m.offer = o.offer))
$$;

/** A required check recorded for this trainer that has run out. */
create function public.partner_trainer_lapsed(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.partner_trainer_checks c
    join public.live_check_kinds k on k.key = c.kind
   where c.user_id = p_user and k.required and public.live_check_expired(c.done_on, k.valid_months))
$$;

/** A partner trainer cleared to deliver: verified, not stopped, no check run out. */
create function public.partner_trainer_verified(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.partner_trainers t
    where t.user_id = p_user and t.verified_at is not null and t.revoked_at is null)
    and not public.partner_trainer_lapsed(p_user)
$$;

/** A verifier names an adult account as a partner's trainer. */
create function public.partner_trainer_add(p_email text, p_partner text, p_offers text[])
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_offers text[];
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  select u.id into v_user from auth.users u
    join public.adults a on a.user_id = u.id
   where lower(u.email) = lower(btrim(coalesce(p_email, '')));
  if v_user is null then
    raise exception 'partner trainers: no adult account with that email' using errcode = 'P0002';
  end if;
  if v_user = auth.uid() then
    raise exception 'another verifier adds you' using errcode = '42501';
  end if;
  if p_partner is null or char_length(btrim(p_partner)) not between 2 and 120 then
    raise exception 'partner trainers: name the partner, in 2 to 120 characters' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct o order by o), '{}') into v_offers
    from unnest(coalesce(p_offers, '{}')) o;
  if cardinality(v_offers) = 0 or not v_offers <@ array['training_days', 'talks']::text[] then
    raise exception 'partner trainers: choose training days, talks or both' using errcode = '22023';
  end if;
  if exists (select 1 from public.partner_trainers where user_id = v_user and revoked_at is not null) then
    raise exception 'partner trainers: this person was stopped; ask support' using errcode = '42501';
  end if;
  insert into public.partner_trainers (user_id, partner, offers, added_by)
    values (v_user, btrim(p_partner), v_offers, auth.uid())
    on conflict (user_id) do update set partner = excluded.partner, offers = excluded.offers;
  perform public.write_audit('partners.trainer_added', 'user:' || v_user, null,
    jsonb_build_object('partner', btrim(p_partner), 'offers', v_offers), null);
  return v_user;
end
$$;

/** A verifier records the date a safeguarding check was done. */
create function public.partner_trainer_record(p_user uuid, p_kind text, p_done date) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'another verifier records your own checks' using errcode = '42501';
  end if;
  if not exists (select 1 from public.partner_trainers where user_id = p_user) then
    raise exception 'partner trainers: not a partner trainer' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.live_check_kinds where key = p_kind) then
    raise exception 'partner trainers: no such check' using errcode = '22023';
  end if;
  if p_done is null or p_done > current_date or p_done < current_date - interval '10 years' then
    raise exception 'partner trainers: the date must be in the last 10 years' using errcode = '22023';
  end if;
  insert into public.partner_trainer_checks (user_id, kind, done_on, recorded_by)
    values (p_user, p_kind, p_done, auth.uid())
    on conflict (user_id, kind) do update set done_on = excluded.done_on,
      recorded_by = excluded.recorded_by, recorded_at = now();
  perform public.write_audit('partners.trainer_check', 'user:' || p_user, null,
    jsonb_build_object('kind', p_kind, 'done_on', p_done), null);
end
$$;

/** A verifier records the date they were trained on our material for one thing they deliver. */
create function public.partner_trainer_trained(p_user uuid, p_offer text, p_done date) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'another verifier records your own training' using errcode = '42501';
  end if;
  if not exists (select 1 from public.partner_trainers t
                  where t.user_id = p_user and p_offer = any (t.offers)) then
    raise exception 'partner trainers: they don''t deliver that' using errcode = '22023';
  end if;
  if p_done is null or p_done > current_date or p_done < current_date - interval '10 years' then
    raise exception 'partner trainers: the date must be in the last 10 years' using errcode = '22023';
  end if;
  insert into public.partner_trainer_material (user_id, offer, trained_on, recorded_by)
    values (p_user, p_offer, p_done, auth.uid())
    on conflict (user_id, offer) do update set trained_on = excluded.trained_on,
      recorded_by = excluded.recorded_by, recorded_at = now();
  perform public.write_audit('partners.trainer_trained', 'user:' || p_user, null,
    jsonb_build_object('offer', p_offer, 'trained_on', p_done), null);
end
$$;

/** A verifier clears a trainer once everything is done and in date. */
create function public.partner_trainer_verify(p_user uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'another verifier verifies you' using errcode = '42501';
  end if;
  if exists (select 1 from public.partner_trainers where user_id = p_user and revoked_at is not null) then
    raise exception 'partner trainers: this person was stopped' using errcode = '42501';
  end if;
  if not public.partner_trainer_ready(p_user) then
    raise exception 'partner trainers: every required check and their training first' using errcode = '22023';
  end if;
  update public.partner_trainers set verified_at = now(), verified_by = auth.uid()
   where user_id = p_user;
  perform public.write_audit('partners.trainer_verified', 'user:' || p_user, null, null, null);
end
$$;

/** A verifier stops a trainer, with a reason. */
create function public.partner_trainer_revoke(p_user uuid, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_note is null or char_length(btrim(p_note)) not between 3 and 500 then
    raise exception 'partner trainers: say why, in 3 to 500 characters' using errcode = '22023';
  end if;
  update public.partner_trainers set revoked_at = now(), note = btrim(p_note) where user_id = p_user;
  if not found then
    raise exception 'partner trainers: not a partner trainer' using errcode = 'P0002';
  end if;
  perform public.write_audit('partners.trainer_stopped', 'user:' || p_user, null,
    jsonb_build_object('why', btrim(p_note)), null);
end
$$;

/** The back office's list of partner trainers (coach verifiers and support). */
create function public.partner_trainer_list() returns table (user_id uuid, display_name text,
  partner text, offers text[], added_at timestamptz, verified_at timestamptz,
  revoked_at timestamptz, ready boolean, verified boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  return query
    select t.user_id, a.display_name, t.partner, t.offers, t.added_at, t.verified_at,
           t.revoked_at, public.partner_trainer_ready(t.user_id),
           public.partner_trainer_verified(t.user_id)
      from public.partner_trainers t
      left join public.adults a on a.user_id = t.user_id
     order by (t.revoked_at is not null), t.partner, a.display_name nulls last
     limit 500;
end
$$;

/** One trainer's checks and training, for the verifier. */
create function public.partner_trainer_checks_of(p_user uuid) returns table (kind text,
  about text, required boolean, done_on date, expires_on date)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  return query
    select k.key, k.about, k.required, c.done_on,
           case when c.done_on is not null and k.valid_months is not null
                then (c.done_on + make_interval(months => k.valid_months))::date end
      from public.live_check_kinds k
      left join public.partner_trainer_checks c on c.kind = k.key and c.user_id = p_user
     order by k.sort, k.key;
  return query
    select 'material:' || o.offer, 'Trained on our material for ' ||
             case o.offer when 'talks' then 'talks' else 'training days' end || '.',
           true, m.trained_on, null::date
      from public.partner_trainers t
      cross join lateral unnest(t.offers) o(offer)
      left join public.partner_trainer_material m on m.user_id = t.user_id and m.offer = o.offer
     where t.user_id = p_user;
end
$$;

revoke all on function public.partner_trainer_ready(uuid), public.partner_trainer_lapsed(uuid),
  public.partner_trainer_verified(uuid), public.partner_trainer_add(text, text, text[]),
  public.partner_trainer_record(uuid, text, date), public.partner_trainer_trained(uuid, text, date),
  public.partner_trainer_verify(uuid), public.partner_trainer_revoke(uuid, text),
  public.partner_trainer_list(), public.partner_trainer_checks_of(uuid)
  from public, anon, authenticated;
grant execute on function public.partner_trainer_add(text, text, text[]),
  public.partner_trainer_record(uuid, text, date), public.partner_trainer_trained(uuid, text, date),
  public.partner_trainer_verify(uuid), public.partner_trainer_revoke(uuid, text),
  public.partner_trainer_list(), public.partner_trainer_checks_of(uuid)
  to authenticated;
