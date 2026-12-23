import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildImpact, impactProblems, impactText, type ImpactSnapshot } from './impact';

const snap = (over: Partial<ImpactSnapshot> = {}): ImpactSnapshot => ({
  taken: '2026-12-03',
  from: '2026-10-01',
  to: '2026-12-31',
  min_group: 10,
  tables: [
    {
      measure: 'prints',
      split: null,
      from: '2026-10-01',
      to: '2026-12-31',
      rows: [{ key: null, value: 1200 }]
    },
    {
      measure: 'learners_enrolled',
      split: 'province',
      from: '2026-10-01',
      to: '2026-12-31',
      rows: [
        { key: 'Gauteng', value: 340 },
        { key: 'Limpopo', value: null },
        { key: null, value: 12 }
      ]
    }
  ],
  ...over
});

describe('the impact page snapshot (IR-6)', () => {
  it('the file in the repo is valid', () => {
    const raw: unknown = JSON.parse(readFileSync('content/site/impact.json', 'utf8'));
    expect(() => buildImpact(raw)).not.toThrow();
  });

  it('the sample report for evaluation passes (AP-b6b) is valid and has a figure', () => {
    const raw: unknown = JSON.parse(readFileSync('content/site/impact-sample.json', 'utf8'));
    const file = buildImpact(raw);
    expect(file.snapshot?.tables.length).toBeGreaterThan(0);
    // A hidden group, so the sample shows the small-group rule too.
    expect(file.snapshot?.tables.some((t) => t.rows.some((r) => r.value === null))).toBe(true);
  });

  it('accepts a good snapshot and writes it back the same', () => {
    const file = buildImpact({ snapshot: snap() });
    expect(buildImpact(JSON.parse(impactText(file)))).toEqual(file);
  });

  it('never shows a number under the minimum group size', () => {
    const s = snap();
    const row = s.tables[1]?.rows[0];
    if (row) row.value = 9;
    expect(impactProblems(s)).toEqual([
      'learners_enrolled by province: 9 is under the minimum group size (10)'
    ]);
    expect(() => buildImpact({ snapshot: snap({ min_group: 5 }) })).toThrow();
  });

  it('refuses splits and values without words, lessons and user types', () => {
    const bad = snap({
      tables: [
        {
          measure: 'prints',
          split: 'province',
          from: '2026-10-01',
          to: '2026-12-31',
          rows: [{ key: 'Atlantis', value: 20 }]
        },
        {
          measure: 'learners_enrolled',
          split: 'kind',
          from: '2026-10-01',
          to: '2026-12-31',
          rows: [{ key: 'school', value: 20 }]
        },
        {
          measure: 'active_users_place',
          split: 'kind',
          from: '2026-10-01',
          to: '2026-12-31',
          rows: [
            { key: 'za', value: 20 },
            { key: 'South Africa', value: 30 }
          ]
        },
        {
          measure: 'prints',
          split: 'language',
          from: '2026-10-01',
          to: '2026-12-31',
          rows: [
            { key: 'Zulu!', value: 20 },
            { key: 'Zulu!', value: 30 }
          ]
        },
        {
          measure: 'prints',
          split: null,
          from: '2026-10-01',
          to: '2026-12-31',
          rows: [{ key: 'x', value: 20 }]
        }
      ]
    });
    expect(impactProblems(bad)).toEqual([
      'prints by province: "Atlantis" has no words on the page',
      'learners_enrolled by kind: this measure has no kinds to show',
      'active_users_place by kind: "South Africa" is not a country code',
      'prints by language: "Zulu!" is not a language code',
      'prints by language: "Zulu!" is not a language code',
      'prints by language: a value appears twice',
      'prints: a total has no key'
    ]);
    for (const split of ['item', 'user_type'])
      expect(() =>
        buildImpact({ snapshot: snap({ tables: [{ ...snap().tables[1], split } as never] }) })
      ).toThrow();
  });
});
