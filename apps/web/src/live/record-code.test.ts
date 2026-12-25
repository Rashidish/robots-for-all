import { describe, expect, it } from 'vitest';
import { NEW_PROGRAM } from '../../../../packages/blocks/src/index';
import { codeRecorder, type RecordedCode } from './record-code';

const code = (name: string): RecordedCode => ({ t: 'code', name, program: NEW_PROGRAM });
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(answer: () => boolean | null) {
  let clock = 0;
  const sent: RecordedCode[] = [];
  const timers: { at: number; f: () => void }[] = [];
  const rec = codeRecorder(
    async (m) => {
      sent.push(m);
      return answer();
    },
    { now: () => clock, setTimer: (f, ms) => timers.push({ at: clock + ms, f }) }
  );
  const advance = async (ms: number) => {
    clock += ms;
    for (const t of timers.splice(0).filter((x) => x.at <= clock)) t.f();
    await tick();
  };
  return { rec, sent, timers, advance };
}

describe('the shared code in a recording (FR-26)', () => {
  it('sends at most every 2 seconds, the latest program winning', async () => {
    const { rec, sent, advance } = setup(() => true);
    rec.offer(code('a'));
    await tick();
    rec.offer(code('b'));
    rec.offer(code('c'));
    await tick();
    expect(sent.map((m) => (m.t === 'code' ? m.name : 'hide'))).toEqual(['a']);
    await advance(2000);
    expect(sent.map((m) => (m.t === 'code' ? m.name : 'hide'))).toEqual(['a', 'c']);
    rec.offer({ t: 'hide' });
    await advance(2000);
    expect(sent.at(-1)).toEqual({ t: 'hide' });
  });

  it('when nothing is recorded, waits 30 seconds and asks again only on a change or a refresh', async () => {
    let recording = false;
    const { rec, sent, timers, advance } = setup(() => recording);
    rec.offer(code('a'));
    await tick();
    expect(sent).toHaveLength(1);
    // No timer of its own: an unrecorded session isn't polled.
    expect(timers).toEqual([]);
    rec.poke();
    await tick();
    expect(sent).toHaveLength(1);
    recording = true;
    await advance(30000);
    expect(sent).toHaveLength(1);
    rec.poke();
    await tick();
    expect(sent).toHaveLength(2);
    // Sent and kept: a refresh sends nothing more.
    await advance(5000);
    rec.poke();
    await tick();
    expect(sent).toHaveLength(2);
  });

  it('a recording that just started gets the program at once (LS-REC3)', async () => {
    let recording = false;
    const { rec, sent } = setup(() => recording);
    rec.offer(code('a'));
    await tick();
    recording = true;
    rec.fresh();
    await tick();
    expect(sent).toHaveLength(2);
  });
});
