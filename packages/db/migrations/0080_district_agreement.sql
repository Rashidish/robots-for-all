-- Formal enrolment, part b (assessment spec §5.11 step 4, FR-E4, FR-E6; ASM-3b): the district's
-- agreement to AI first moderation (opt-in B) and, with it, scanned paper scripts (opt-in C).
-- The principal of a school in formal mode names a district official's email address. The notify
-- service (the only holder of the email provider's key) emails them a link (/district/#<token>)
-- that is good for 30 days, with reminders at 7 and 21 days. On that page the official sees the
-- school, the statement and the choices, types their name and agrees or declines; the same link
-- lists every school that has asked them, so one official can answer for many schools, and later
-- withdraw an agreement. B and C turn on only with an agreement; the principal can turn them off
-- at any time, which ends the agreement. Every step is in the opt-in record and the audit log.
-- The school assessment plan says whether B and C are used (FR-E6).

alter table public.formal_enrolment_log drop constraint formal_enrolment_log_change_check;
alter table public.formal_enrolment_log add constraint formal_enrolment_log_change_check
  check (change in ('accepted', 'admission_numbers', 'withdrawn', 'district_requested',
    'district_agreed', 'district_declined', 'district_withdrawn', 'ai_options'));

create table public.district_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  -- The district official's work address: used only to send the link and reminders, and to
  -- show them every school that asked them.
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  -- The link's secret: kept only while the link is in use, so reminders can carry it.
  token text,
  token_hash text not null unique,
  scans boolean not null default false,
  parents_told boolean not null default false,
  statement_version text not null,
  requested_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  mailed_at timestamptz,
  reminded_7_at timestamptz,
  reminded_21_at timestamptz,
  decision text check (decision in ('agreed', 'declined')),
  decided_at timestamptz,
  decided_name text check (decided_name is null or length(btrim(decided_name)) between 3 and 80),
  ended_at timestamptz,
  ended_by text check (ended_by in ('principal', 'district', 'replaced')),
  check ((decision is null) = (decided_at is null)),
  check (not scans or parents_told)
);
create index district_requests_email on public.district_requests (lower(email));
create index district_requests_org on public.district_requests (organisation_id, created_at desc);

alter table public.district_requests enable row level security;
revoke all on public.district_requests from public, anon, authenticated;

/** The request a link points to, if the link still works (open and unexpired, or agreed). */
create function public.district_request_by_token(p_token text) returns public.district_requests
language sql stable security definer
set search_path = ''
as $$
  select * from public.district_requests r
   where r.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and r.ended_at is null
     and (r.decision = 'agreed' or (r.decision is null and r.expires_at > now()))
$$;
revoke all on function public.district_request_by_token(text) from public, anon, authenticated;

/**
 * The principal asks the district to agree to AI first moderation (B), and optionally scans (C),
 * which needs the principal to confirm parents are told through the school assessment plan.
 * An earlier open request is replaced.
 */
