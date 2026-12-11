-- Foundation lessons: translations (foundations FO-c4b; FO-15; ADR-0028).
-- A translation follows our rules for lesson translations: only the words (title, outcomes,
-- concepts, what you need, safety notes, assessment, history, the Try at home question) and the
-- lesson text with the same sections; the facts come from the English lesson. `translated_from`
-- is the English lesson's checked hash when it was translated, so a later change to the English
-- shows the translation as out of date. The lesson store checks and stores it with an editor's
-- save ticket; the foundation's content checker, not its last editor, signs it off.

create table public.foundation_lesson_translations (
  lesson_id text not null references public.foundation_lessons (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2,3}$' and lang <> 'en'),
  words jsonb not null check (jsonb_typeof(words) = 'object'),
  body text not null check (char_length(body) <= 60000),
  translated_from text not null check (translated_from ~ '^[0-9a-f]{64}$'),
  checked_hash text not null check (checked_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'draft' check (status in ('draft', 'published')),
  ai_generated boolean not null default false,
  last_edited_by uuid not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (lesson_id, lang),
  check (status = 'draft' or reviewed_by is not null)
);
alter table public.foundation_lesson_translations enable row level security;
revoke all on public.foundation_lesson_translations from public, anon, authenticated;
grant select on public.foundation_lesson_translations to authenticated;
create policy staff on public.foundation_lesson_translations for select to authenticated
  using (exists (select 1 from public.foundation_lessons l
                  where l.id = lesson_id and public.is_org_staff(l.organisation_id)));

/**
 * As the service role only (the lesson store, after its checks): stores a translation with an
 * editor's save ticket for an existing lesson. Any change makes it a draft again (FO-17).
 */
create function public.store_foundation_translation(p_ticket uuid, p_lang text, p_words jsonb,
  p_body text, p_from text, p_hash text, p_ai_generated boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_lesson_tickets;
begin
  delete from public.foundation_lesson_tickets where id = p_ticket returning * into v;
  if v.id is null or v.created_at < now() - interval '5 minutes' then
    raise exception 'the save ticket has run out; save again' using errcode = '42501';
  end if;
  if v.lesson_id is null then
    raise exception 'save the lesson before translating it' using errcode = '22023';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  insert into public.foundation_lesson_translations (lesson_id, lang, words, body,
    translated_from, checked_hash, ai_generated, last_edited_by)
  values (v.lesson_id, p_lang, p_words, p_body, p_from, p_hash, p_ai_generated, v.user_id)
  on conflict (lesson_id, lang) do update
    set words = excluded.words, body = excluded.body, translated_from = excluded.translated_from,
        checked_hash = excluded.checked_hash,
        ai_generated = public.foundation_lesson_translations.ai_generated or excluded.ai_generated,
        last_edited_by = excluded.last_edited_by, status = 'draft', reviewed_by = null,
        reviewed_at = null, updated_at = now();
  insert into public.audit_log (user_id, action, target, before, after)
  values (v.user_id, 'foundation.translation_saved', 'foundation:' || v.organisation_id, null,
          jsonb_build_object('lesson', v.lesson_id, 'lang', p_lang));
end
$$;

/** Sign off a translation: a checker who is not its last editor, for the text they read. */
create function public.sign_off_foundation_translation(p_lesson text, p_lang text, p_hash text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson);
  v public.foundation_lesson_translations;
begin
  perform public.foundation_checker_check(v_org);
  select * into v from public.foundation_lesson_translations
   where lesson_id = p_lesson and lang = p_lang for update;
  if v.lesson_id is null then raise exception 'no such translation' using errcode = 'P0002'; end if;
  if v.last_edited_by = public.current_adult() then
    raise exception 'a translation is signed off by someone other than its last editor'
      using errcode = '42501';
  end if;
  if v.checked_hash <> p_hash then
    raise exception 'the translation changed since you read it; read it again'
      using errcode = '40001';
  end if;
  update public.foundation_lesson_translations
     set status = 'published', reviewed_by = public.current_adult(), reviewed_at = now()
   where lesson_id = p_lesson and lang = p_lang;
  perform public.write_audit('foundation.translation_signed_off', 'foundation:' || v_org,
    null, jsonb_build_object('lesson', p_lesson, 'lang', p_lang), null);
end
$$;

/** Back to a draft (a checker or the admin), or removed (an editor or the admin). */
create function public.unpublish_foundation_translation(p_lesson text, p_lang text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson);
begin
  perform public.foundation_checker_check(v_org);
  update public.foundation_lesson_translations
     set status = 'draft', reviewed_by = null, reviewed_at = null
   where lesson_id = p_lesson and lang = p_lang;
  perform public.write_audit('foundation.translation_unpublished', 'foundation:' || v_org,
    null, jsonb_build_object('lesson', p_lesson, 'lang', p_lang), null);
end
$$;

create function public.remove_foundation_translation(p_lesson text, p_lang text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson);
begin
  perform public.foundation_editor_check(v_org);
  delete from public.foundation_lesson_translations where lesson_id = p_lesson and lang = p_lang;
  perform public.write_audit('foundation.translation_removed', 'foundation:' || v_org,
    jsonb_build_object('lesson', p_lesson, 'lang', p_lang), null, null);
end
$$;

/**
 * The published translations of a lesson the caller may open (FO-12), each saying whether the
 * English changed since it was translated.
 */
create function public.foundation_translations_for_me(p_lesson text)
returns table (lang text, words jsonb, body text, stale boolean)
language sql stable security definer
set search_path = ''
as $$
  select t.lang, t.words, t.body, t.translated_from <> l.checked_hash
    from public.foundation_lesson_translations t
    join public.foundation_lessons l on l.id = t.lesson_id
    join public.organisations o on o.id = l.organisation_id
   where t.lesson_id = p_lesson and t.status = 'published' and l.status = 'published'
     and o.verified_at is not null and public.legal_switch_on('foundations')
     and public.is_foundation_member(l.organisation_id)
   order by t.lang
$$;

revoke all on function public.store_foundation_translation(uuid, text, jsonb, text, text, text,
  boolean) from public, anon, authenticated;
grant execute on function public.store_foundation_translation(uuid, text, jsonb, text, text, text,
  boolean) to service_role;
revoke all on function public.sign_off_foundation_translation(text, text, text),
  public.unpublish_foundation_translation(text, text),
  public.remove_foundation_translation(text, text),
  public.foundation_translations_for_me(text) from public, anon;
grant execute on function public.sign_off_foundation_translation(text, text, text),
  public.unpublish_foundation_translation(text, text),
  public.remove_foundation_translation(text, text),
  public.foundation_translations_for_me(text) to authenticated;
