-- Teacher courses TPD-2 (docs/specs/teacher-pd.md PD-3, PD-7, PD-8):
--   * practice task reflections (up to 300 words; a simple check flags ones that may hold
--     contact details or ID numbers, the only ones a person reviews);
--   * the optional SACE registration number, locked by the certificate service with the name key
--     (ADR-0015), bound to the teacher's account id; the database never sees it in the clear, the
--     teacher can replace or remove it, and only the SACE export (TPD-5) will open it;
--   * one certificate per course with a code checkable on /verify/. The certificate service asks
--     for the code once a teacher has passed every module, passed the final check, given the
--     end-of-course feedback and written the practice reflection. The teacher's name is typed
--     for each printing and never stored.

-- --- Practice task reflections (PD-3) -------------------------------------------------------

/** True for text that may hold contact details, ID numbers or links (then a person reviews it). */
create function public.reflection_flagged(p_body text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_body ~* '[^\s@]+@[^\s@]+\.[a-z]'
      or regexp_replace(p_body, '[\s()+-]', '', 'g') ~ '[0-9]{7,}'
      or p_body ~* '(https?://|www\.)'
$$;

create table public.course_reflections (
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  -- practice: after teaching a lesson (PD-3); follow_up: the 30-day reflection (PD-11, TPD-3).
  kind text not null check (kind in ('practice', 'follow_up')),
  body text not null check (char_length(body) between 1 and 3000),
  flagged boolean not null,
  given_on date not null,
  received_at timestamptz not null default now(),
  constraint course_reflections_words check (
    coalesce(array_length(regexp_split_to_array(btrim(body), '\s+'), 1), 0) <= 300
  )
);
create index course_reflections_user on public.course_reflections (user_id, course_id);
create index course_reflections_flagged on public.course_reflections (received_at)
  where flagged;

alter table public.course_reflections enable row level security;
revoke all on public.course_reflections from anon, authenticated;
create policy own on public.course_reflections for select to authenticated
  using (user_id = auth.uid());
grant select on public.course_reflections to authenticated;

create function public.give_reflection(
  p_id text, p_course text, p_kind text, p_body text, p_on date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult(); v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.course_day_ok(p_on) then
    raise exception 'a reflection is from the last year, not the future' using errcode = '22023';
  end if;
  insert into public.course_reflections (id, user_id, course_id, kind, body, flagged, given_on)
  values (p_id, v_user, p_course, p_kind, v_body, public.reflection_flagged(v_body), p_on)
  on conflict (id) do nothing;
end
$$;

-- --- SACE registration number (PD-8) --------------------------------------------------------

create table public.teacher_sace_numbers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- nonce || AES-256-GCM ciphertext+tag, bound to "sace:<user id>"; opened only by the
  -- certificate service.
  sace_number bytea not null check (octet_length(sace_number) between 29 and 60),
  key_version int not null,
  consent_at timestamptz not null default now()
);
alter table public.teacher_sace_numbers enable row level security;
-- No reads at all from the browser: the teacher sees only whether one is saved.
revoke all on public.teacher_sace_numbers from anon, authenticated;

/** Whether the signed-in adult has a SACE number saved (never the number). */
create function public.my_sace_saved() returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  return exists (select 1 from public.teacher_sace_numbers where user_id = v_user);
end
$$;

/** The certificate service saves a teacher's locked number, with their consent (service only). */
create function public.save_sace_number(p_user uuid, p_number bytea, p_key int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.teacher_sace_numbers (user_id, sace_number, key_version)
  values (p_user, p_number, p_key)
  on conflict (user_id) do update
    set sace_number = excluded.sace_number, key_version = excluded.key_version,
        consent_at = now();
  perform public.write_audit('privacy.sace_number_saved', p_user::text, null, null, null);
end
$$;

/** The teacher removes their SACE number: their points are no longer reported. */
create function public.remove_sace_number() returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  delete from public.teacher_sace_numbers where user_id = v_user;
  if found then
    perform public.write_audit('privacy.sace_number_removed', v_user::text, null, null, null);
  end if;
end
$$;

-- --- Course certificates (PD-7) -------------------------------------------------------------

-- A code is for a badge (M5) or for a course; course codes remember whose they are, so a
-- teacher gets the same code every time they print. The link goes when the account does.
alter table public.certificate_codes alter column badge_id drop not null;
alter table public.certificate_codes
  add column course_id text check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  add column holder_id uuid references auth.users (id) on delete set null,
  add constraint certificate_codes_one_kind check ((badge_id is null) <> (course_id is null));
create unique index certificate_codes_course_holder on public.certificate_codes
  (holder_id, course_id) where course_id is not null and holder_id is not null;

/** What a teacher still needs for a course's certificate; empty when they may have it. */
create function public.course_certificate_missing(p_user uuid, p_course text, p_modules text[])
returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    case when exists (
      select 1 from unnest(p_modules) m
       where not exists (select 1 from public.course_module_passes p
                          where p.user_id = p_user and p.module_id = m)
    ) then 'modules' end,
    case when not exists (select 1 from public.course_final_checks f
                           where f.user_id = p_user and f.course_id = p_course and f.passed)
      then 'final' end,
    case when not exists (select 1 from public.course_feedback b
                           where b.user_id = p_user and b.course_id = p_course
                             and b.module_id is null)
      then 'feedback' end,
    case when not exists (select 1 from public.course_reflections r
                           where r.user_id = p_user and r.course_id = p_course
                             and r.kind = 'practice')
      then 'practice' end
  ], null)
