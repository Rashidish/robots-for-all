import { describe, expect, it } from 'vitest';
import { weeklyVoiceManifest } from './weekly-manifest';

const en = {
  ai: true,
  credit: 'Kokoro',
  clips: { 'What did the crank do?': { audio: '/_astro/q1.ogg' } }
};

describe('the weekly voice notes for WhatsApp (VO-d2c)', () => {
  it('lists each language with reviewed recordings', () => {
    const m = weeklyVoiceManifest(true, ['en', 'zu', 'af'], (l) =>
      l === 'en' ? en : l === 'af' ? { ai: false, credit: 'x', clips: {} } : null
    );
    expect(m).toEqual({ languages: { en } });
  });

  it('is empty while voice for parents is off on the site', () => {
    expect(weeklyVoiceManifest(false, ['en'], () => en)).toEqual({ languages: {} });
  });
});
