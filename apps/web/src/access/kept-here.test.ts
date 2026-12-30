import { describe, expect, it } from 'vitest';
import { nobodyHere } from './kept-here';
import { ADULT_SESSION_KEY } from './tiers';

const store = (v: string | null) => ({
  getItem: (k: string) => (k === ADULT_SESSION_KEY ? v : null)
});

describe('signed out, work stays on the phone (AP-a2c3)', () => {
  it('is nobody while no adult or learner is kept here', async () => {
    expect(await nobodyHere(store(null), async () => 0)).toBe(true);
    expect(await nobodyHere(null, async () => 0)).toBe(true);
  });
  it('an adult kept here counts as registered', async () => {
    expect(await nobodyHere(store(JSON.stringify({ userId: 'u1' })), async () => 0)).toBe(false);
  });
  it('a learner signed in here counts as registered', async () => {
    expect(await nobodyHere(store(null), async () => 1)).toBe(false);
  });
  it('a broken learners store still shows the note', async () => {
    expect(await nobodyHere(store(null), () => Promise.reject(new Error('x')))).toBe(true);
  });
});