$$;

/**
 * The certificate service (service role) asks for a teacher's course certificate code. A module
 * passed in any course counts (shared modules, PD-11). The same code comes back on every
 * printing; the date is the first printing's.
 */
create function public.course_certificate_code(
  p_user uuid, p_course text, p_modules text[]
) returns table (code text, issued_on date)
language plpgsql security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_missing text[];
begin
  if p_course !~ '^[a-z]+(-[a-z]+)*$' or coalesce(cardinality(p_modules), 0) = 0 then
    raise exception 'which course?' using errcode = '22023';
  end if;
  return query select c.code, c.issued_on from public.certificate_codes c
    where c.holder_id = p_user and c.course_id = p_course and c.revoked_at is null;
  if found then return; end if;
  v_missing := public.course_certificate_missing(p_user, p_course, p_modules);
  if cardinality(v_missing) > 0 then
    raise exception 'not yet: %', array_to_string(v_missing, ', ') using errcode = '42501';
  end if;
  loop
    v_code := 'RFA-';
    for i in 1..6 loop
      if i = 5 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.certificate_codes where certificate_codes.code = v_code);
  end loop;
  insert into public.certificate_codes (code, course_id, holder_id, issued_by_label)
  values (v_code, p_course, p_user, 'Robots For All');
  return query select v_code, current_date;
end
$$;

-- Anyone can check a code: the badge or course, the date and the issuer; never a name.
drop function public.verify_certificate(text);
create function public.verify_certificate(p_code text)
returns table (badge_id text, course_id text, issued_on date, issued_by_label text, valid boolean)
language sql stable security definer
set search_path = ''
as $$
  select badge_id, course_id, issued_on, issued_by_label, revoked_at is null
    from public.certificate_codes where code = upper(btrim(p_code))
$$;

-- --- Name key rotation covers SACE numbers too (migration 0027) -----------------------------

create or replace function public.names_to_rekey(p_current int, p_limit int)
returns table (kind text, id uuid, token_hash text,
  name bytea, name_key int, contact bytea, contact_key int, token bytea, token_key int)
