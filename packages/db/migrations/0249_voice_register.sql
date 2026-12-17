-- Voice VO-a1 (docs/specs/voice.md VO-2, VO-6, VO-10): the voice register and the pronunciation
-- list, kept in the back office.
--
-- * Every voice has a provider, its licence (name and a link), the languages it speaks, whether it
--   is AI or a person's recording, and whether its licence allows commercial redistribution. A
--   voice is usable only with a recorded licence that allows that (VO-2); the pipeline (VO-a2)
--   asks voice_usable() before it makes a file.
-- * Not Piper, XTTS or F5-TTS until their model and voice licences allow commercial use (VO-2):
--   they can't be saved as usable.
-- * Never a child's voice (VO-10): a recorded voice needs the adult confirmed; a cloned voice is
--   the owner's only, with the date their consent was recorded.
-- * The pronunciation list (VO-6): per language, a word and how to say it, applied before making
--   a file. Words only; nothing about a learner.
-- Owners change the register; owners and content editors the pronunciation list. Both are read by
-- admins only, through the functions below, and every change is in the audit log.

create table public.voice_register (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) <= 40),
  name text not null check (length(trim(name)) between 1 and 80),
  provider text not null check (provider ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(provider) <= 40),
  kind text not null check (kind in ('ai', 'recorded')),
  languages text[] not null check (cardinality(languages) between 1 and 20),
  licence_name text check (licence_name is null or length(trim(licence_name)) between 1 and 120),
  licence_url text check (licence_url is null or licence_url ~ '^https://[^\s]+$'),
  commercial_ok boolean not null default false,
  adult_confirmed boolean not null default false,
  owner_clone boolean not null default false,
  clone_consent_on date,
  notes text check (notes is null or length(notes) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  -- Never a child's voice: a person's recording or a clone needs an adult confirmed (VO-10).
  check (kind = 'ai' and not owner_clone or adult_confirmed),
  -- A clone is the owner's only, with their consent recorded (VO-10).
  check (not owner_clone or clone_consent_on is not null)
);

