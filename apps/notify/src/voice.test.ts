import { describe, expect, it } from 'vitest';
import { voiceNoteLink } from './voice';

const SITE = 'https://robotsforall.org.za';
const manifest = {
  languages: {
    en: {
      clips: {
        'What did the crank do?': { audio: '/_astro/q1.ogg' },
        'Who held the straw?': { audio: '/_astro/q2.opus', mp3: '/_astro/q2.mp3' },
        'Far away?': { audio: 'https://elsewhere.example/q3.ogg' }
      }
    }
  }
};

describe('the weekly question’s voice note (VO-d2c)', () => {
  it('finds the recording of exactly the words, whitespace aside, on our domain', () => {
    expect(voiceNoteLink(manifest, ' What did the\ncrank do? ', 'en', SITE)).toBe(
      `${SITE}/_astro/q1.ogg`
    );
  });

  it('sends the MP3 beside a bare Opus file', () => {
    expect(voiceNoteLink(manifest, 'Who held the straw?', 'en', `${SITE}/`)).toBe(
      `${SITE}/_astro/q2.mp3`
    );
  });

  it('nothing for edited words, another language or another domain', () => {
    expect(voiceNoteLink(manifest, 'What did the crank do now?', 'en', SITE)).toBeNull();
    expect(voiceNoteLink(manifest, 'What did the crank do?', 'zu', SITE)).toBeNull();
    expect(voiceNoteLink(manifest, 'Far away?', 'en', SITE)).toBeNull();
  });
});
