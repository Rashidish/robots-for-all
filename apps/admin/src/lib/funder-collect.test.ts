import { describe, expect, it } from 'vitest';
import {
  changedLines,
  findAmount,
  findDeadline,
  knownName,
  matchRules,
  pageText,
  parseFeed,
  patternName,
  type Plan,
  robotsAllows,
  mailItems,
  runCollectors,
  runInbox,
  safeUrl,
  shapeItem,
  USER_AGENT
} from './funder-collect';

const rules = {
  fit_tags: [
    { id: 'foundation_phase_coding', keywords: ['foundation phase', 'coding'] },
    { id: 'ai_digital_skills', keywords: ['ai', 'digital skills'] },
    { id: 'girls_stem', keywords: ['girls'] }
  ],
  kinds: { foundation_trust: ['foundation', 'trust'], government: ['department of', 'seta'] }
};
const TODAY = '2026-12-22';

describe('keyword rules (FR-14)', () => {
  it('matches whole words only, any case', () => {
    expect(matchRules('Coding clubs for the Foundation Phase', rules).tags).toEqual([
      'foundation_phase_coding'
    ]);
    // "ai" inside "said" or "maintain" is not a match.
    expect(matchRules('He said they maintain trails', rules).tags).toEqual([]);
    expect(matchRules('An AI club for girls', rules).tags).toEqual([
      'ai_digital_skills',
      'girls_stem'
    ]);
  });

  it('picks the kind with the most keyword hits', () => {
    expect(matchRules('The Hope Trust, a family foundation', rules).kind).toBe('foundation_trust');
    expect(matchRules('Department of Education with the ETDP SETA', rules).kind).toBe('government');
    expect(matchRules('Nothing here', rules).kind).toBeNull();
  });
});

describe('dates and amounts (FR-14)', () => {
  it('finds the deadline after a closing word, in the usual formats', () => {
    expect(findDeadline('Applications open now. Closing date 31 March', TODAY)).toBe('2027-03-31');
    expect(findDeadline('Deadline: 15 January 2027', TODAY)).toBe('2027-01-15');
    expect(findDeadline('Apply by March 3, 2027.', TODAY)).toBe('2027-03-03');
    expect(findDeadline('Submissions close on 2027-02-28', TODAY)).toBe('2027-02-28');
    expect(findDeadline('closes 05/04/2027', TODAY)).toBe('2027-04-05');
    expect(findDeadline('Closing date: 28th of February', TODAY)).toBe('2027-02-28');
  });

  it('ignores dates without a closing word, past dates and impossible ones', () => {
    expect(findDeadline('Founded 31 March 1999. Event on 4 May', TODAY)).toBeNull();
    expect(findDeadline('Deadline 1 June 2025', TODAY)).toBeNull();
    expect(findDeadline('Deadline 31 February 2027', TODAY)).toBeNull();
    expect(findDeadline('Deadline 10 Jan 2027, final deadline 31 March 2027', TODAY)).toBe(
      '2027-01-10'
    );
  });

  it('finds the biggest rand amount', () => {
    expect(findAmount('Grants of up to R 500 000 each')).toBe(500000);
    expect(findAmount('R500,000 or R1.5 million')).toBe(1500000);
    expect(findAmount('A total of R2,5 million')).toBe(2500000);
    expect(findAmount('R250k for kits, ZAR 80,000 for training')).toBe(250000);
    expect(findAmount('R2m')).toBe(2000000);
    expect(findAmount('Grade R learners and 30 schools')).toBeNull();
    expect(findAmount('Room 12, PR 500')).toBeNull();
  });
});

describe('names', () => {
  it('finds an organisation already in the register, longest name first', () => {
    const names = [
      { name: 'Hope', website: null },
      { name: 'Hope Trust', website: 'https://hope.example.org' },
      { name: 'Bright Futures Fund', website: null }
    ];
    expect(knownName('The Hope Trust opens its call', names)?.website).toBe(
      'https://hope.example.org'
    );
    expect(knownName('Nothing like it', names)).toBeNull();
  });

  it('spots a name shaped like a funder', () => {
    expect(patternName('News: the Ubuntu Education Trust funds coding clubs')).toBe(
      'Ubuntu Education Trust'
    );
    expect(patternName('The Department of Science and Innovation calls for proposals')).toBe(
      'Department of Science and Innovation'
    );
    expect(patternName('a plain sentence')).toBeNull();
  });
});

