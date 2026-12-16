import { describe, expect, it } from 'vitest';
import {
  applyPronunciations,
  pronunciationExport,
  voiceFromForm,
  whyNotUsable,
  type VoiceRow
} from './voice';

const form = (fields: Record<string, string>) => ({ get: (k: string) => fields[k] ?? null });
const good = {
  id: 'kokoro-heart',
  name: 'Kokoro Heart',
  provider: 'Kokoro',
  kind: 'ai',
  languages: 'en, en',
  licence_name: 'Apache 2.0',
  licence_url: 'https://www.apache.org/licenses/LICENSE-2.0',
  commercial_ok: 'on'
};

describe('the voice form (VO-a1)', () => {
  it('reads a voice, lower-casing the provider and dropping repeated languages', () => {
    const out = voiceFromForm(form(good));
    expect(out).toEqual({
      voice: expect.objectContaining({
        id: 'kokoro-heart',
        provider: 'kokoro',
        languages: ['en'],
        commercial_ok: true,
        owner_clone: false
      })
    });
  });

  it('says plainly what is wrong', () => {
    expect(voiceFromForm(form({ ...good, id: 'Bad Id!' }))).toHaveProperty('error');
    expect(voiceFromForm(form({ ...good, languages: 'English' }))).toEqual({
      error: 'List the languages as codes, like en, zu, xh.'
    });
    expect(voiceFromForm(form({ ...good, licence_url: 'http://x' }))).toHaveProperty('error');
    expect(voiceFromForm(form({ ...good, owner_clone: 'on' }))).toEqual({
      error: 'A clone of the owner’s voice needs the date their consent was recorded.'
    });
  });
});

describe('why a voice is not usable (VO-2)', () => {
  const row = (over: Partial<VoiceRow>): VoiceRow => ({
    id: 'v',
    name: 'V',
    provider: 'kokoro',
    kind: 'ai',
    languages: ['en'],
    licence_name: 'Apache 2.0',
    licence_url: 'https://x',
    commercial_ok: true,
    adult_confirmed: false,
    owner_clone: false,
    clone_consent_on: null,
    notes: null,
    updated_at: '',
    usable: false,
    blocked: false,
    ...over
  });
  it('names the reason', () => {
    expect(whyNotUsable(row({ usable: true }))).toBeNull();
    expect(whyNotUsable(row({ blocked: true }))).toMatch(/commercial use/);
    expect(whyNotUsable(row({ licence_url: null }))).toMatch(/Record its licence/);
    expect(whyNotUsable(row({ commercial_ok: false }))).toMatch(/redistribution/);
  });
});

describe('the pronunciation list (VO-6)', () => {
  it('replaces whole words only, longest first, in any case', () => {
    const list = [
      { word: 'micro:bit', say_as: 'micro bit' },
      { word: 'micro:bit V2', say_as: 'micro bit version two' },
      { word: 'R', say_as: 'rand' }
    ];
    expect(applyPronunciations('Plug the Micro:bit V2 in. It costs R 50.', list)).toBe(
      'Plug the micro bit version two in. It costs rand 50.'
    );
    expect(applyPronunciations('Robots', list)).toBe('Robots');
  });

  it('exports one language for voice-make, longest words first (VO-a2b)', () => {
    const list = [
      { language: 'en', word: 'R', say_as: 'rand' },
      { language: 'zu', word: 'micro:bit', say_as: 'mayikhro bit' },
      { language: 'en', word: 'micro:bit', say_as: 'micro bit' }
    ];
    expect(pronunciationExport(list, 'en')).toEqual([
      { word: 'micro:bit', say_as: 'micro bit' },
      { word: 'R', say_as: 'rand' }
    ]);
    expect(pronunciationExport(list, 'xh')).toEqual([]);
  });
});
