-- Formal assessment ASM-1 (docs/specs/assessment.md §4.6, §5.12): a Learner ID on every learner
-- profile and a Staff ID on every adult account, and the Principal and DH organisation roles.
--
-- An ID is "RFA-7K3M-9Q2X-H" (learners) or "RFS-…" (staff): 8 random Crockford Base32 characters
-- (no I, L, O or U) and a check character (Luhn mod 32), so a typing mistake in one character
-- is always caught, and two swapped neighbours are too (except 0 and Z). Random, never
-- sequential; it encodes nothing about the person. It identifies, it never signs anyone in.
-- One per person, for life; made here, on the server, and unique by the database. The same
-- check is in apps/web/src/account/ids.ts.

create function public.id_alphabet() returns text
language sql immutable
set search_path = ''
as $$ select '0123456789ABCDEFGHJKMNPQRSTVWXYZ' $$;

/** The Luhn mod 32 check character for 8 Crockford characters. */
create function public.id_check_char(p_body text) returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  a constant text := public.id_alphabet();
  v_factor int := 2;
  v_sum int := 0;
  v_add int;
begin
  for i in reverse length(p_body)..1 loop
    v_add := v_factor * (strpos(a, substr(p_body, i, 1)) - 1);
    v_factor := case when v_factor = 2 then 1 else 2 end;
    v_sum := v_sum + (v_add / 32) + (v_add % 32);
  end loop;
  return substr(a, 1 + ((32 - v_sum % 32) % 32), 1);
end
$$;

/** True for a well-formed ID with the right prefix and check character. */
create function public.id_ok(p_id text, p_prefix text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_id ~ ('^' || p_prefix || '-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]$')
     and public.id_check_char(substr(p_id, 5, 4) || substr(p_id, 10, 4)) = substr(p_id, 15, 1)
$$;

/** A new random ID (8 characters from 5 random bits each, out of a random UUID's bytes). */
create function public.new_person_id(p_prefix text) returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  a constant text := public.id_alphabet();
  v_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_body text := '';
  v_i int;
begin
  -- Bytes 0–5 and 9–10 of a v4 UUID are fully random (6 and 8 hold the version and variant).
  foreach v_i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    v_body := v_body || substr(a, 1 + (get_byte(v_bytes, v_i) % 32), 1);
  end loop;
  return p_prefix || '-' || substr(v_body, 1, 4) || '-' || substr(v_body, 5, 4) || '-'
    || public.id_check_char(v_body);
end
$$;

-- Every existing profile gets one now (the default runs once per row); new ones on creation.
alter table public.learners
  add column learner_code text not null default public.new_person_id('RFA')
    check (public.id_ok(learner_code, 'RFA'));
alter table public.learners add constraint learners_learner_code_key unique (learner_code);

alter table public.adults
  add column staff_code text not null default public.new_person_id('RFS')
    check (public.id_ok(staff_code, 'RFS'));
alter table public.adults add constraint adults_staff_code_key unique (staff_code);

-- An ID is for life: never changed by an app role (the columns are not updatable).
create function public.keep_learner_code() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.learner_code is distinct from old.learner_code then
    raise exception 'A Learner ID never changes';
  end if;
  return new;
end
$$;
create function public.keep_staff_code() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.staff_code is distinct from old.staff_code then
    raise exception 'A Staff ID never changes';
  end if;
  return new;
end
$$;
create trigger learners_keep_id before update of learner_code on public.learners
  for each row execute function public.keep_learner_code();
create trigger adults_keep_id before update of staff_code on public.adults
  for each row execute function public.keep_staff_code();

/**
 * A class's Learner IDs with nicknames (FR-L2), for the printable list with QR codes. Only the
 * class's own teachers and coaches, and only learners with both consents, as everywhere in M5.
 */
create function public.class_learner_ids(p_class uuid)
returns table (learner_id uuid, nickname text, avatar text, learner_code text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teachers and coaches can see that' using errcode = '42501';
  end if;
  return query
    select l.id, l.nickname, l.avatar, l.learner_code
      from public.class_learners cl
      join public.learners l on l.id = cl.learner_id
     where cl.class_id = p_class
       and public.has_consent(l.id, 'record') and public.has_consent(l.id, 'class', p_class)
     order by lower(l.nickname);
end
$$;

/** The signed-in adult's own Staff ID (§4.6). */
create function public.my_staff_code() returns text
language sql stable security definer
set search_path = ''
as $$ select staff_code from public.adults where user_id = public.current_adult() $$;

revoke all on function public.class_learner_ids(uuid), public.my_staff_code() from public, anon;
grant execute on function public.class_learner_ids(uuid), public.my_staff_code() to authenticated;
revoke all on function public.new_person_id(text) from public, anon, authenticated;
grant execute on function public.id_ok(text, text), public.id_check_char(text),
  public.id_alphabet() to authenticated;

-- New organisation roles (§5.1): the Principal (formal enrolment, opt-ins, approvals and
-- sign-off) and the DH or subject head (school moderation). Until the later steps give them
-- their rights they see what a teacher sees: the classes they are added to.
alter type public.staff_role add value if not exists 'principal';
alter type public.staff_role add value if not exists 'dh';
