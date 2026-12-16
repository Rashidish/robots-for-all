// Configuration → Voices (docs/specs/voice.md VO-2, VO-6, VO-10; VO-a1): reading the forms for the
// voice register and the pronunciation list. The database checks every rule (migration 0249):
// owners only for the register, a reason, a recorded licence before commercial use, Piper, XTTS
// and F5-TTS refused, never a child's voice; these only shape what the page sends and shows.

export interface VoiceRow {
  id: string;
  name: string;
  provider: string;
  kind: 'ai' | 'recorded';
  languages: string[];
  licence_name: string | null;
  licence_url: string | null;
  commercial_ok: boolean;
  adult_confirmed: boolean;
  owner_clone: boolean;
  clone_consent_on: string | null;
  notes: string | null;
  updated_at: string;
  usable: boolean;
  blocked: boolean;
}

export interface Pronunciation {
  id: string;
  language: string;
  word: string;
  say_as: string;
  updated_at: string;
}

export interface VoiceOverview {
  voices: VoiceRow[];
  pronunciations: Pronunciation[];
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LANG = /^[a-z]{2,3}$/;

type Form = { get(name: string): unknown };
const text = (form: Form, name: string) => String(form.get(name) ?? '').trim();

/** The voice on the form, for voice_save, or the first thing wrong with it in plain words. */
export function voiceFromForm(form: Form): { voice: Record<string, unknown> } | { error: string } {
  const id = text(form, 'id').toLowerCase();
  if (!ID.test(id) || id.length > 40) {
    return { error: 'The voice id is lower-case letters, numbers and dashes (at most 40).' };
  }
  const name = text(form, 'name');
  if (!name) return { error: 'Give the voice a name.' };
  const provider = text(form, 'provider').toLowerCase();
  if (!ID.test(provider)) return { error: 'The provider is one word, like kokoro or qfrency.' };
  const kind = text(form, 'kind');
  if (kind !== 'ai' && kind !== 'recorded') return { error: 'Choose AI or a person’s recording.' };
  const languages = [
    ...new Set(
      text(form, 'languages')
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean)
    )
  ];
  if (languages.length === 0 || languages.some((l) => !LANG.test(l))) {
    return { error: 'List the languages as codes, like en, zu, xh.' };
  }
  const licenceUrl = text(form, 'licence_url');
  if (licenceUrl && !/^https:\/\/\S+$/.test(licenceUrl)) {
    return { error: 'The licence link starts with https://.' };
  }
  const ownerClone = form.get('owner_clone') === 'on';
  const consent = text(form, 'clone_consent_on');
  if (ownerClone && !/^\d{4}-\d{2}-\d{2}$/.test(consent)) {
    return { error: 'A clone of the owner’s voice needs the date their consent was recorded.' };
  }
  return {
    voice: {
      id,
      name,
      provider,
      kind,
      languages,
      licence_name: text(form, 'licence_name'),
      licence_url: licenceUrl,
      commercial_ok: form.get('commercial_ok') === 'on',
      adult_confirmed: form.get('adult_confirmed') === 'on',
      owner_clone: ownerClone,
      clone_consent_on: ownerClone ? consent : '',
      notes: text(form, 'notes')
    }
  };
}

/** Why a voice can't make files yet, in plain words, or null when it can (VO-2). */
export function whyNotUsable(v: VoiceRow): string | null {
  if (v.usable) return null;
  if (v.blocked) return 'Not until its model and voice licences allow commercial use.';
  if (!v.licence_name || !v.licence_url) return 'Record its licence and a link to it.';
  if (!v.commercial_ok) return 'Its licence doesn’t allow commercial redistribution (yet).';
  return 'Not usable.';
}

/** Applies the pronunciation list to text before making a file (VO-6), whole words only. */
export function applyPronunciations(
  input: string,
  list: readonly { word: string; say_as: string }[]
): string {
  // Longer words first, so "micro:bit V2" wins over "micro:bit".
  const sorted = [...list].sort((a, b) => b.word.length - a.word.length);
  let out = input;
  for (const { word, say_as } of sorted) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'), say_as);
  }
  return out;
}

/**
 * One language's pronunciation list as `npm run voice-make -- --pronunciations` reads it (VO-a2b):
 * [{word, say_as}], longest words first so a reader sees the order they apply in.
 */
export function pronunciationExport(
  list: readonly Pick<Pronunciation, 'language' | 'word' | 'say_as'>[],
  language: string
): { word: string; say_as: string }[] {
  return list
    .filter((p) => p.language === language)
    .map((p) => ({ word: p.word, say_as: p.say_as }))
    .sort((a, b) => b.word.length - a.word.length || a.word.localeCompare(b.word));
}
