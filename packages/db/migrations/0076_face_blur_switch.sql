-- The face blur switch (submissions spec §3.2, SUB-1c2). Faces on photos of the build are blurred
-- on the learner's phone, always, unless a platform admin switches blurring off. Switching it off
-- needs a typed justification and is refused until the owner has recorded that the lawyer signed
-- off the photo wording (docs/legal/lawyer-review.md §3.2). Every change goes in the audit log.
-- "Owner" below includes super admins, who hold every role (migration 0001).
-- Switching it back on needs no justification. While blurring is on, the database refuses any
-- photo that says it was not checked (face_check 'off').

create table public.photo_settings (
  id int primary key default 1 check (id = 1),
  face_blur boolean not null default true,
  justification text check (char_length(justification) <= 1000),
  lawyer_signed_off_at timestamptz,
  lawyer_signed_off_by uuid references auth.users (id) on delete set null,
  lawyer_note text check (char_length(lawyer_note) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.photo_settings (id) values (1);
alter table public.photo_settings enable row level security;
revoke all on public.photo_settings from public, anon, authenticated;

/** Is the face blur on? Read by the hand-in screen (anyone; true if the row is ever missing). */
create function public.face_blur_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select face_blur from public.photo_settings where id = 1), true)
$$;
revoke all on function public.face_blur_on() from public;
grant execute on function public.face_blur_on() to anon, authenticated;

/** The switch as the back office shows it (owners and super admins). */
create function public.photo_settings_view()
returns table (face_blur boolean, justification text, updated_at timestamptz,
  lawyer_signed_off_at timestamptz, lawyer_note text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner or super admin sees the face blur switch' using errcode = '42501';
  end if;
  return query select s.face_blur, s.justification, s.updated_at, s.lawyer_signed_off_at,
      s.lawyer_note
    from public.photo_settings s where s.id = 1;
end
$$;
revoke all on function public.photo_settings_view() from public, anon;
grant execute on function public.photo_settings_view() to authenticated;

/**
 * The owner records that the lawyer signed off the photo wording (or withdraws it with null).
 * Audited. Withdrawing it while blurring is off does not switch blurring back on by itself.
 */
create function public.record_photo_wording_signoff(p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before timestamptz;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner records the lawyer''s sign-off' using errcode = '42501';
  end if;
  if p_note is not null and char_length(btrim(p_note)) < 10 then
    raise exception 'say what the lawyer signed off, and when (at least 10 characters)'
      using errcode = '22023';
  end if;
  select lawyer_signed_off_at into v_before from public.photo_settings where id = 1 for update;
  update public.photo_settings
     set lawyer_signed_off_at = case when p_note is null then null else now() end,
         lawyer_signed_off_by = case when p_note is null then null else auth.uid() end,
         lawyer_note = nullif(btrim(p_note), '')
   where id = 1;
  perform public.write_audit('submissions.photo_wording_signoff', 'photo_settings',
    jsonb_build_object('signed_off_at', v_before),
    jsonb_build_object('signed_off', p_note is not null, 'note', p_note), null);
end
$$;
revoke all on function public.record_photo_wording_signoff(text) from public, anon;
grant execute on function public.record_photo_wording_signoff(text) to authenticated;

/**
 * Switches the face blur on or off (owners and super admins). Off needs a justification of at
 * least 20 characters and the lawyer's recorded sign-off. Applies to new photos only.
 */
create function public.set_face_blur(p_on boolean, p_justification text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row public.photo_settings;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner or super admin switches the face blur' using errcode = '42501';
  end if;
  if p_on is null then raise exception 'on or off' using errcode = '22023'; end if;
  select * into v_row from public.photo_settings where id = 1 for update;
  if not p_on then
    if v_row.lawyer_signed_off_at is null then
      raise exception 'The face blur stays on until the lawyer has signed off the photo wording (lawyer review §3.2)'
        using errcode = '42501';
    end if;
    if p_justification is null or char_length(btrim(p_justification)) < 20 then
      raise exception 'Give a justification of at least 20 characters to switch the face blur off'
        using errcode = '22023';
    end if;
  end if;
  update public.photo_settings
     set face_blur = p_on,
         justification = case when p_on then null else btrim(p_justification) end,
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('submissions.face_blur', 'photo_settings',
    jsonb_build_object('face_blur', v_row.face_blur),
    jsonb_build_object('face_blur', p_on,
      'justification', case when p_on then null else btrim(p_justification) end), null);
end
$$;
revoke all on function public.set_face_blur(boolean, text) from public, anon;
grant execute on function public.set_face_blur(boolean, text) to authenticated;

-- Uploads: while the face blur is on, a photo must say it was checked (passed or blurred).
create or replace function public.begin_upload(p_submission text, p_type public.submission_item_type,
  p_position int, p_content_type text, p_bytes int, p_sha256 text, p_meta jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_used bigint;
  v_limit bigint;
  v_ticket uuid;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not exists (select 1 from public.submissions s where s.id = p_submission
      and s.submitted_by_learner = v_learner and s.locked_at is null) then
    raise exception 'Not your submission';
  end if;
  if p_type not in ('code', 'photo', 'file') then raise exception 'Not a file'; end if;
  if p_position < 8 or p_position > 20 then raise exception 'Files go after the text items'; end if;
  if (p_type = 'photo') <> (p_content_type in ('image/webp', 'image/jpeg'))
     or (p_type <> 'photo' and p_content_type <> 'application/json') then
    raise exception 'Wrong kind of file';
  end if;
  if p_type = 'photo' and (p_meta->>'face_check' is null or p_meta->>'description' is null) then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' not in ('passed', 'blurred', 'off') then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' = 'off' and public.face_blur_on() then
    raise exception 'face check: faces must be blurred; add the photo again';
  end if;
  if (select count(*) from public.submission_items i where i.submission_id = p_submission
      and i.object_key is not null)
     >= (select files_expected from public.submissions where id = p_submission) then
    raise exception 'All this submission''s files are in';
  end if;
  insert into public.learner_quota (learner_id) values (v_learner) on conflict do nothing;
  select used_bytes, limit_bytes into v_used, v_limit from public.learner_quota
    where learner_id = v_learner;
  if v_used + p_bytes > v_limit then raise exception 'quota: storage is full'; end if;
  insert into public.upload_tickets (submission_id, learner_id, type, position, content_type,
      bytes, sha256, meta)
    values (p_submission, v_learner, p_type, p_position, p_content_type, p_bytes, p_sha256,
      coalesce(p_meta, '{}'))
    returning id into v_ticket;
  return v_ticket;
end;
$$;
