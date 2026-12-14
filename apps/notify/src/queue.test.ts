// Batch work in the notify Worker (resilience and security RS-3): capped per run, stopped by an
// outage, never marked before it went.
import { describe, expect, it } from 'vitest';
import { drainMail, MAIL_PER_RUN } from './handler';
import type { SendResult } from './whatsapp';

const ok: SendResult = { ok: true, providerId: null };
const down: SendResult = { ok: false, final: false, error: 'not set up' };
const refused: SendResult = { ok: false, final: true, error: 'bad address' };

describe('drainMail', () => {
  it('sends at most MAIL_PER_RUN in one run; the rest wait', async () => {
    const rows = Array.from({ length: MAIL_PER_RUN + 10 }, (_, i) => i);
    const marked: number[] = [];
    const sent = await drainMail(
      rows,
      () => Promise.resolve(ok),
      (r) => Promise.resolve(marked.push(r))
    );
    expect(sent).toBe(MAIL_PER_RUN);
    expect(marked).toEqual(rows.slice(0, MAIL_PER_RUN));
  });

  it('stops at the first failure worth another try, so an outage is tried once a run', async () => {
    let tries = 0;
    const sent = await drainMail(
      [1, 2, 3],
      () => {
        tries++;
        return Promise.resolve(down);
      },
      () => Promise.resolve()
    );
    expect(sent).toBe(0);
    expect(tries).toBe(1);
  });

  it('skips one refused for good without marking it, and goes on', async () => {
    const marked: number[] = [];
    const sent = await drainMail(
      [1, 2, 3],
      (r) => Promise.resolve(r === 2 ? refused : ok),
      (r) => Promise.resolve(marked.push(r))
    );
    expect(sent).toBe(2);
    expect(marked).toEqual([1, 3]);
  });

  it('copes with nothing due', async () => {
    expect(
      await drainMail(
        null,
        () => Promise.resolve(ok),
        () => Promise.resolve()
      )
    ).toBe(0);
  });
});
