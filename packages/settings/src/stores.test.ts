import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogueProblems } from './parts';
import { buyLinkProblem, storesProblems, visibleStores, type Store } from './stores';

const shop = (over: Partial<Store> = {}): Store => ({
  id: 'pna',
  name: 'PNA',
  url: 'https://www.pna.co.za/',
  kind: 'general',
  checked: '2026-12-02',
  ai_generated: true,
  reviewed_by: null,
  ...over
});
const stores = new Map([['pna', shop()]]);
const link = (url: string, store = 'pna') => ({ store, url, checked: '2026-12-02' });

describe('shops list', () => {
  it('accepts the shops list in the repo, and every buy link in the catalogue', () => {
    const read = (f: string) =>
      JSON.parse(readFileSync(new URL(`../../../content/parts/${f}`, import.meta.url), 'utf8'));
    const r = storesProblems(read('stores.json'), '2026-12-02');
    expect(r.problems).toEqual([]);
    const cat = read('catalogue.json') as { parts: { machine?: string; electronic?: string }[] };
    const machines = new Set(cat.parts.flatMap((p) => (p.machine ? [p.machine] : [])));
    const electronics = new Set(cat.parts.flatMap((p) => (p.electronic ? [p.electronic] : [])));
    const { problems } = catalogueProblems(cat, '2026-12-02', {
      machines,
      electronics,
      stores: new Map(r.stores.map((s) => [s.id, s]))
    });
    expect(problems).toEqual([]);
  });

  it('refuses twice-listed shops, plain http and future dates', () => {
    const { problems } = storesProblems(
      {
        stores: [shop(), shop(), shop({ id: 'x', url: 'http://x.co.za/', checked: '2099-01-01' })]
      },
      '2026-12-02'
    );
    expect(problems.join('\n')).toMatch(/listed twice/);
    expect(problems.join('\n')).toMatch(/https/);
    expect(problems.join('\n')).toMatch(/future/);
  });

  it('checks buy links: known shop, https, the shop’s own site, no tracking codes', () => {
    expect(buyLinkProblem(link('https://www.pna.co.za/glue'), stores)).toBeNull();
    expect(buyLinkProblem(link('https://pna.co.za/glue?colour=red'), stores)).toBeNull();
    expect(buyLinkProblem(link('https://www.pna.co.za/', 'nope'), stores)).toMatch(/not in/);
    expect(buyLinkProblem(link('http://www.pna.co.za/'), stores)).toMatch(/https/);
    expect(buyLinkProblem(link('https://evil.example/'), stores)).toMatch(/not on PNA/);
    expect(buyLinkProblem(link('https://www.pna.co.za/?utm_source=rfa'), stores)).toMatch(
      /tracking/
    );
    expect(buyLinkProblem(link('https://www.pna.co.za/?ref=rfa'), stores)).toMatch(/referral/);
  });

  it('fails the catalogue on a link to an unknown shop or two links to one shop', () => {
    const part = {
      id: 'glue-stick',
      zar: [15, 30],
      checked: '2026-12-02',
      per: 'group',
      kind: 'consumable',
      source: 'PNA',
      buy: [link('https://www.pna.co.za/a'), link('https://www.pna.co.za/b')]
    };
    const none = new Set<string>();
    const twice = catalogueProblems({ parts: [part] }, '2026-12-02', {
      machines: none,
      electronics: none,
      stores
    }).problems;
    expect(twice).toContain('part "glue-stick": buy: one link per shop');
    const unknown = catalogueProblems({ parts: [part] }, '2026-12-02', {
      machines: none,
      electronics: none
    }).problems;
    expect(unknown.join('\n')).toMatch(/not in content\/parts\/stores.json/);
  });

  it('shows only checked shops on the live site, our own shop first', () => {
    const list = [
      shop({ id: 'a', name: 'Zed', reviewed_by: 'shop manager' }),
      shop({ id: 'b', name: 'Robots For All shop', kind: 'robots-for-all', reviewed_by: 'owner' }),
      shop({ id: 'c', name: 'Draft' })
    ];
    expect(visibleStores(list, false).map((s) => s.id)).toEqual(['b', 'a']);
    expect(visibleStores(list, true).map((s) => s.id)).toEqual(['b', 'c', 'a']);
  });
});
