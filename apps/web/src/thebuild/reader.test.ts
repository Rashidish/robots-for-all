import { describe, expect, it } from 'vitest';
import { SAMPLE, SPECIAL_SAMPLE } from '../../../../packages/thebuild/src/sample';
import {
  collect,
  collected,
  comingSlots,
  edition,
  fetchNames,
  isCollected,
  issueHref,
  loadIssue,
  monthFromAddress,
  namesLearners,
  specialFromAddress,
  viewOf,
  views,
  withNames
} from './reader';

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
}

function cacheStorage() {
  const kept = new Map<string, string>();
  const store = {
    put: async (url: string, res: Response) => void kept.set(url, await res.text()),
    match: async (url: string) => {
      const body = kept.get(url);
      return body === undefined ? undefined : new Response(body);
    }
  };
  return { kept, caches: { open: async () => store } as unknown as CacheStorage };
}

describe('The Build reader', () => {
  it('tells a special edition (4 pages) from a monthly issue (8)', () => {
    expect(edition(SAMPLE)).toMatchObject({ monthly: SAMPLE, special: null, pages: 8 });
    const sp = edition(SPECIAL_SAMPLE);
    expect(sp.special).toBe(SPECIAL_SAMPLE);
    expect(sp.pages).toBe(4);
    expect(sp.monthly.cover.line).toBe('');
  });

  it('reads the month and special edition from the address', () => {
    expect(monthFromAddress('/build/2027-02/learners/')).toBe('2027-02');
    expect(monthFromAddress('/zu/build/2027-02/learners/')).toBe('2027-02');
    expect(monthFromAddress('/build/2027-02-s1/learners/')).toBe('2027-02');
    expect(specialFromAddress('/build/2027-02-s1/learners/')).toBe(1);
    expect(specialFromAddress('/build/2027-02/learners/')).toBe(0);
    expect(specialFromAddress('/build-issue/', '?month=2027-02&special=2')).toBe(2);
    expect(specialFromAddress('/build-issue/', '?special=x')).toBe(0);
    expect(monthFromAddress('/build-issue/', '?month=2027-03')).toBe('2027-03');
    expect(monthFromAddress('/build/2027-13/learners/')).toBeNull();
    expect(monthFromAddress('/build/')).toBeNull();
    expect(issueHref('', '2027-02')).toBe('/build/2027-02/learners/');
    expect(issueHref('/zu', '2027-02', 1)).toBe('/zu/build/2027-02-s1/learners/');
  });

  it('shows one page on a phone and the booklet spreads on a wider screen', () => {
    expect(views(8, false)).toEqual([[1], [2], [3], [4], [5], [6], [7], [8]]);
    expect(views(8, true)).toEqual([[1], [2, 3], [4, 5], [6, 7], [8]]);
    expect(views(4, true)).toEqual([[1], [2, 3], [4]]);
    expect(viewOf(views(8, true), 5)).toBe(2);
    expect(viewOf(views(8, false), 5)).toBe(4);
  });

  it('collects the issues opened on this device, newest first, once each', () => {
    const store = memory();
    collect(store, '2027-02');
    collect(store, '2027-03');
    collect(store, '2027-02');
    collect(store, '2027-02', 1);
    expect(collected(store)).toEqual(['2027-03', '2027-02-s1', '2027-02']);
    expect(isCollected(store, '2027-02', 1)).toBe(true);
    expect(isCollected(store, '2027-04')).toBe(false);
    expect(collected(null)).toEqual([]);
    store.setItem('rfa-build-collected', 'not json');
    expect(collected(store)).toEqual([]);
  });

  it('leaves a slot for each month still to come this year', () => {
    const today = new Date('2027-03-10T00:00:00Z');
    expect(comingSlots('2027-03', today)).toBe(9);
    expect(comingSlots(undefined, today)).toBe(10);
    expect(comingSlots('2027-12', today)).toBe(0);
  });

  it('keeps an issue once opened and reads it back with no signal', async () => {
    const { kept, caches } = cacheStorage();
    const issue = {
      month: '2027-02',
      special: 0,
      number: 1,
      lang: 'en',
      learners: {},
      pictures: {}
    };
    const online = (async () =>
      new Response(JSON.stringify(issue), { status: 200 })) as unknown as typeof fetch;
    const first = await loadIssue(online, 't', '2027-02', 0, 'en', caches);
    expect(first).toEqual({ issue, offline: false });
    expect([...kept.keys()]).toEqual(['/build/2027-02/learners/issue.en.json']);

    const down = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await loadIssue(down, 't', '2027-02', 0, 'en', caches)).toEqual({
      issue,
      offline: true
    });
    // Signed out on this phone now: the kept copy still reads.
    expect((await loadIssue(down, null, '2027-02', 0, 'en', caches)).issue).toEqual(issue);
    expect((await loadIssue(down, 't', '2027-03', 0, 'en', caches)).issue).toBeNull();
  });

  it('says when the reader may not read The Build', async () => {
    const refused = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
    expect(await loadIssue(refused, 't', '2027-02', 0, 'en', null)).toEqual({
      issue: null,
      offline: false,
      forbidden: true
    });
  });
});

describe('first names in an issue (TB-f2)', () => {
  const A = '66666666-6666-4666-8666-666666666666';
  const B = '77777777-7777-4777-8777-777777777777';
  const issue = {
    month: '2027-02',
    special: 0,
    number: 2,
    lang: 'en',
    learners: {
      ...SAMPLE,
      did: {
        ...SAMPLE.did,
        items: SAMPLE.did.items.map((d, i) => (i === 0 ? { ...d, learners: [A, B] } : d))
      }
    },
    pictures: {}
  };

  it('adds only the opened names to a copy, never to the issue itself', () => {
    expect(namesLearners(issue)).toBe(true);
    expect(namesLearners({ ...issue, learners: SAMPLE })).toBe(false);
    const named = withNames(issue, { [A]: 'Thandi' });
    expect(edition(named.learners).monthly.did.items[0]?.names).toEqual(['Thandi']);
    expect(edition(named.learners).monthly.did.items[1]?.names).toBeUndefined();
    expect(edition(issue.learners).monthly.did.items[0]?.names).toBeUndefined();
    expect(withNames({ ...issue, learners: SPECIAL_SAMPLE }, { [A]: 'Thandi' }).learners).toBe(
      SPECIAL_SAMPLE
    );
  });

  it('asks the certificate service, and gives nothing on any failure', async () => {
    let asked: RequestInit | undefined;
    const ok = (async (_url: string, init?: RequestInit) => {
      asked = init;
      return Response.json({ names: { [A]: 'Thandi', [B]: 7 } });
    }) as unknown as typeof fetch;
    expect(await fetchNames(ok, 'tok', issue)).toEqual({ [A]: 'Thandi' });
    expect(asked?.cache).toBe('no-store');
    expect(JSON.parse(String(asked?.body))).toEqual({ month: '2027-02', special: 0, lang: 'en' });
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    expect(await fetchNames(down, 'tok', issue)).toEqual({});
    const offline = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchNames(offline, 'tok', issue)).toEqual({});
  });
});
