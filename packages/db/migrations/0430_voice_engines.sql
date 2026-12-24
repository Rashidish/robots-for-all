-- Voice VO-P1 (docs/specs/voice.md VO-13; ADR-0031): no VoiceStudio and no non-commercial weights
-- in the voice register. Adds the VoiceStudio app (AGPL-3.0, an app to try voices on our own
-- machine, not an engine that makes files that ship) and Meta's MMS voices (CC BY-NC weights) to
-- the providers that can't be saved as usable, beside Piper, XTTS and F5-TTS (migration 0249).
-- scripts/voice-make/engines.ts refuses the same names when making files.

create or replace function public.voice_provider_blocked(p_provider text) returns boolean
language sql immutable
set search_path = ''
as $$
  select lower(coalesce(p_provider, '')) in
    ('piper', 'xtts', 'f5-tts', 'f5tts', 'voicestudio', 'voice-studio', 'mms', 'meta-mms')
$$;

revoke all on function public.voice_provider_blocked(text) from public, anon, authenticated;
