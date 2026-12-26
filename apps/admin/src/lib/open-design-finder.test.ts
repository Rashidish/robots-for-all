// Open designs OD-b1 (OD-15 to OD-18, acceptance 4 and 6): the finder's checks and one run.
import { describe, expect, it } from 'vitest';
import {
  licenceFromPage,
  makerFrom,
  normaliseUrl,
  onTopic,
  rank,
  recheckProblem,
  runFinder
} from './open-design-finder';

const TODAY = '2026-12-26';
const cc = (code: string, v = '4.0') =>
  `<a rel="license" href="https://creativecommons.org/licenses/${code}/${v}/">licence</a>`;

describe('the licence check (OD-3, OD-17)', () => {
  it('takes one licence we may adapt, with the link as evidence', () => {
    const r = licenceFromPage(`<p>A robot</p>${cc('by-nc-sa')}`, TODAY);
    expect(r).toEqual({
      licence: 'CC BY-NC-SA 4.0',
      evidence: expect.stringContaining('https://creativecommons.org/licenses/by-nc-sa/4.0/')
    });
    expect(licenceFromPage(cc('by', '3.0'), TODAY)).toMatchObject({ licence: 'CC BY 3.0' });
  });
  it('refuses NoDerivatives, CC0, no licence, all rights reserved and two licences', () => {
    expect(licenceFromPage(cc('by-nd'), TODAY)).toEqual({ refused: 'not_allowed' });
    expect(licenceFromPage(cc('by-nc-nd'), TODAY)).toEqual({ refused: 'not_allowed' });
    expect(
      licenceFromPage('<a href="https://creativecommons.org/publicdomain/zero/1.0/">0</a>', TODAY)
    ).toEqual({ refused: 'not_allowed' });
    expect(licenceFromPage('<p>MIT licence</p>', TODAY)).toEqual({ refused: 'none' });
    expect(licenceFromPage('<p>© 2026 All rights reserved</p>', TODAY)).toEqual({
      refused: 'none'
    });
    expect(licenceFromPage(cc('by') + cc('by-sa'), TODAY)).toEqual({ refused: 'unclear' });
    expect(licenceFromPage(cc('by') + cc('by-nd'), TODAY)).toEqual({ refused: 'unclear' });
  });
});

describe('links, topic, rank and maker', () => {
  it('normalises links as the register compares them', () => {
    expect(normaliseUrl('https://www.Example.org/arm/?ref=feed#top')).toBe(
      'https://example.org/arm'
    );
    expect(normaliseUrl('http://example.org/arm')).toBeNull();
  });
  it('keeps robots, mechanisms and maker projects, never judging material or cost', () => {
    expect(onTopic('A cardboard crank automaton')).toBe(true);
    expect(onTopic('A laser-cut plywood robot with an Arduino and a 12 V supply')).toBe(true);
    expect(onTopic('Chocolate cake recipe')).toBe(false);
  });
  it('ranks cardboard, our boards and low cost first', () => {
    expect(rank('Cardboard robot arm with a micro:bit, low cost')).toBeGreaterThan(
      rank('Aluminium robot arm with an Arduino')
    );
  });
  it('takes the maker from the page, else the site', () => {
    expect(makerFrom('<meta name="author" content="Ada Maker">', 'https://example.org/a')).toBe(
      'Ada Maker'
    );
    expect(makerFrom('<p></p>', 'https://www.example.org/a')).toBe('Maker on example.org');
  });
});

