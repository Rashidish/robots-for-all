-- Access and profile AP-10 (AP-b6a): evaluation passes for funders and evaluators. The back office
-- issues a pass for a named person and their organisation (migration 0409, private): a private
-- link, 30 days by default and at most 90, revocable. Opening the link (/evaluate/) calls
-- open_evaluation_pass() with the secret from the link's fragment; while the pass is good the site
-- shows an *Evaluation* marker on every page and opens the *Register free* gate, read-only. There
-- is no account: the visitor signs in to nothing and nothing about them is kept.
--
-- Kept: the holder's name and organisation (adults, given by the owner who issues the pass; legal
-- basis: legitimate interest in letting funders evaluate the platform, and in knowing who was let
-- in), who issued and revoked it and when, and per pass the days it was opened and how often (each
-- pass logged, AP-10). Only the link's secret's SHA-256 is stored. A pass is deleted a year after
-- it ends (0409). Nothing here names a learner.

create table public.evaluation_passes (
  id uuid primary key default gen_random_uuid(),
  holder text not null check (char_length(btrim(holder)) between 2 and 80),
  organisation text not null check (char_length(btrim(organisation)) between 2 and 120),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 300),
  check (expires_at > issued_at and expires_at <= issued_at + interval '90 days')
);

create table public.evaluation_pass_opens (
  pass_id uuid not null references public.evaluation_passes (id) on delete cascade,
  day date not null,
  opens int not null default 1 check (opens > 0),
  primary key (pass_id, day)
);

alter table public.evaluation_passes enable row level security;
alter table public.evaluation_pass_opens enable row level security;
revoke all on public.evaluation_passes from public, anon, authenticated;
revoke all on public.evaluation_pass_opens from public, anon, authenticated;

/**
 * Opens an evaluation pass by its link's secret: the holder, organisation and end when the pass is
 * good (issued, not revoked, not ended), and the opening counted for today; no row otherwise. The
 * secret is 64 hex characters, so it can't be guessed, and a bad one tells nothing.
 */
create function public.open_evaluation_pass(p_token text, p_now timestamptz default now())
returns table (holder text, organisation text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pass public.evaluation_passes%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select * into v_pass from public.evaluation_passes p
   where p.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and p.revoked_at is null and p.expires_at > p_now;
  if not found then
    return;
  end if;
  insert into public.evaluation_pass_opens (pass_id, day)
    values (v_pass.id, (p_now at time zone 'Africa/Johannesburg')::date)
  on conflict (pass_id, day) do update set opens = public.evaluation_pass_opens.opens + 1;
  return query select v_pass.holder, v_pass.organisation, v_pass.expires_at;
end
$$;

revoke all on function public.open_evaluation_pass(text, timestamptz) from public;
grant execute on function public.open_evaluation_pass(text, timestamptz) to anon, authenticated;
