// Funders register FR-c (migration 0378): templates merged by simple fields, and re-checks read
// politely, flagged by the database when a page dies or changes.
import { describe, expect, it } from 'vitest';
import { runRechecks } from './funder-collect';
import { mergeTemplate } from './funders';

describe('mergeTemplate (FR-24)', () => {
  it('fills fields, says when a count is too small and marks what is missing', () => {
    const r = mergeTemplate(
      'To {{organisation}}: {{ learners_enrolled }} learners, {{badges_awarded}} badges. {{budget}}',
      {
        organisation: 'Hope Trust',
        learners_enrolled: 12345,
        badges_awarded: null,
        budget: ''
      }
    );
    expect(r.text).toMatch(
      /^To Hope Trust: 12\s345 learners, \(too few to show\) badges\. \[budget\]$/
    );
    expect(r.missing).toEqual(['budget']);
    expect(mergeTemplate('{{nothing}} {{Not A Field}}', {}).text).toBe('[nothing] {{Not A Field}}');
  });
});

describe('runRechecks (FR-20)', () => {
  const page = (body: string, status = 200) => new Response(body, { status });

  it('hashes readable pages, flags unreadable ones and keeps to robots rules', async () => {
    const calls: { p_id: unknown; p_status: unknown; p_hash: unknown }[] = [];
    const fetcher = async (url: string) => {
      if (url.endsWith('/robots.txt'))
        return url.includes('closed') ? page('User-agent: *\nDisallow: /') : page('', 404);
      if (url.includes('gone')) return page('', 404);
      return page('<html><body><p>How to apply</p></body></html>');
    };
    const r = await runRechecks(
      [
        { id: 'a', url: 'https://ok.example.org/apply', name: 'A' },
        { id: 'b', url: 'https://ok.example.org/gone', name: 'B' },
        { id: 'c', url: 'https://closed.example.org/x', name: 'C' },
        { id: 'd', url: 'http://10.0.0.1/x', name: 'D' }
      ],
      async (_fn, args) => {
        calls.push(args as (typeof calls)[number]);
        return args.p_status === 'ok' ? null : 'dead';
      },
      fetcher
    );
    expect(r).toEqual({ checked: 4, flagged: 3 });
    expect(calls[0]?.p_status).toBe('ok');
    expect(calls[0]?.p_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(calls.slice(1).map((c) => [c.p_status, c.p_hash])).toEqual([
      ['could not read it (404)', null],
      ['robots rules ask us not to read it', null],
      ['not a public https address', null]
    ]);
  });
});
