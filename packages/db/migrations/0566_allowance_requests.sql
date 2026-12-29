-- Allowances AL-c (docs/specs/allowances.md AL-9, AL-10, AL-16): asking for more.
--   * When a school or club reaches an allowance, the page says so in plain words (from the
--     database's refusal, AL-a1) with two buttons: **Upgrade** for the organisation's admins and
--     **Ask a sponsor** for anyone on its staff. Each records a request for our back office; no
--     price is shown or taken (MOD-19, prices wait for AL-f).
--   * A request names the organisation, which allowance ran out and who asked; it holds no free
--     text from the person asking, so there is nothing to moderate and nothing about a child.
--   * One open request per organisation, kind and allowance: asking again returns the open one,
--     so a second teacher sees it is already asked. The back office answers (migration 0567,
--     private): done or declined, with a reason; a sponsor request is matched to a sponsor deal
--     (AL-e) by hand.
--   * Every request is in the audit log (AL-16).

create table public.allowance_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('upgrade', 'sponsor')),
  allowance text not null check (allowance in (
    'accounts.teachers_per_organisation', 'accounts.grades_per_organisation',
    'accounts.teachers_per_grade', 'accounts.classes_per_teacher',
    'accounts.learners_per_class', 'accounts.learners_per_organisation', 'allowance.grades')),
  asked_by uuid references auth.users (id) on delete set null,
  asked_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'done', 'declined')),
  answer text check (answer is null or char_length(answer) <= 300),
  answered_by uuid references auth.users (id) on delete set null,
  answered_at timestamptz
);
create unique index allowance_requests_one_open
  on public.allowance_requests (organisation_id, kind, allowance) where status = 'open';
alter table public.allowance_requests enable row level security;
revoke all on public.allowance_requests from public, anon, authenticated;

/**
 * Upgrade (the organisation's admins) or Ask a sponsor (anyone on its staff) for one allowance
 * that ran out (AL-10). Returns the request, the open one if it was asked already.
 */
create function public.request_allowance(p_org uuid, p_kind text, p_allowance text)
returns table (id uuid, asked_at timestamptz, already boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_at timestamptz;
begin
  perform public.require_adult();
  if p_kind is null or p_kind not in ('upgrade', 'sponsor') then
    raise exception 'ask to upgrade or ask a sponsor' using errcode = '22023';
  end if;
  if not public.is_org_staff(p_org, p_kind = 'upgrade') then
    raise exception '%', case when p_kind = 'upgrade'
      then 'only your school or club''s admin can upgrade'
      else 'only your school or club''s staff can ask a sponsor' end using errcode = '42501';
  end if;
  if not public.allowance_applies(p_org) then
    raise exception 'your school or club has no allowance to ask about' using errcode = '22023';
  end if;
  select r.id, r.asked_at into v_id, v_at from public.allowance_requests r
   where r.organisation_id = p_org and r.kind = p_kind and r.allowance = p_allowance
     and r.status = 'open';
  if v_id is not null then
    return query select v_id, v_at, true;
    return;
  end if;
  insert into public.allowance_requests (organisation_id, kind, allowance, asked_by)
  values (p_org, p_kind, p_allowance, public.current_adult())
  returning allowance_requests.id, allowance_requests.asked_at into v_id, v_at;
  perform public.write_audit('allowances.request', 'allowance_requests:' || v_id, null,
    jsonb_build_object('organisation', p_org, 'kind', p_kind, 'allowance', p_allowance), null);
  return query select v_id, v_at, false;
end
$$;

/** The organisation's requests, newest first, for its staff (what was asked and the answer). */
create function public.organisation_allowance_requests(p_org uuid)
returns table (id uuid, kind text, allowance text, asked_at timestamptz, status text,
  answer text, answered_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only your school or club''s staff see its requests' using errcode = '42501';
  end if;
  return query
    select r.id, r.kind, r.allowance, r.asked_at, r.status, r.answer, r.answered_at
      from public.allowance_requests r
     where r.organisation_id = p_org
     order by r.asked_at desc
     limit 50;
end
$$;

revoke all on function public.request_allowance(uuid, text, text),
  public.organisation_allowance_requests(uuid) from public, anon;
grant execute on function public.request_allowance(uuid, text, text),
  public.organisation_allowance_requests(uuid) to authenticated;