describe('reading feeds and pages', () => {
  it('reads RSS and Atom', () => {
    const rss = `<rss><channel><item><title><![CDATA[Coding grant &amp; more]]></title>
      <link>https://funder.example.org/call</link><guid>abc-1</guid>
      <description>&lt;p&gt;For the Foundation Phase&lt;/p&gt;</description>
      <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
    expect(parseFeed(rss)).toEqual([
      {
        id: 'abc-1',
        title: 'Coding grant & more',
        link: 'https://funder.example.org/call',
        text: 'For the Foundation Phase',
        published: '2026-12-21'
      }
    ]);
    const atom = `<feed><entry><title>Call</title><link rel="alternate" href="https://a.example.org/x"/>
      <id>urn:1</id><summary>Robotics kits</summary><updated>2026-12-20T08:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom)[0]).toMatchObject({
      id: 'urn:1',
      link: 'https://a.example.org/x',
      published: '2026-12-20'
    });
  });

  it('turns a page into lines and shows what changed', () => {
    const before = pageText(
      '<html><body><h1>Grants</h1><script>x()</script><p>Closed for now</p></body></html>'
    );
    expect(before).toBe('Grants\nClosed for now');
    const after = pageText(
      '<body><h1>Grants</h1><p>Open: coding, closing date 31 March</p></body>'
    );
    expect(changedLines(before, after)).toEqual(['Open: coding, closing date 31 March']);
    expect(changedLines(after, after)).toEqual([]);
  });

  it('follows robots rules: our group first, longest rule wins', () => {
    const robots = `User-agent: *\nDisallow: /\n\nUser-agent: RobotsForAllBot\nDisallow: /members/\nAllow: /members/open$`;
    expect(robotsAllows(robots, '/csi/')).toBe(true);
    expect(robotsAllows(robots, '/members/list')).toBe(false);
    expect(robotsAllows(robots, '/members/open')).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow: /private', '/csi')).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf', '/a/report.pdf')).toBe(false);
    expect(robotsAllows('', '/anything')).toBe(true);
  });

  it('only reads public https addresses', () => {
    expect(safeUrl('https://funder.example.org/csi')?.hostname).toBe('funder.example.org');
    for (const bad of [
      'http://funder.example.org',
      'https://user:pw@funder.example.org',
      'https://127.0.0.1/',
      'https://localhost/',
      'https://funder.example.org:8443/',
      'https://[::1]/',
      'not a url'
    ])
      expect(safeUrl(bad)).toBeNull();
  });
});