create table public.voice_pronunciations (
  id uuid primary key default gen_random_uuid(),
  language text not null check (language ~ '^[a-z]{2,3}$'),
  word text not null check (length(trim(word)) between 1 and 60),
  say_as text not null check (length(trim(say_as)) between 1 and 120),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create unique index voice_pronunciations_word on public.voice_pronunciations (language, lower(word));

alter table public.voice_register enable row level security;
alter table public.voice_pronunciations enable row level security;
create policy voice_register_admins on public.voice_register for select using (public.is_admin());
create policy voice_pronunciations_admins on public.voice_pronunciations for select
  using (public.is_admin());

/** Voices whose model and voice licences don't allow commercial use yet (VO-2). */
create function public.voice_provider_blocked(p_provider text) returns boolean
language sql immutable
set search_path = ''
as $$
  select lower(coalesce(p_provider, '')) in ('piper', 'xtts', 'f5-tts', 'f5tts')
$$;

/** True when a voice may make files: a recorded licence that allows commercial redistribution. */
create function public.voice_usable(p_id text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.voice_register v
     where v.id = p_id and v.licence_name is not null and v.licence_url is not null
       and v.commercial_ok and not public.voice_provider_blocked(v.provider))
$$;

/** Owner: add or change a voice (audited, with a reason). */
create function public.voice_save(p_voice jsonb, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  before jsonb;
  v_id text := p_voice->>'id';
  v_provider text := lower(trim(coalesce(p_voice->>'provider', '')));
  v_commercial boolean := coalesce((p_voice->>'commercial_ok')::boolean, false);
begin
  if not public.has_role('owner') then
    raise exception 'only an owner can change the voice register' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'a reason of at least 10 characters is needed';
  end if;
  if v_commercial and public.voice_provider_blocked(v_provider) then
    raise exception '% voices can''t be used until their licences allow commercial use', v_provider;
  end if;
  if v_commercial and (nullif(trim(coalesce(p_voice->>'licence_name', '')), '') is null
      or nullif(trim(coalesce(p_voice->>'licence_url', '')), '') is null) then
    raise exception 'record the licence and its link before allowing commercial use';
  end if;
  select to_jsonb(v) into before from public.voice_register v where v.id = v_id;
  insert into public.voice_register as v (id, name, provider, kind, languages, licence_name,
      licence_url, commercial_ok, adult_confirmed, owner_clone, clone_consent_on, notes,
      updated_at, updated_by)
  values (v_id, trim(p_voice->>'name'), v_provider, p_voice->>'kind',
      array(select jsonb_array_elements_text(coalesce(p_voice->'languages', '[]'))),
      nullif(trim(coalesce(p_voice->>'licence_name', '')), ''),
      nullif(trim(coalesce(p_voice->>'licence_url', '')), ''), v_commercial,
      coalesce((p_voice->>'adult_confirmed')::boolean, false),
      coalesce((p_voice->>'owner_clone')::boolean, false),
      nullif(p_voice->>'clone_consent_on', '')::date,
      nullif(trim(coalesce(p_voice->>'notes', '')), ''), now(), auth.uid())
  on conflict (id) do update set name = excluded.name, provider = excluded.provider,
      kind = excluded.kind, languages = excluded.languages, licence_name = excluded.licence_name,
      licence_url = excluded.licence_url, commercial_ok = excluded.commercial_ok,
      adult_confirmed = excluded.adult_confirmed, owner_clone = excluded.owner_clone,
      clone_consent_on = excluded.clone_consent_on, notes = excluded.notes,
      updated_at = now(), updated_by = auth.uid();
  perform public.write_audit('voice.register_saved', v_id, before,
    (select to_jsonb(v) from public.voice_register v where v.id = v_id), p_reason);
end
$$;

/** Owner or content editor: add or change how a word is said in a language (audited). */
create function public.voice_pronunciation_save(p_language text, p_word text, p_say_as text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  before jsonb;
begin
  if not (public.has_role('owner') or public.has_role('content_editor')) then
    raise exception 'only an owner or content editor can change pronunciations'
      using errcode = '42501';
  end if;
  select to_jsonb(p) into before from public.voice_pronunciations p
   where p.language = p_language and lower(p.word) = lower(trim(p_word));
  insert into public.voice_pronunciations as p (language, word, say_as, updated_by)
  values (p_language, trim(p_word), trim(p_say_as), auth.uid())
  on conflict (language, lower(word)) do update set word = excluded.word,
      say_as = excluded.say_as, updated_at = now(), updated_by = auth.uid();
  perform public.write_audit('voice.pronunciation_saved', p_language || ':' || trim(p_word),
    before, jsonb_build_object('word', trim(p_word), 'say_as', trim(p_say_as)), null);
end
$$;

/** Owner or content editor: remove a pronunciation (audited). */
create function public.voice_pronunciation_delete(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  before jsonb;
begin
  if not (public.has_role('owner') or public.has_role('content_editor')) then
    raise exception 'only an owner or content editor can change pronunciations'
      using errcode = '42501';
  end if;
  select to_jsonb(p) into before from public.voice_pronunciations p where p.id = p_id;
  if before is null then raise exception 'no such pronunciation'; end if;
  delete from public.voice_pronunciations p where p.id = p_id;
  perform public.write_audit('voice.pronunciation_deleted',
    (before->>'language') || ':' || (before->>'word'), before, null, null);
end
$$;

/** Back office: the register (with whether each voice is usable) and the pronunciation list. */
create function public.voice_overview() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'voices', coalesce((select jsonb_agg(to_jsonb(v) - 'updated_by'
        || jsonb_build_object('usable', public.voice_usable(v.id),
                              'blocked', public.voice_provider_blocked(v.provider))
        order by v.name) from public.voice_register v), '[]'),
    'pronunciations', coalesce((select jsonb_agg(to_jsonb(p) - 'updated_by'
        order by p.language, lower(p.word)) from public.voice_pronunciations p), '[]'));
end
$$;

revoke all on table public.voice_register, public.voice_pronunciations
  from public, anon, authenticated;
grant select on table public.voice_register, public.voice_pronunciations to authenticated;
revoke all on function public.voice_provider_blocked(text), public.voice_usable(text),
  public.voice_save(jsonb, text), public.voice_pronunciation_save(text, text, text),
  public.voice_pronunciation_delete(uuid), public.voice_overview()
  from public, anon, authenticated;
grant execute on function public.voice_usable(text), public.voice_save(jsonb, text),
  public.voice_pronunciation_save(text, text, text), public.voice_pronunciation_delete(uuid),
  public.voice_overview()
  to authenticated;
