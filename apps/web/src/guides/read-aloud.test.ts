import { describe, expect, it } from 'vitest';
import type { Speaker } from '../junior/one-voice';
import { clipSpeaker, type Player } from '../voice/clip-speaker';
import {
  canRead,
  clipFor,
  type GuideVoice,
  guidePhrases,
  hasSpeech,
  readBy,
  stepReader
} from './read-aloud';

const STEP = 'Tap Wire.';
const recorded: GuideVoice = {
  on: true,
  lang: 'en',
  phrases: { ai: false, clips: { 'Tap Wire.': { audio: '/voice/en/tap-wire.opus' } } }
};
const phoneOnly: GuideVoice = { on: true, lang: 'en', phrases: null };

/** A phone voice that keeps talking until cancelled, as a real one does. */
function phone() {
  const said: string[] = [];
  let cancels = 0;
  let finish: (() => void) | null = null;
  const s: Speaker = {
    speak: (text, done) => {
      said.push(text);
      finish = done;
    },
    cancel: () => {
      cancels++;
      const f = finish;
      finish = null;
      f?.(); // the engine reports the end of a cancelled utterance
    },
    silent: () => finish === null
  };
  return { s, said, cancels: () => cancels, end: () => finish?.() };
}

describe('read aloud in the guides (GD-6)', () => {
  it('shows the button only with the voice module on and something to say it', () => {
    expect(canRead(phoneOnly, STEP, true, false)).toBe(true);
    // The voice switch off, or the school switched voice off for this person (VO-11).
    expect(canRead({ ...phoneOnly, on: false }, STEP, true, false)).toBe(false);
    expect(canRead(phoneOnly, STEP, true, true)).toBe(false);
    expect(canRead(null, STEP, true, false)).toBe(false);
    // No phone voice: only words with a reviewed recording can be read (VO-9).
    expect(canRead(phoneOnly, STEP, false, false)).toBe(false);
    expect(canRead(recorded, STEP, false, false)).toBe(true);
    expect(canRead(recorded, 'Tap the board.', false, false)).toBe(false);
    expect(canRead(phoneOnly, '   ', true, false)).toBe(false);
  });

  it('finds a recording by its words, whitespace aside, and says which voice reads', () => {
    expect(clipFor(recorded, '  Tap\nWire. ')?.audio).toBe('/voice/en/tap-wire.opus');
    expect(clipFor(recorded, 'Tap wire.')).toBeUndefined();
    expect(readBy(recorded, STEP)).toBe('recording');
    const clips = recorded.phrases?.clips ?? {};
    expect(readBy({ ...recorded, phrases: { clips, ai: true } }, STEP)).toBe('ai');
    expect(readBy(recorded, 'Something else.')).toBe('phone');
    expect(readBy(phoneOnly, STEP)).toBe('phone');
  });

  it('knows whether the phone has a voice', () => {
    expect(hasSpeech({})).toBe(false);
    expect(hasSpeech({ speechSynthesis: {}, SpeechSynthesisUtterance: function () {} })).toBe(true);
  });

  it("keeps only the recordings of the guides' own words on the page", () => {
    const all = {
      ai: true,
      clips: {
        'Tap Wire.': { audio: '/a.opus' },
        'Well done!': { audio: '/b.opus' }
      }
    };
    expect(guidePhrases(all, ['Tap  Wire.', 'Tap the board.'])).toEqual({
      ai: true,
      clips: { 'Tap Wire.': { audio: '/a.opus' } }
    });
    expect(guidePhrases(all, ['Nothing recorded.'])).toBeNull();
    expect(guidePhrases(null, ['Tap Wire.'])).toBeNull();
  });

  it('reads one step at a time; a new step or closing stops it without "done"', () => {
    const p = phone();
    const reader = stepReader(p.s);
    const done: string[] = [];
    reader.read('Step one.', () => done.push('one'));
    expect(reader.reading).toBe(true);
    // Next: the first step stops and the second is read; the first never reports done.
    reader.read('Step two.', () => done.push('two'));
    expect(p.said).toEqual(['Step one.', 'Step two.']);
    expect(p.cancels()).toBe(1);
    expect(done).toEqual([]);
    // The guide closes: reading stops, no done.
    reader.stop();
    expect(reader.reading).toBe(false);
    expect(p.cancels()).toBe(2);
    expect(done).toEqual([]);
    // Stopping when nothing is read leaves the phone alone.
    reader.stop();
    expect(p.cancels()).toBe(2);
    // Read to the end: done once.
    reader.read('Step three.', () => done.push('three'));
    p.end();
    expect(done).toEqual(['three']);
    expect(reader.reading).toBe(false);
  });

  it('plays the reviewed recording before the phone voice (VO-c1 phrase lists)', () => {
    const p = phone();
    const made: (Player & { src: string; paused: boolean })[] = [];
    const speaker = clipSpeaker(p.s, recorded.phrases, true, (src) => {
      const player = {
        src,
        paused: false,
        onended: null as (() => void) | null,
        onerror: null as (() => void) | null,
        play: () => Promise.resolve(),
        pause() {
          this.paused = true;
        }
      };
      made.push(player);
      return player;
    });
    const reader = stepReader(speaker);
    const done: string[] = [];
    reader.read(STEP, () => done.push('clip'));
    expect(made[0]?.src).toBe('/voice/en/tap-wire.opus');
    expect(p.said).toEqual([]);
    // The step changes: the recording stops and no done is reported for it.
    reader.read('Tap the board.', () => done.push('phone'));
    expect(made[0]?.paused).toBe(true);
    expect(p.said).toEqual(['Tap the board.']);
    expect(done).toEqual([]);
  });
});