describe('a run (FR-11, FR-12, acceptance 1 and 2)', () => {
  const feed = (items: string) => `<rss><channel>${items}</channel></rss>`;
  const item = (id: string, title: string, text: string, date = 'Mon, 21 Dec 2026 10:00:00 GMT') =>
    `<item><title>${title}</title><link>https://news.example.org/${id}</link><guid>${id}</guid><description>${text}</description><pubDate>${date}</pubDate></item>`;

  const setup = (sources: Plan['sources'], bodies: Record<string, string | number>) => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const seen = new Set<string>();
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === 'fr_unseen') return (args.p_keys as string[]).filter((k) => !seen.has(k));
      return null;
    };
    const fetched: { url: string; init: RequestInit | undefined }[] = [];
    const fetcher = async (url: string, init?: RequestInit) => {
      fetched.push({ url, init });
      const b = bodies[url];
      if (typeof b === 'number') return new Response('', { status: b });
      if (b === undefined) return new Response('', { status: 404 });
      return new Response(b, { status: 200 });
    };
    const plan: Plan = { ...rules, sources, names: [], fit_tags: rules.fit_tags };
    return { calls, fetched, run: () => runCollectors(plan, rpc, fetcher, TODAY) };
  };

  it('a matched feed item becomes a card with its tag and deadline; others go to low match', async () => {
    const { calls, fetched, run } = setup(
      [
        {
          id: 'f1',
          kind: 'feed',
          url: 'https://news.example.org/feed',
          label: 'Grant news',
          funder_name: null,
          last_checked_at: '2026-12-01T00:00:00Z',
          last_text: null
        }
      ],
      {
        'https://news.example.org/feed': feed(
          item(
            '1',
            'Ubuntu Education Trust opens a call',
            'Coding in the Foundation Phase, closing date 31 March, up to R 500 000'
          ) + item('2', 'Sports day', 'A fun run for everyone')
        )
      }
    );
    const r = await run();
    expect(r).toMatchObject({ checked: 1, cards: 1, low: 1, problems: [] });
    const card = calls.find((c) => c.fn === 'fr_collect_card')?.args.p as Record<string, unknown>;
    expect(card).toMatchObject({
      collector_id: 'f1',
      name: 'Ubuntu Education Trust',
      website: null,
      url: 'https://news.example.org/1',
      fit_tags: ['foundation_phase_coding'],
      kind: 'foundation_trust',
      deadline: '2027-03-31',
      amount: 500000
    });
    expect(card.item_key).toMatch(/^[0-9a-f]{64}$/);
    expect(calls.find((c) => c.fn === 'fr_collect_low')?.args.p).toMatchObject({
      title: 'Sports day'
    });
    // robots.txt first, then the feed, always with our name and no credentials.
    expect(fetched.map((f) => f.url)).toEqual([
      'https://news.example.org/robots.txt',
      'https://news.example.org/feed'
    ]);
    expect(new Headers(fetched[1]?.init?.headers).get('user-agent')).toBe(USER_AGENT);
    expect(fetched[1]?.init?.credentials).toBe('omit');
  });

  it("a new feed's older items only count as seen", async () => {
    const { calls, run } = setup(
      [
        {
          id: 'f1',
          kind: 'feed',
          url: 'https://news.example.org/feed',
          label: 'News',
          funder_name: null,
          last_checked_at: null,
          last_text: null
        }
      ],
      {
        'https://news.example.org/feed': feed(
          item('old', 'Old coding grant', 'Coding', 'Mon, 01 Jun 2026 10:00:00 GMT')
        )
      }
    );
    expect(await run()).toMatchObject({ cards: 0, low: 0 });
    expect(calls.find((c) => c.fn === 'fr_mark_seen')?.args.p_keys).toHaveLength(1);
  });

  it('a watched page: first read stored, a change makes a card, no change makes none', async () => {
    const page = {
      id: 'p1',
      kind: 'page' as const,
      url: 'https://hope.example.org/csi/apply',
      label: 'Hope Trust: how to apply',
      funder_name: 'Hope Trust',
      last_checked_at: null as string | null,
      last_text: null as string | null
    };
    const html = '<body><h1>Apply</h1><p>Coding grants open, deadline 15 January 2027</p></body>';
    let s = setup([page], { 'https://hope.example.org/csi/apply': html });
    expect(await s.run()).toMatchObject({ cards: 0 });
    expect(s.calls.at(-1)).toMatchObject({
      fn: 'fr_collector_checked',
      args: {
        p_status: 'ok: first read stored',
        p_text: 'Apply\nCoding grants open, deadline 15 January 2027'
      }
    });

    page.last_checked_at = '2026-12-10T00:00:00Z';
    page.last_text = 'Apply\nClosed';
    s = setup([page], { 'https://hope.example.org/csi/apply': html });
    expect(await s.run()).toMatchObject({ cards: 1 });
    expect(s.calls.find((c) => c.fn === 'fr_collect_card')?.args.p).toMatchObject({
      name: 'Hope Trust',
      website: 'https://hope.example.org',
      excerpt: 'Coding grants open, deadline 15 January 2027',
      deadline: '2027-01-15'
    });

    page.last_text = 'Apply\nCoding grants open, deadline 15 January 2027';
    s = setup([page], { 'https://hope.example.org/csi/apply': html });
    expect(await s.run()).toMatchObject({ cards: 0, low: 0 });
    expect(s.calls.at(-1)?.args.p_status).toBe('ok: no change');
  });

  it('never reads what robots rules refuse or a login guards, and says so', async () => {
    const src = (id: string, url: string) => ({
      id,
      kind: 'page' as const,
      url,
      label: id,
      funder_name: 'X Trust',
      last_checked_at: null,
      last_text: null
    });
    const { fetched, run } = setup(
      [
        src('a', 'https://a.example.org/csi'),
        src('b', 'https://b.example.org/members'),
        src('c', 'http://c.example.org/')
      ],
      {
        'https://a.example.org/robots.txt': 'User-agent: *\nDisallow: /csi',
        'https://b.example.org/members': 401
      }
    );
    const r = await run();
    expect(r.problems.map((p) => p.status)).toEqual([
      'robots rules ask us not to read it',
      'needs a login or refused: not read',
      'not a public https address'
    ]);
    expect(fetched.map((f) => f.url)).not.toContain('https://a.example.org/csi');
    expect(fetched.map((f) => f.url).some((u) => u.startsWith('http://'))).toBe(false);
  });

  it('shapes a funder feed item with the funder named', () => {
    const r = shapeItem(
      { title: 'New call', text: 'AI clubs', url: 'https://hope.example.org/news/1' },
      {
        kind: 'feed',
        url: 'https://hope.example.org/feed',
        label: 'Hope news',
        funder_name: 'Hope Trust'
      },
      { ...rules, names: [] },
      TODAY
    );
    expect(r).toMatchObject({
      card: { name: 'Hope Trust', fit_tags: ['ai_digital_skills'], deadline: null, amount: null }
    });
  });
});