describe('a finder run (acceptance 4)', () => {
  const feed = (items: { title: string; link: string; text?: string }[]) =>
    `<rss><channel>${items
      .map(
        (i) =>
          `<item><title>${i.title}</title><link>${i.link}</link><description>${i.text ?? ''}</description></item>`
      )
      .join('')}</channel></rss>`;

  it('saves no candidate with a disallowed licence and no duplicate, best ranked first', async () => {
    const pages: Record<string, string> = {
      'https://designs.example.org/robots.txt': '',
      'https://designs.example.org/feed.xml': feed([
        {
          title: 'Cardboard crank robot',
          link: 'https://designs.example.org/a',
          text: 'micro:bit'
        },
        { title: 'Robot with no derivatives', link: 'https://designs.example.org/nd' },
        { title: 'Robot in the library', link: 'https://designs.example.org/lib' },
        { title: 'Robot in the register', link: 'https://designs.example.org/reg' },
        { title: 'Robot again', link: 'https://www.designs.example.org/a/?x=1' },
        { title: 'Plywood robot gripper', link: 'https://designs.example.org/b' },
        { title: 'Cake recipe', link: 'https://designs.example.org/cake' }
      ]),
      'https://designs.example.org/a': `<meta name="author" content="Ada">${cc('by-nc-sa')}`,
      'https://designs.example.org/nd': cc('by-nd'),
      'https://designs.example.org/b': cc('by')
    };
    const fetcher = (url: string) =>
      Promise.resolve(
        url in pages ? new Response(pages[url], { status: 200 }) : new Response('', { status: 404 })
      );
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const rpc = (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === 'od_finder_known') return Promise.resolve(['https://designs.example.org/reg']);
      if (fn === 'od_finder_save') return Promise.resolve('saved');
      return Promise.resolve(null);
    };
    const r = await runFinder(
      {
        run: 'run-1',
        sources: [
          { id: 's1', label: 'Designs', url: 'https://designs.example.org/feed.xml', keywords: [] }
        ],
        library: ['https://designs.example.org/lib'],
        pagesPerRun: 60
      },
      rpc,
      fetcher,
      TODAY
    );
    const saved = calls.filter((c) => c.fn === 'od_finder_save').map((c) => c.args);
    expect(saved.map((s) => s['p_url'])).toEqual([
      'https://designs.example.org/a',
      'https://designs.example.org/b'
    ]);
    expect(saved[0]).toMatchObject({ p_licence: 'CC BY-NC-SA 4.0', p_maker: 'Ada' });
    expect(r).toMatchObject({ saved: 2, noLicence: 1, duplicates: 3, offTopic: 1 });
    expect(calls.at(-1)?.fn).toBe('od_finder_finish');
  });

  it('keeps robots rules and the page cap', async () => {
    const fetcher = (url: string) =>
      Promise.resolve(
        new Response(
          url.endsWith('robots.txt')
            ? 'User-agent: *\nDisallow: /'
            : feed([{ title: 'Robot', link: 'https://x.example.org/a' }]),
          { status: 200 }
        )
      );
    const calls: string[] = [];
    const rpc = (fn: string) => {
      calls.push(fn);
      return Promise.resolve(fn === 'od_finder_known' ? [] : null);
    };
    const r = await runFinder(
      {
        run: 'r',
        sources: [{ id: 's', label: 'X', url: 'https://x.example.org/feed', keywords: [] }],
        library: [],
        pagesPerRun: 0
      },
      rpc,
      fetcher,
      TODAY
    );
    expect(r.problems).toEqual([{ label: 'X', status: 'robots rules ask us not to read it' }]);
    expect(calls).not.toContain('od_finder_save');
  });
});

describe('the recheck (OD-20)', () => {
  const d = { lesson: 'p1-arm-01', url: 'https://designs.example.org/arm', licence: 'CC BY 4.0' };
  const ok = (body: string) => ({ status: 200, body });

  it('says nothing when the page still links the same licence', () => {
    expect(recheckProblem(d, ok(cc('by')), TODAY)).toBeNull();
  });

  it('flags a page that is gone, has no licence or shows another one', () => {
    expect(recheckProblem(d, { status: 404, body: '' }, TODAY)?.problem).toBe('gone');
    expect(recheckProblem(d, null, TODAY)?.problem).toBe('gone');
    expect(recheckProblem(d, ok('<p>Robot</p>'), TODAY)?.problem).toBe('no_licence');
    expect(recheckProblem(d, ok(cc('by-nd')), TODAY)?.problem).toBe('no_licence');
    expect(recheckProblem(d, ok(cc('by-nc')), TODAY)).toMatchObject({
      problem: 'licence_changed',
      now: 'CC BY-NC 4.0'
    });
  });

  it('checks a permission design only for being up', () => {
    const p = { ...d, licence: null };
    expect(recheckProblem(p, ok('<p>All rights reserved</p>'), TODAY)).toBeNull();
    expect(recheckProblem(p, { status: 410, body: '' }, TODAY)?.problem).toBe('gone');
  });

  it('rechecks every library item in a run and flags changes for a person', async () => {
    const pages: Record<string, string> = {
      'https://designs.example.org/robots.txt': '',
      'https://designs.example.org/feed.xml': '<rss><channel></channel></rss>',
      'https://designs.example.org/same': cc('by-sa'),
      'https://designs.example.org/changed': cc('by-nc')
    };
    const fetcher = (url: string) =>
      Promise.resolve(
        url in pages ? new Response(pages[url], { status: 200 }) : new Response('', { status: 404 })
      );
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const rpc = (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return Promise.resolve(fn === 'od_finder_known' ? [] : null);
    };
    const r = await runFinder(
      {
        run: 'run-2',
        sources: [],
        library: [],
        pagesPerRun: 0,
        designs: [
          {
            lesson: 'p1-same-01',
            url: 'https://designs.example.org/same',
            licence: 'CC BY-SA 4.0'
          },
          {
            lesson: 'p1-changed-01',
            url: 'https://designs.example.org/changed',
            licence: 'CC BY 4.0'
          },
          { lesson: 'p1-gone-01', url: 'https://designs.example.org/gone', licence: 'CC BY 4.0' }
        ]
      },
      rpc,
      fetcher,
      TODAY
    );
    expect(r).toMatchObject({ rechecked: 3, flagged: 2 });
    const flags = calls.filter((c) => c.fn === 'od_recheck_flag').map((c) => c.args);
    expect(flags.map((f) => [f['p_lesson'], f['p_problem']])).toEqual([
      ['p1-changed-01', 'licence_changed'],
      ['p1-gone-01', 'gone']
    ]);
    expect(calls.find((c) => c.fn === 'od_recheck_done')?.args).toMatchObject({ p_checked: 3 });
    expect(calls.at(-1)?.fn).toBe('od_finder_finish');
  });
});
