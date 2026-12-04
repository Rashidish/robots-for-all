import { describe, expect, it } from 'vitest';
import { logoDataUrl, prizeArgs, sponsorArgs } from './sponsors';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const svg = (s: string) => new TextEncoder().encode(s);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe('sponsor logos', () => {
  it('takes a small PNG or a plain SVG', () => {
    expect(logoDataUrl(PNG, 'image/png')).toEqual({ url: 'data:image/png;base64,iVBORwECAw==' });
    expect(
      logoDataUrl(svg('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'), 'image/svg+xml')
    ).toHaveProperty('url');
  });

  it.each([
    ['empty', new Uint8Array(), 'image/png', /Choose/],
    ['too big', new Uint8Array(30_001).fill(0x89), 'image/png', /too big/],
    ['a JPEG', PNG, 'image/jpeg', /PNG or SVG/],
    ['a fake PNG', svg('GIF89a'), 'image/png', /PNG or SVG/],
    [
      'an SVG with a script',
      svg('<svg><script>alert(1)</script></svg>'),
      'image/svg+xml',
      /scripts/
    ],
    ['an SVG with onload', svg('<svg onload="x()"></svg>'), 'image/svg+xml', /scripts/],
    [
      'an SVG with an outside picture',
      svg('<svg><image href="https://t.example/p.png"/></svg>'),
      'image/svg+xml',
      /outside/
    ],
    ['not an SVG', svg('hello'), 'image/svg+xml', /no picture/]
  ])('refuses %s', (_name, bytes, type, problem) => {
    const r = logoDataUrl(bytes, type);
    expect('problem' in r && r.problem).toMatch(problem);
  });
});

describe('sponsor form', () => {
  const ok = {
    name: 'Acme Tools',
    message: 'Proud to back young builders',
    link: 'https://Example.org/robots',
    rules: 'on'
  };
  it('builds save_sponsor arguments, keeping the old logo unless replaced or removed', () => {
    expect(sponsorArgs(form(ok), null, 'data:image/png;base64,AA==')).toEqual({
      args: {
        p_id: null,
        p_name: 'Acme Tools',
        p_message: 'Proud to back young builders',
        p_link: 'https://example.org/robots',
        p_logo: 'data:image/png;base64,AA==',
        p_rules_checked: true
      }
    });
    const removed = sponsorArgs(
      form({ ...ok, remove_logo: 'on' }),
      null,
      'data:image/png;base64,AA=='
    );
    expect('args' in removed && removed.args.p_logo).toBeNull();
  });

  it('needs the rules confirmed, a name and an https link', () => {
    const r = sponsorArgs(
      form({ name: 'A', link: 'http://x.org' }),
      { problem: 'Bad logo.' },
      null
    );
    expect(r).toEqual({
      problems: [
        'A name of 2 to 80 characters.',
        'The link must start with https:// and be a web address.',
        'Confirm the sponsor keeps the sponsor rules.',
        'Bad logo.'
      ]
    });
  });
});

describe('prize form', () => {
  const comp = '11111111-1111-4111-8111-111111111111';
  it('a place or an award', () => {
    expect(
      prizeArgs(
        form({
          competition: comp,
          for: 'place-1',
          what: 'Robot kit',
          value: '100_to_500',
          provided_by: 'Acme'
        })
      )
    ).toEqual({
      args: {
        p_id: null,
        p_competition: comp,
        p_place: 1,
        p_award: null,
        p_what: 'Robot kit',
        p_value: '100_to_500',
        p_provided_by: 'Acme'
      }
    });
    const a = prizeArgs(
      form({
        competition: comp,
        for: `award-${comp}`,
        what: 'Books',
        value: 'under_100',
        provided_by: 'PTA'
      })
    );
    expect('args' in a && a.args.p_award).toBe(comp);
  });

  it('refuses a missing target, value and provider', () => {
    expect(prizeArgs(form({ competition: comp, what: 'x' }))).toEqual({
      problems: [
        'Choose a place or an award.',
        'Say what the prize is (2 to 120 characters).',
        'Choose a value band.',
        'Say who provides it.'
      ]
    });
  });
});
