// Open designs OD-7, OD-22 and acceptance 5: a withdrawn design shows as withdrawn on the public
// register; drafts and designs in review never show there.
import { describe, expect, it } from 'vitest';
import { clashingIds, registerRows } from './register';
import type { OpenDesign } from './schema';

const design = (id: string, status: OpenDesign['status'], title = id) =>
  ({
    id,
    title,
    status,
    source: {
      title: `Original ${id}`,
      maker: 'A Maker',
      url: 'https://example.org/x',
      licence: 'CC BY-NC-SA 4.0',
      licence_evidence: 'Stated on the design page.',
      checked_on: '2026-12-25',
      permission: null,
      changes: 'Our micro:bit and a 3 V battery box.'
    }
  }) as unknown as OpenDesign;

describe('the public register (OD-22)', () => {
  it('lists published and withdrawn designs only, withdrawn ones with why', () => {
    const rows = registerRows(
      [
        design('p1-a-01', 'published', 'A'),
        design('p1-b-01', 'draft', 'B'),
        design('p1-c-01', 'published', 'C')
      ],
      {
        items: [
          {
            type: 'open_design',
            id: 'p1-c-01',
            reason: 'The maker asked us to take it down.',
            since: '2026-12-26'
          }
        ]
      }
    );
    expect(rows.map((r) => [r.id, r.withdrawn?.reason ?? null])).toEqual([
      ['p1-a-01', null],
      ['p1-c-01', 'The maker asked us to take it down.']
    ]);
    expect(rows[0]).toMatchObject({
      maker: 'A Maker',
      licence: 'CC BY-NC-SA 4.0',
      checkedOn: '2026-12-25'
    });
  });

  it('ignores withdrawn items of other kinds with the same id', () => {
    const rows = registerRows([design('p1-a-01', 'published')], {
      items: [
        { type: 'lesson', id: 'p1-a-01', reason: 'Our own lesson withdrawn.', since: '2026-12-26' }
      ]
    });
    expect(rows[0]?.withdrawn).toBeNull();
  });

  it('finds open design ids that clash with our own lessons', () => {
    expect(clashingIds(['p1-a-01', 'p1-crank-01'], ['p1-crank-01'])).toEqual(['p1-crank-01']);
  });
});
