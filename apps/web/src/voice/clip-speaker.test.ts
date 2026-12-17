import { describe, expect, it } from 'vitest';
import type { Speaker } from '../junior/one-voice';
import { clipSpeaker, type Player } from './clip-speaker';

function phone() {
  const said: string[] = [];
  let cancels = 0;
  const s: Speaker = {
    speak: (text, done) => {
      said.push(text);
      done();
    },
    cancel: () => {
      cancels++;
    },
    silent: () => true
  };
  return { s, said, cancels: () => cancels };
}

function players(fail = false) {
  const made: (Player & { src: string; paused: boolean })[] = [];
  const make = (src: string) => {
    const p = {
      src,
      paused: false,
      onended: null as (() => void) | null,
      onerror: null as (() => void) | null,
      play: () => (fail ? Promise.reject(new Error('no')) : Promise.resolve()),
      pause() {
        this.paused = true;
      }
    };
    made.push(p);
    return p;
  };
  return { make, made };
}

const phrases = { clips: { 'Well done!': { audio: '/a/well.opus', mp3: '/a/well.mp3' } } };

describe('clip speaker (VO-c1)', () => {
  it('plays the recording for a phrase it has, whitespace aside, and ends its turn after', () => {
    const ph = phone();
    const pl = players();
    const sp = clipSpeaker(ph.s, phrases, true, pl.make);
    let done = 0;
    sp.speak(' Well\ndone! ', () => done++);
    expect(pl.made[0]?.src).toBe('/a/well.opus');
    expect(ph.said).toEqual([]);
    expect(sp.silent()).toBe(false);
    pl.made[0]?.onended?.();
    expect(done).toBe(1);
    expect(sp.silent()).toBe(true);
  });

  it('says other words with the phone, and plays the MP3 where Opus won’t play', () => {
    const ph = phone();
    const pl = players();
    const sp = clipSpeaker(ph.s, phrases, false, pl.make);
    sp.speak('Try again', () => undefined);
    expect(ph.said).toEqual(['Try again']);
    sp.speak('Well done!', () => undefined);
    expect(pl.made[0]?.src).toBe('/a/well.mp3');
  });

  it('lets the phone say it when the clip can’t play, and ends a cancelled clip’s turn', async () => {
    const ph = phone();
    const failing = players(true);
    let done = 0;
    clipSpeaker(ph.s, phrases, true, failing.make).speak('Well done!', () => done++);
    await Promise.resolve();
    expect(ph.said).toEqual(['Well done!']);
    expect(done).toBe(1);

    const pl = players();
    const sp = clipSpeaker(phone().s, phrases, true, pl.make);
    let ended = 0;
    sp.speak('Well done!', () => ended++);
    sp.cancel();
    expect(pl.made[0]?.paused).toBe(true);
    expect(ended).toBe(1);
    expect(sp.silent()).toBe(true);
  });

  it('with no phrases, is just the phone', () => {
    const ph = phone();
    clipSpeaker(ph.s, null, true).speak('Well done!', () => undefined);
    expect(ph.said).toEqual(['Well done!']);
  });
});
