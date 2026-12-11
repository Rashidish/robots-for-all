-- Foundations FO-e1 (spec docs/specs/foundations.md FO-20, FO-21): the licence record and the
-- switches it sets, in the back office (Foundations → a foundation).
--
-- An owner records the signed licence (date signed, version, start and end dates); only then can
-- the switches be set. Every switch starts off: no own lessons, no AI drafting, lessons
-- ring-fenced to members, and withdrawn when the agreement ends. The server checks them:
-- `private_lessons` gates writing a foundation's own lessons and members reading them. Every
-- change is in the audit log, which the foundation sees in its console. Releasing lessons to the
-- public library (FO-22 to FO-24) and the end of the agreement (FO-25) come in FO-e2.

create table public.foundation_licences (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  signed_on date not null,
  version text not null check (version ~ '^[A-Za-z0-9 ._-]{1,20}$'),
  starts_on date not null,
  ends_on date,
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),
  private_lessons boolean not null default false,
  ai_drafting boolean not null default false,
  release_mode text not null default 'ring_fenced'
    check (release_mode in ('ring_fenced', 'after_duration', 'public_now')),
  -- Months from each lesson's first publication, for after_duration only.
  release_after_months smallint check (release_after_months between 1 and 120),
  on_end text not null default 'withdraw'
    check (on_end in ('withdraw', 'keep_for_members_until', 'public')),
  keep_until date,
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on > starts_on),
  check ((release_mode = 'after_duration') = (release_after_months is not null)),
  check ((on_end = 'keep_for_members_until') = (keep_until is not null)),
  check (keep_until is null or ends_on is null or keep_until > ends_on)
);
alter table public.foundation_licences enable row level security;
revoke all on public.foundation_licences from public, anon, authenticated;
grant select on public.foundation_licences to authenticated;
-- The foundation's staff read their own licence and switches (the console shows them).
create policy staff on public.foundation_licences for select to authenticated
  using (public.is_org_staff(organisation_id));

/** Is this switch on for the foundation now: a licence in force with the switch set (FO-21)? */
create function public.foundation_switch_on(p_org uuid, p_switch text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case p_switch
             when 'private_lessons' then l.private_lessons
             when 'ai_drafting' then l.ai_drafting
             else false
           end
      from public.foundation_licences l
     where l.organisation_id = p_org
       and l.starts_on <= current_date
       and (l.ends_on is null or l.ends_on >= current_date)), false)
$$;

/** Record (or correct) the signed licence: owners only (FO-20). The switches are kept as they are. */
create function public.record_foundation_licence(p_org uuid, p_signed_on date, p_version text,
  p_starts_on date, p_ends_on date) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records a foundation''s licence' using errcode = '42501';
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'that is not a foundation' using errcode = '22023';
  end if;
  if p_signed_on is null or p_signed_on > current_date then
    raise exception 'the licence is recorded once it is signed' using errcode = '22023';
  end if;
  select to_jsonb(l) - 'recorded_by' into v_before
    from public.foundation_licences l where organisation_id = p_org;
  insert into public.foundation_licences
    (organisation_id, signed_on, version, starts_on, ends_on, recorded_by)
  values (p_org, p_signed_on, btrim(p_version), p_starts_on, p_ends_on, auth.uid())
  on conflict (organisation_id) do update
     set signed_on = excluded.signed_on, version = excluded.version,
         starts_on = excluded.starts_on, ends_on = excluded.ends_on,
         recorded_by = excluded.recorded_by, recorded_at = now(), updated_at = now();
  perform public.write_audit('foundation.licence_recorded', 'foundation:' || p_org, v_before,
    jsonb_build_object('signed_on', p_signed_on, 'version', btrim(p_version),
      'starts_on', p_starts_on, 'ends_on', p_ends_on), null);
end
$$;