create function public.request_district_agreement(p_org uuid, p_email text, p_scans boolean,
  p_parents_told boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_token text := public.random_token() || public.random_token();
  v_id uuid;
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal asks the district' using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'accept the statement first' using errcode = '22023';
  end if;
  if coalesce(p_scans, false) and not coalesce(p_parents_told, false) then
    raise exception 'scans need parents to be told in the school assessment plan'
      using errcode = '22023';
  end if;
  update public.district_requests set token = null, ended_at = now(), ended_by = 'replaced'
   where organisation_id = p_org and ended_at is null and decision is null;
  insert into public.district_requests (organisation_id, email, token, token_hash, scans,
      parents_told, statement_version, requested_by)
    values (p_org, lower(btrim(p_email)), v_token,
      encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(p_scans, false),
      coalesce(p_parents_told, false), public.formal_statement_version(), public.current_adult())
    returning id into v_id;
  perform public.formal_record(p_org, 'district_requested');
  return v_id;
end
$$;
revoke all on function public.request_district_agreement(uuid, text, boolean, boolean)
  from public, anon;
grant execute on function public.request_district_agreement(uuid, text, boolean, boolean)
  to authenticated;

/**
 * The district's page (/district/#<token>): every school that asked this official, open or
 * agreed. Anyone with the link sees it; the link was sent only to the official's address.
 */
create function public.district_view(p_token text)
returns table (id uuid, school text, emis text, province text, scans boolean,
  parents_told boolean, statement_version text, created_at timestamptz, expires_at timestamptz,
  decision text, decided_at timestamptz, decided_name text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.district_requests := public.district_request_by_token(p_token);
begin
  if v.id is null then
    raise exception 'this link has expired or was replaced' using errcode = '22023';
  end if;
  return query
    select r.id, o.name, o.emis, o.province, r.scans, r.parents_told, r.statement_version,
        r.created_at, r.expires_at, r.decision, r.decided_at, r.decided_name
      from public.district_requests r
      join public.organisations o on o.id = r.organisation_id
     where lower(r.email) = lower(v.email) and r.ended_at is null
       and (r.decision = 'agreed' or (r.decision is null and r.expires_at > now()))
     order by o.name;
end
$$;
revoke all on function public.district_view(text) from public;
grant execute on function public.district_view(text) to anon, authenticated;

/**
 * The official agrees, declines or (later) withdraws for one school on their list, typing their
 * name. Agreeing turns B (and C if asked) on; declining or withdrawing turns them off.
 */
create function public.district_decide(p_token text, p_request uuid, p_decision text,
  p_name text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.district_requests := public.district_request_by_token(p_token);
  r public.district_requests;
begin
  if v.id is null then
    raise exception 'this link has expired or was replaced' using errcode = '22023';
  end if;
  select * into r from public.district_requests where id = p_request for update;
  if r.id is null or lower(r.email) <> lower(v.email) or r.ended_at is not null then
    raise exception 'not a request to you' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 3 and 80 then
    raise exception 'type your name' using errcode = '22023';
  end if;
  if p_decision in ('agree', 'decline') then
    if r.decision is not null or r.expires_at <= now() then
      raise exception 'already answered, or expired' using errcode = '22023';
    end if;
    if p_decision = 'agree' and not public.formal_active(r.organisation_id) then
      raise exception 'the school is not enrolled for formal assessment' using errcode = '22023';
    end if;
    update public.district_requests
       set decision = case when p_decision = 'agree' then 'agreed' else 'declined' end,
           decided_at = now(), decided_name = btrim(p_name),
           token = case when p_decision = 'agree' then token end,
           ended_at = case when p_decision = 'decline' then now() end,
           ended_by = case when p_decision = 'decline' then 'district' end
     where id = r.id;
    if p_decision = 'agree' then
      update public.formal_enrolments
         set district_agreed_at = now(), ai_moderation = true, scans = r.scans
       where organisation_id = r.organisation_id;
      perform public.formal_record(r.organisation_id, 'district_agreed');
    else
      perform public.formal_record(r.organisation_id, 'district_declined');
    end if;
  elsif p_decision = 'withdraw' then
    if r.decision is distinct from 'agreed' then
      raise exception 'only an agreement can be withdrawn' using errcode = '22023';
    end if;
    update public.district_requests set token = null, ended_at = now(), ended_by = 'district',
        decided_name = btrim(p_name)
     where id = r.id;
    update public.formal_enrolments
       set ai_moderation = false, scans = false, district_agreed_at = null
     where organisation_id = r.organisation_id;
    perform public.formal_record(r.organisation_id, 'district_withdrawn');
  else
    raise exception 'agree, decline or withdraw' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.district_decide(text, uuid, text, text) from public;
grant execute on function public.district_decide(text, uuid, text, text) to anon, authenticated;

/**
 * The principal changes B and C while the district's agreement stands: scans on (with parents
 * told) or off; AI first moderation off, which turns scans off and ends the agreement (turning
 * it on again needs a new one).
 */
create function public.set_ai_options(p_org uuid, p_ai boolean, p_scans boolean,
  p_parents_told boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal changes this' using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'accept the statement first' using errcode = '22023';
  end if;
  if not coalesce(p_ai, false) then
    update public.formal_enrolments
       set ai_moderation = false, scans = false, district_agreed_at = null
     where organisation_id = p_org;
    update public.district_requests set token = null, ended_at = now(), ended_by = 'principal'
     where organisation_id = p_org and ended_at is null;
  else
    if not exists (select 1 from public.formal_enrolments e
        where e.organisation_id = p_org and e.district_agreed_at is not null) then
      raise exception 'AI first moderation needs the district''s agreement' using errcode = '22023';
    end if;
    if coalesce(p_scans, false) and not coalesce(p_parents_told, false) then
      raise exception 'scans need parents to be told in the school assessment plan'
        using errcode = '22023';
    end if;
    update public.formal_enrolments set ai_moderation = true, scans = coalesce(p_scans, false)
     where organisation_id = p_org;
  end if;
  perform public.formal_record(p_org, 'ai_options');
end
$$;
revoke all on function public.set_ai_options(uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_ai_options(uuid, boolean, boolean, boolean) to authenticated;

/** Withdrawing from formal mode also ends the district's agreement and any open request. */
create or replace function public.withdraw_formal(p_org uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal withdraws' using errcode = '42501';
  end if;
  update public.formal_enrolments
     set formal = false, ai_moderation = false, scans = false, admission_numbers = false,
         district_agreed_at = null, withdrawn_at = now()
   where organisation_id = p_org and withdrawn_at is null;
  if not found then raise exception 'not enrolled' using errcode = '22023'; end if;
  update public.district_requests set token = null, ended_at = now(), ended_by = 'principal'
   where organisation_id = p_org and ended_at is null;
  perform public.formal_record(p_org, 'withdrawn');
end
$$;

/** The school's latest request to the district, for its staff (the Formal assessment panel). */
create function public.district_status(p_org uuid)
returns table (email text, scans boolean, created_at timestamptz, expires_at timestamptz,
  mailed boolean, decision text, decided_at timestamptz, decided_name text, ended_at timestamptz,
  ended_by text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select r.email, r.scans, r.created_at, r.expires_at, r.mailed_at is not null, r.decision,
        r.decided_at, r.decided_name, r.ended_at, r.ended_by
      from public.district_requests r
     where r.organisation_id = p_org and r.ended_by is distinct from 'replaced'
     order by r.created_at desc
     limit 1;
end
$$;
revoke all on function public.district_status(uuid) from public, anon;
grant execute on function public.district_status(uuid) to authenticated;

/**
 * For the notify service: emails to send now (the link, then reminders at 7 and 21 days while
 * there is no answer). Service role only.
 */
create function public.district_mail_due(p_now timestamptz default now())
returns table (id uuid, kind text, email text, token text, school text, expires_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id,
      case when r.mailed_at is null then 'request'
           when r.reminded_7_at is null and p_now >= r.created_at + interval '7 days'
             and p_now < r.created_at + interval '21 days' then 'reminder_7'
           else 'reminder_21' end,
      r.email, r.token, o.name, r.expires_at
    from public.district_requests r
    join public.organisations o on o.id = r.organisation_id
   where r.decision is null and r.ended_at is null and r.expires_at > p_now
     and r.token is not null
     and (r.mailed_at is null
       or (r.reminded_7_at is null and p_now >= r.created_at + interval '7 days'
           and p_now < r.created_at + interval '21 days')
       or (r.reminded_21_at is null and p_now >= r.created_at + interval '21 days'))
   order by r.created_at
   limit 50
$$;
revoke all on function public.district_mail_due(timestamptz) from public, anon, authenticated;
grant execute on function public.district_mail_due(timestamptz) to service_role;

/** The notify service reports an email sent. Service role only. */
create function public.district_mail_sent(p_id uuid, p_kind text) returns void
language sql security definer
set search_path = ''
as $$
  update public.district_requests
     set mailed_at = coalesce(mailed_at, now()),
         -- A late email counts as the reminders already due, so nobody gets two at once.
         reminded_7_at = case when p_kind = 'reminder_7'
             or (reminded_7_at is null and now() >= created_at + interval '7 days')
           then coalesce(reminded_7_at, now()) else reminded_7_at end,
         reminded_21_at = case when p_kind = 'reminder_21'
             or (reminded_21_at is null and now() >= created_at + interval '21 days')
           then coalesce(reminded_21_at, now()) else reminded_21_at end
   where id = p_id
$$;
revoke all on function public.district_mail_sent(uuid, text) from public, anon, authenticated;
grant execute on function public.district_mail_sent(uuid, text) to service_role;

/** The school assessment plan, now with the parent notice of AI checking and scans (FR-E6). */
drop function public.my_assessment_plans();
create function public.my_assessment_plans()
returns table (school text, year int, grade int, slots jsonb, published_at timestamptz,
  ai_moderation boolean, scans boolean)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select c.organisation_id from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select c.organisation_id from public.learner_guardians g
      join public.class_learners cl on cl.learner_id = g.learner_id
      join public.classes c on c.id = cl.class_id
     where g.user_id = public.current_adult()
    union
    select s.organisation_id from public.organisation_staff s
     where s.user_id = public.current_adult()
  )
  select o.name, p.year, p.grade, p.approved_slots, p.published_at,
      coalesce(e.ai_moderation, false), coalesce(e.scans, false)
    from public.programmes p
    join public.organisations o on o.id = p.organisation_id
    left join public.formal_enrolments e on e.organisation_id = p.organisation_id
   where p.organisation_id in (select organisation_id from mine)
     and p.published_at is not null
     and p.year >= extract(year from now() at time zone 'Africa/Johannesburg')::int - 1
   order by p.year desc, o.name, p.grade
$$;
revoke all on function public.my_assessment_plans() from public, anon;
grant execute on function public.my_assessment_plans() to authenticated;
