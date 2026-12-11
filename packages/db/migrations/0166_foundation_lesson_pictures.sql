-- Foundation lessons: pictures (foundations FO-c4a; FO-10 to FO-13, FO-16; ADR-0028).
-- A lesson's pictures are kept in a private bucket that only the lesson store holds. Photos are
-- made safe on the phone first (faces blurred, location and other details gone, as for
-- submissions), and the lesson store writes them only with an editor's save ticket. Members get
-- short-lived signed links to the pictures of a lesson they may open; staff also for drafts, to
-- preview. A changed picture makes a published lesson a draft again, for its checker to sign off.
-- The bucket keeps nothing the database has forgotten: every removed row, whether one picture,
-- a removed lesson or a foundation's end, is queued for the lesson store's hourly clean-up.

create table public.foundation_lesson_pictures (
  lesson_id text not null references public.foundation_lessons (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,38}\.(webp|jpg)$'),
  -- The bucket key: <foundation>/<lesson>/<name>.
  key text not null unique,
  bytes integer not null check (bytes between 1 and 204800),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  face_check text not null check (face_check in ('passed', 'blurred')),
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  primary key (lesson_id, name)
);
alter table public.foundation_lesson_pictures enable row level security;
revoke all on public.foundation_lesson_pictures from public, anon, authenticated;
grant select on public.foundation_lesson_pictures to authenticated;
create policy staff on public.foundation_lesson_pictures for select to authenticated
  using (exists (select 1 from public.foundation_lessons l
                  where l.id = lesson_id and public.is_org_staff(l.organisation_id)));

-- Keys of pictures gone from the database, for the lesson store to delete from the bucket.
create table public.foundation_pictures_gone (
  key text primary key,
  gone_at timestamptz not null default now()
);
alter table public.foundation_pictures_gone enable row level security;
revoke all on public.foundation_pictures_gone from public, anon, authenticated;

create function public.foundation_picture_gone() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.foundation_pictures_gone (key) values (old.key) on conflict do nothing;
  return old;
end
$$;
create trigger foundation_picture_gone after delete on public.foundation_lesson_pictures
  for each row execute function public.foundation_picture_gone();

/**
 * As the service role only (the lesson store, after its picture checks): records a picture with
 * an editor's save ticket for an existing lesson. At most 20 pictures a lesson. The lesson becomes
 * a draft again (FO-17). Returns the bucket key.
 */
create function public.store_foundation_picture(p_ticket uuid, p_name text, p_bytes integer,
  p_sha256 text, p_face_check text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.foundation_lesson_tickets;
  v_key text;
begin
  delete from public.foundation_lesson_tickets where id = p_ticket returning * into v;
  if v.id is null or v.created_at < now() - interval '5 minutes' then
    raise exception 'the save ticket has run out; try again' using errcode = '42501';
  end if;
  if v.lesson_id is null then
    raise exception 'save the lesson before adding pictures' using errcode = '22023';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  if (select count(*) from public.foundation_lesson_pictures
       where lesson_id = v.lesson_id and name <> p_name) >= 20 then
    raise exception 'a lesson has at most 20 pictures' using errcode = '22023';
  end if;
  v_key := v.organisation_id || '/' || v.lesson_id || '/' || p_name;
  insert into public.foundation_lesson_pictures (lesson_id, name, key, bytes, sha256, face_check,
    uploaded_by)
  values (v.lesson_id, p_name, v_key, p_bytes, p_sha256, p_face_check, v.user_id)
  on conflict (lesson_id, name) do update
    set bytes = excluded.bytes, sha256 = excluded.sha256, face_check = excluded.face_check,
        uploaded_by = excluded.uploaded_by, uploaded_at = now();
  -- The same key is written again, so it must not wait in the clean-up queue.
  delete from public.foundation_pictures_gone where key = v_key;
  update public.foundation_lessons
     set status = 'draft', reviewed_by = null, reviewed_at = null, last_edited_by = v.user_id,
         updated_at = now()
   where id = v.lesson_id;
  insert into public.audit_log (user_id, action, target, before, after)
  values (v.user_id, 'foundation.picture_saved', 'foundation:' || v.organisation_id, null,
          jsonb_build_object('lesson', v.lesson_id, 'picture', p_name));
  return v_key;
end
$$;

/** As an editor: removes a picture; the lesson becomes a draft again. */
create function public.remove_foundation_picture(p_lesson text, p_name text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson);
begin
  perform public.foundation_editor_check(v_org);
  delete from public.foundation_lesson_pictures where lesson_id = p_lesson and name = p_name;
  if not found then raise exception 'no such picture' using errcode = 'P0002'; end if;
  update public.foundation_lessons
     set status = 'draft', reviewed_by = null, reviewed_at = null,
         last_edited_by = public.current_adult(), updated_at = now()
   where id = p_lesson;
  insert into public.audit_log (user_id, action, target, before, after)
  values (public.current_adult(), 'foundation.picture_removed', 'foundation:' || v_org,
          jsonb_build_object('lesson', p_lesson, 'picture', p_name), null);
end
$$;

/**
 * The pictures of a lesson the caller may see: a member's for a lesson they may open (FO-12), or
 * the foundation's staff for any of its lessons, drafts included, to preview. Nothing otherwise.
 */
create function public.foundation_pictures_for_me(p_lesson text)
returns table (name text, key text, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select p.name, p.key, p.uploaded_at
    from public.foundation_lesson_pictures p
    join public.foundation_lessons l on l.id = p.lesson_id
    join public.organisations o on o.id = l.organisation_id
   where p.lesson_id = p_lesson and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and (public.is_org_staff(l.organisation_id)
          or (l.status = 'published' and public.is_foundation_member(l.organisation_id)))
   order by p.name
$$;

/** As the service role (the lesson store's clean-up): up to p_limit keys to delete. */
create function public.foundation_pictures_to_remove(p_limit integer) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select key from public.foundation_pictures_gone order by gone_at limit p_limit
$$;

/** As the service role: these keys are gone from the bucket. */
create function public.foundation_pictures_removed(p_keys text[]) returns void
language sql security definer
set search_path = ''
as $$
  delete from public.foundation_pictures_gone where key = any (p_keys)
$$;

revoke all on function public.foundation_picture_gone(),
  public.store_foundation_picture(uuid, text, integer, text, text),
  public.foundation_pictures_to_remove(integer), public.foundation_pictures_removed(text[])
  from public, anon, authenticated;
grant execute on function public.store_foundation_picture(uuid, text, integer, text, text),
  public.foundation_pictures_to_remove(integer), public.foundation_pictures_removed(text[])
  to service_role;
revoke all on function public.remove_foundation_picture(text, text),
  public.foundation_pictures_for_me(text) from public, anon;
grant execute on function public.remove_foundation_picture(text, text),
  public.foundation_pictures_for_me(text) to authenticated;