/** Set the switches the licence allows: owners only, once the licence is recorded (FO-21). */
create function public.set_foundation_licence_switches(p_org uuid, p_private_lessons boolean,
  p_ai_drafting boolean, p_release_mode text, p_release_after_months integer, p_on_end text,
  p_keep_until date, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_licences;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a foundation''s switches' using errcode = '42501';
  end if;
  select * into v from public.foundation_licences where organisation_id = p_org for update;
  if not found then
    raise exception 'record the signed licence first' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence allows this' using errcode = '22023';
  end if;
  update public.foundation_licences
     set private_lessons = p_private_lessons, ai_drafting = p_ai_drafting,
         release_mode = p_release_mode,
         release_after_months = case when p_release_mode = 'after_duration'
                                     then p_release_after_months end,
         on_end = p_on_end,
         keep_until = case when p_on_end = 'keep_for_members_until' then p_keep_until end,
         updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.licence_switches', 'foundation:' || p_org,
    jsonb_build_object('private_lessons', v.private_lessons, 'ai_drafting', v.ai_drafting,
      'release_mode', v.release_mode, 'release_after_months', v.release_after_months,
      'on_end', v.on_end, 'keep_until', v.keep_until),
    jsonb_build_object('private_lessons', p_private_lessons, 'ai_drafting', p_ai_drafting,
      'release_mode', p_release_mode, 'release_after_months',
      case when p_release_mode = 'after_duration' then p_release_after_months end,
      'on_end', p_on_end,
      'keep_until', case when p_on_end = 'keep_for_members_until' then p_keep_until end),
    btrim(p_reason));
end
$$;

/** The back office's list: every foundation with its licence, if recorded. */
create function public.foundation_licences_for_back_office()
returns table (organisation_id uuid, foundation text, verified boolean, signed_on date,
  version text, starts_on date, ends_on date, private_lessons boolean, ai_drafting boolean,
  release_mode text, release_after_months smallint, on_end text, keep_until date,
  in_force boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' licences' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, o.verified_at is not null, l.signed_on, l.version, l.starts_on,
           l.ends_on, coalesce(l.private_lessons, false), coalesce(l.ai_drafting, false),
           coalesce(l.release_mode, 'ring_fenced'), l.release_after_months,
           coalesce(l.on_end, 'withdraw'), l.keep_until,
           l.organisation_id is not null and l.starts_on <= current_date
             and (l.ends_on is null or l.ends_on >= current_date)
      from public.organisations o
      left join public.foundation_licences l on l.organisation_id = o.id
     where o.kind::text = 'foundation'
     order by o.name;
end
$$;

-- --- The switches, checked by the server -------------------------------------------------------

-- Writing the foundation's own lessons (lessons, pictures, translations) needs private_lessons.
create or replace function public.foundation_editor_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  if not public.is_foundation_org(p_org)
     or coalesce(public.my_org_role(p_org), '') not in ('admin', 'content_editor') then
    raise exception 'only the foundation''s admin or a content editor can write its lessons'
      using errcode = '42501';
  end if;
  perform public.foundation_mfa_check();
  if not exists (select 1 from public.organisations where id = p_org and verified_at is not null) then
    raise exception 'a foundation is used once Robots For All has verified it' using errcode = '42501';
  end if;
  if not public.foundation_switch_on(p_org, 'private_lessons') then
    raise exception 'your licence doesn''t include your own lessons yet' using errcode = '42501';
  end if;
end
$$;

-- Members read the foundation's own lessons only while private_lessons is on.
create or replace function public.my_foundation_lessons()
returns table (id text, organisation_id uuid, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.organisation_id, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.foundation_switch_on(l.organisation_id, 'private_lessons')
     and public.is_foundation_member(l.organisation_id)
$$;

create or replace function public.foundation_lesson_for_me(p_lesson text)
returns table (id text, foundation text, front jsonb, body text, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, o.name, l.front, l.body, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.id = p_lesson and l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.foundation_switch_on(l.organisation_id, 'private_lessons')
     and public.is_foundation_member(l.organisation_id)
$$;

revoke all on function public.foundation_switch_on(uuid, text) from public, anon, authenticated;
revoke all on function public.record_foundation_licence(uuid, date, text, date, date),
  public.set_foundation_licence_switches(uuid, boolean, boolean, text, integer, text, date, text),
  public.foundation_licences_for_back_office()
  from public, anon;
grant execute on function public.record_foundation_licence(uuid, date, text, date, date),
  public.set_foundation_licence_switches(uuid, boolean, boolean, text, integer, text, date, text),
  public.foundation_licences_for_back_office()
  to authenticated;
