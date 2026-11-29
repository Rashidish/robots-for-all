import { describe, expect, it } from 'vitest';
import { VOICES } from '../../../../packages/sim/src/stories';
import { encodeWav, FILTERS, memoryLines, RATE } from './voices';

describe('voices', () => {
  it('has a cartoon filter for each of the six voices, and none leaves the voice as it was', () => {
    expect(Object.keys(FILTERS).sort()).toEqual([...VOICES].sort());
    for (const f of Object.values(FILTERS)) {
      const unchanged = f.rate === 1 && (f.ring === 0 || f.depth === 0);
      expect(unchanged).toBe(false);
    }
    // Boy and Girl are disguised too (spec §5), not only pitched.
    expect(FILTERS.boy.depth).toBeGreaterThan(0);
    expect(FILTERS.girl.depth).toBeGreaterThan(0);
  });

  it('writes a 16-bit mono WAV', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2]));
    const v = new DataView(wav);
    const text = (at: number) => String.fromCharCode(...new Uint8Array(wav.slice(at, at + 4)));
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(RATE);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([
      32767, -32768, 32767
    ]);
  });

  it('keeps lines per owner and deletes everything one owner recorded', async () => {
    const s = memoryLines();
    const line = (id: string, owner: string) => ({
      id,
      owner,
      voice: 'robot' as const,
      wav: new ArrayBuffer(4),
      savedAt: 1
    });
    await s.put(line('a', 'l1'));
    await s.put(line('b', 'l1'));
    await s.put(line('c', 'l2'));
    expect((await s.owners()).sort()).toEqual(['l1', 'l2']);
    await s.removeOwner('l1');
    expect(await s.get('a')).toBeUndefined();
    expect(await s.get('c')).toBeDefined();
  });
});
