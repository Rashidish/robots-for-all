import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHRASE_AUDIO_MAX_BYTES, phraseProblems, phrasesFor } from './phrases';

const good = {
  voice: 'ai',
  credit: 'Kokoro, made by Robots For All',
  reviewed_by: 'A reviewer',
  clips: [{ text: 'Well done!', audio: 'well-done.opus' }]
};
const present = new Set(['well-done.opus', 'well-done.mp3']);

describe('phrase lists (VO-c1)', () => {
  it('accepts a reviewed list of clips', () => {
    expect(phraseProblems(good, present)).toEqual([]);
    expect(
      phraseProblems(
        { ...good, clips: [{ text: 'Well done!', audio: 'well-done.opus', mp3: 'well-done.mp3' }] },
        present
      )
    ).toEqual([]);
  });

  it('refuses missing files, the same words twice and no text', () => {
    expect(phraseProblems(good, new Set())).toEqual(['clip 1: well-done.opus is missing']);
    expect(
      phraseProblems(
        { ...good, clips: [...good.clips, { text: ' Well  done! ', audio: 'well-done.opus' }] },
        present
      )
    ).toEqual(['clip 2: "Well done!" is listed twice']);
    expect(
      phraseProblems({ ...good, clips: [{ text: ' ', audio: 'well-done.opus' }] }, present)
    ).toEqual(['clip 1: text is required']);
    expect(
      phraseProblems(
        { ...good, clips: [{ text: 'Hi', audio: 'well-done.opus', mp3: 'well-done.ogg' }] },
        present
      )
    ).toEqual(['clip 1: mp3 must end in .mp3']);
    expect(phraseProblems(null, present)).toEqual(['is not an object']);
  });

  it('has no phrases in a language without a list', () => {
    expect(phrasesFor('xx')).toBeNull();
  });

  it('keeps every phrase list sound and its clips short', () => {
    const dir = join(__dirname, '../../../../content/voice/phrases');
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    const files = new Set(names);
    for (const name of names.filter((n) => n.endsWith('.json'))) {
      const data = JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown;
      expect(phraseProblems(data, files), name).toEqual([]);
    }
    for (const name of names.filter((n) => !n.endsWith('.json'))) {
      expect(statSync(join(dir, name)).size, name).toBeLessThanOrEqual(PHRASE_AUDIO_MAX_BYTES);
    }
  });
});