language sql stable security definer
set search_path = ''
as $$
  (select 'learner', l.id, null::text, l.certificate_name, l.certificate_name_key_version,
          null::bytea, null::int, null::bytea, null::int
     from public.learners l
    where l.certificate_name_key_version <> p_current
    limit p_limit)
  union all
  (select 'pending', p.id, p.confirm_token_hash,
          p.certificate_name, p.certificate_name_key_version,
          p.parent_contact, p.parent_contact_key_version,
          p.confirm_token_sealed, p.confirm_token_key_version
     from public.pending_enrolments p
    where p.certificate_name_key_version <> p_current
       or p.parent_contact_key_version <> p_current
       or p.confirm_token_key_version <> p_current
    limit p_limit)
  union all
  (select 'sace', s.user_id, null::text, s.sace_number, s.key_version,
          null::bytea, null::int, null::bytea, null::int
     from public.teacher_sace_numbers s
    where s.key_version <> p_current
    limit p_limit)
$$;

create or replace function public.rekey_names(p_rows jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare r jsonb; v_count int := 0; v_n int;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if r->>'kind' = 'learner' then
      update public.learners
         set certificate_name = decode(substr(r->>'name', 3), 'hex'),
             certificate_name_key_version = (r->>'name_key')::int
       where id = (r->>'id')::uuid
         and certificate_name_key_version = (r->>'old_name_key')::int;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    elsif r->>'kind' = 'sace' then
      update public.teacher_sace_numbers
         set sace_number = decode(substr(r->>'name', 3), 'hex'),
             key_version = (r->>'name_key')::int
       where user_id = (r->>'id')::uuid
         and key_version = (r->>'old_name_key')::int;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    elsif r->>'kind' = 'pending' then
      if r ? 'name' then
        update public.pending_enrolments
           set certificate_name = decode(substr(r->>'name', 3), 'hex'),
               certificate_name_key_version = (r->>'name_key')::int
         where id = (r->>'id')::uuid
           and certificate_name_key_version = (r->>'old_name_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
      if r ? 'contact' then
        update public.pending_enrolments
           set parent_contact = decode(substr(r->>'contact', 3), 'hex'),
               parent_contact_key_version = (r->>'contact_key')::int
         where id = (r->>'id')::uuid
           and parent_contact_key_version = (r->>'old_contact_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
      if r ? 'token' then
        update public.pending_enrolments
           set confirm_token_sealed = decode(substr(r->>'token', 3), 'hex'),
               confirm_token_key_version = (r->>'token_key')::int
         where id = (r->>'id')::uuid
           and confirm_token_key_version = (r->>'old_token_key')::int;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
    end if;
  end loop;
  if v_count > 0 then
    perform public.write_audit('privacy.names_rekeyed', null, null,
      jsonb_build_object('count', v_count), null);
  end if;
  return v_count;
end
$$;

create or replace function public.name_key_counts()
returns table (key_version int, values_locked int)
language sql stable security definer
set search_path = ''
as $$
  select v, count(*)::int from (
    select certificate_name_key_version as v from public.learners
     where certificate_name_key_version is not null
    union all select certificate_name_key_version from public.pending_enrolments
    union all select parent_contact_key_version from public.pending_enrolments
    union all select confirm_token_key_version from public.pending_enrolments
     where confirm_token_key_version is not null
    union all select key_version from public.teacher_sace_numbers
  ) k group by v order by v
$$;

-- --- Who may call what -----------------------------------------------------------------------

revoke all on function public.reflection_flagged(text),
  public.give_reflection(text, text, text, text, date),
  public.my_sace_saved(), public.save_sace_number(uuid, bytea, int), public.remove_sace_number(),
  public.course_certificate_missing(uuid, text, text[]),
  public.course_certificate_code(uuid, text, text[])
  from public, anon, authenticated;
grant execute on function public.give_reflection(text, text, text, text, date),
  public.my_sace_saved(), public.remove_sace_number() to authenticated;
grant execute on function public.save_sace_number(uuid, bytea, int),
  public.course_certificate_missing(uuid, text, text[]),
  public.course_certificate_code(uuid, text, text[]) to service_role;
revoke all on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated, service_role;
