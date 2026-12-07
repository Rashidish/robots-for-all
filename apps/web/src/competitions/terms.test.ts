import { describe, expect, it } from 'vitest';
import { acceptShown, type EventTerms, needsTerms } from './terms';

const shown: EventTerms = {
  version: 2,
  body: 'Teams play fairly.',
  extra: 'Photos may be shared.',
  extra_version: 1,
  accepted: false
};

describe('event terms (EV-f part 3d)', () => {
  it('asks only when a version is published and not yet accepted', () => {
    expect(needsTerms(shown)).toBe(true);
    expect(needsTerms({ ...shown, accepted: true })).toBe(false);
    expect(needsTerms({ ...shown, version: null })).toBe(false);
    expect(needsTerms(null)).toBe(false);
    // An empty or odd reply never blocks a registration on the page (the server still checks).
    expect(needsTerms([] as unknown as EventTerms)).toBe(false);
  });

  it('accepts exactly the versions shown, and nothing when none are due', async () => {
    const calls: [string, unknown][] = [];
    const client = {
      rpc: <T>(fn: string, args?: Record<string, unknown>) => {
        calls.push([fn, args]);
        return Promise.resolve(null as T);
      }
    };
    await acceptShown(client, 'c1', shown);
    await acceptShown(client, 'c1', { ...shown, accepted: true });
    await acceptShown(client, 'c1', null);
    expect(calls).toEqual([['accept_event_terms', { p_id: 'c1', p_version: 2, p_extra: 1 }]]);
  });
});
