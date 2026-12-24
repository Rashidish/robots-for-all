// Voice VO-P1 (docs/specs/voice.md VO-13, VO-14; ADR-0031): voice-make runs only listed engines
// whose code and weights allow commercial use; refused ones say why; a sample needs a cloning engine.
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINES, REFUSED, engineCommand, engineFor, enginesFor } from './engines.ts';

describe('voice engines (VO-13)', () => {
  it('lists only engines whose code and weights allow commercial use, each with its helper', () => {
    const commercial = new Set(['Apache 2.0', 'MIT']);
    for (const e of ENGINES) {
      expect(commercial.has(e.code.name), e.id).toBe(true);
      expect(commercial.has(e.weights.name), e.id).toBe(true);
      expect(e.code.url).toMatch(/^https:\/\//);
      expect(e.weights.url).toMatch(/^https:\/\//);
      expect(existsSync(join(import.meta.dirname, e.helper)), e.helper).toBe(true);
      expect(REFUSED[e.id]).toBeUndefined();
    }
  });

  it('refuses VoiceStudio and non-commercial engines by name, with the reason', () => {
    expect(() => engineFor('VoiceStudio', 'en')).toThrow(/AGPL-3\.0.*VO-13/);
    expect(() => engineFor('xtts', 'en')).toThrow(/non-commercial/);
    expect(() => engineFor('f5_tts', 'en')).toThrow(/non-commercial/);
    expect(() => engineFor('mms', 'zu')).toThrow(/CC BY-NC/);
    expect(() => engineFor('piper', 'af')).toThrow(/not allowed/);
    expect(() => engineFor('something-else', 'en')).toThrow(/one of kokoro, chatterbox/);
  });

  it('says a home language waits when no listed engine speaks it (VO-16)', () => {
    expect(engineFor('kokoro', 'en').id).toBe('kokoro');
    for (const lang of ['zu', 'st', 'af']) {
      expect(enginesFor(lang)).toEqual([]);
      expect(() => engineFor('chatterbox', lang)).toThrow(/waits for human recordings/);
    }
  });

  it('gives a voice sample only to a cloning engine (VO-14)', () => {
    const box = engineFor('chatterbox', 'en');
    expect(engineCommand(box, '/x', '/consented/owner.wav')).toEqual([
      'python3',
      '/x/chatterbox_say.py',
      '--sample',
      '/consented/owner.wav'
    ]);
    expect(engineCommand(box, '/x')).toEqual(['python3', '/x/chatterbox_say.py']);
    expect(() => engineCommand(engineFor('kokoro', 'en'), '/x', '/a.wav')).toThrow(/--sample/);
  });
});
