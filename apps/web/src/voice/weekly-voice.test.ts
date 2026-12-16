import { describe, expect, it } from 'vitest';
import { hasClip } from './weekly-voice';

describe('weekly question voice notes (VO-d2b)', () => {
  const voice = { ai: true, clips: { 'What did you build?': { audio: '/a.opus' } } };
  it('finds a recording by the exact words, whitespace aside', () => {
    expect(hasClip(voice, '  What did   you build? ')).toBe(true);
    // An edited question has no recording: the phone reads it.
    expect(hasClip(voice, 'What did you make?')).toBe(false);
  });
});