describe('the funding inbox (FR-13)', () => {
  const html =
    '<html><head><style>h2{}</style></head><body><p><a href="https://hope.example.org/view-online">View in browser</a></p>' +
    '<h2>Coding grants for the Foundation Phase</h2><p>Closing date 31 March 2027. Up to R 500 000. <a href="https://hope.example.org/grants?a=1&amp;b=2">Apply</a></p>' +
    '<h2>Our new office</h2><p>We moved.</p>' +
    '<p><a href="https://hope.example.org/unsubscribe">Unsubscribe</a></p></body></html>';

  it("splits a newsletter into items at its headings, with each item's own link", () => {
    expect(mailItems({ subject: 'News', body_type: 'html', body: html })).toEqual([
      {
        title: 'Coding grants for the Foundation Phase',
        text: 'Closing date 31 March 2027. Up to R 500 000. Apply',
        link: 'https://hope.example.org/grants?a=1&b=2'
      },
      { title: 'Our new office', text: 'We moved.\nUnsubscribe', link: null }
    ]);
    expect(
      mailItems({
        subject: 'News',
        body_type: 'text',
        body: 'Girls in STEM https://x.example.org/a'
      })
    ).toEqual([
      {
        title: 'News',
        text: 'Girls in STEM https://x.example.org/a',
        link: 'https://x.example.org/a'
      }
    ]);
  });

  it('makes cards and low matches seen once, then marks the mail taken', async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      calls.push([fn, args]);
      if (fn === 'fr_unseen') return args.p_keys;
      return null;
    };
    const mail = {
      id: 'm1',
      sender_domain: 'hope.example.org',
      subject: 'News',
      body_type: 'html' as const,
      body: html,
      collector: {
        id: 'c1',
        url: 'https://hope.example.org',
        label: 'Hope newsletter',
        funder_name: 'Hope Trust'
      }
    };
    const r = await runInbox([mail], { ...rules, names: [] }, rpc, TODAY);
    expect([r.checked, r.cards, r.low]).toEqual([1, 1, 1]);
    const card = calls.find((c) => c[0] === 'fr_collect_card')?.[1].p as Record<string, unknown>;
    expect(card).toMatchObject({
      name: 'Hope Trust',
      website: 'https://hope.example.org',
      collector_id: 'c1',
      deadline: '2027-03-31',
      amount: 500000,
      url: 'https://hope.example.org/grants?a=1&b=2'
    });
    const low = calls.find((c) => c[0] === 'fr_collect_low')?.[1].p as Record<string, unknown>;
    expect(low.url).toBe('https://hope.example.org');
    expect(calls.at(-1)).toEqual([
      'fr_inbox_taken',
      { p_id: 'm1', p_status: 'ok: 2 items, 1 to check' }
    ]);

    // Seen before: nothing again, and a failure leaves the mail waiting.
    const again: string[] = [];
    await runInbox(
      [mail],
      { ...rules, names: [] },
      async (fn) => {
        again.push(fn);
        return fn === 'fr_unseen' ? [] : null;
      },
      TODAY
    );
    expect(again).toEqual(['fr_unseen', 'fr_inbox_taken']);
    const failed = await runInbox(
      [mail],
      { ...rules, names: [] },
      async () => {
        throw new Error('down');
      },
      TODAY
    );
    expect(failed.problems).toHaveLength(1);
  });
});
