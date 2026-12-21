import { describe, expect, it } from 'vitest';
import { buildImpact } from '../../../../packages/settings/src/impact';
import { IMPACT_PATH, publishImpact } from './impact';
import { measureById, specFromForm, toSnapshot, type ResultTable } from './reports';

const spec = (q: string) => specFromForm(new URLSearchParams(q)).spec;
const table = (id: string, splits: string[], period: string, rows: ResultTable['rows']) =>
  ({ measure: measureById(id), splits, period, rows }) as ResultTable;

describe('publishing to the impact page (IR-6)', () => {
  it('turns a report into a snapshot: hidden cells stay hidden, monthly measures use the last month', () => {
    const s = spec(
      'measure=prints&measure=active_learners&split1=province&period=term&value=2026-T4'
    );
    const tables = [
      table('prints', ['province'], '2026-10-01 to 2026-12-31', [
        { cell: { province: 'Gauteng' }, value: 300, suppressed: false },
        { cell: { province: 'Limpopo' }, value: null, suppressed: true }
      ]),
      table('active_learners', ['province'], '2026-10', [
        { cell: { province: 'Gauteng' }, value: 50, suppressed: false }
      ]),
      table('active_learners', ['province'], '2026-12', [
        { cell: { province: 'Gauteng' }, value: 80, suppressed: false }
      ])
    ];
    const r = toSnapshot(s, tables, 10, '2026-12-03');
    expect(r.problems).toEqual([]);
    expect(r.snapshot?.tables).toEqual([
      {
        measure: 'prints',
        split: 'province',
        from: '2026-10-01',
        to: '2026-12-31',
        rows: [
          { key: 'Gauteng', value: 300 },
          { key: 'Limpopo', value: null }
        ]
      },
      {
        measure: 'active_learners',
        split: 'province',
        from: '2026-12-01',
        to: '2026-12-31',
        rows: [{ key: 'Gauteng', value: 80 }]
      }
    ]);
    expect(r.snapshot?.min_group).toBe(10);
  });

  it('places by country: the kind is a two-letter code, anything else is left off (IR-7b2b3)', () => {
    const r = toSnapshot(
      spec('measure=active_users_place&split1=kind&period=year&value=2026'),
      [
        table('active_users_place', ['kind'], '2026-12', [
          { cell: { kind: 'za' }, value: 900, suppressed: false },
          { cell: { kind: 'bw' }, value: null, suppressed: true },
          { cell: { kind: 'unknown' }, value: 40, suppressed: false }
        ])
      ],
      10,
      '2026-12-21'
    );
    expect(r.problems).toEqual([]);
    expect(r.snapshot?.tables[0]?.rows).toEqual([
      { key: 'za', value: 900 },
      { key: 'bw', value: null }
    ]);
  });

  it('a total keeps one row, with numbers as text keys only for splits', () => {
    const r = toSnapshot(
      spec('measure=learners_enrolled&split1=quintile&period=year&value=2026'),
      [
        table('learners_enrolled', ['quintile'], '2026-01-01 to 2026-12-31', [
          { cell: { quintile: 1 }, value: 20, suppressed: false }
        ])
      ],
      10,
      '2026-12-03'
    );
    expect(r.snapshot?.tables[0]?.rows).toEqual([{ key: '1', value: 20 }]);
  });

  it('refuses what the public page must not show', () => {
    const r = toSnapshot(
      spec(
        'measure=teacher_confidence&split1=item&split2=gender&f_province=Gauteng&period=month&value=2026-11&compare=last_year'
      ),
      [],
      10,
      '2026-12-03'
    );
    expect(r.snapshot).toBeNull();
    expect(r.problems).toEqual([
      'Turn off "compare with last year".',
      'Remove the filters.',
      'Choose at most one split.',
      "Lesson, mission or badge can't be shown on the public page.",
      `${measureById('teacher_confidence')?.label ?? ''} can't be shown on the public page.`
    ]);
  });

  it('opens a pull request with the checked file', async () => {
    const proposed: { path: string; text: string; sha: string }[] = [];
    const gh = {
      readFile: async () => ({ text: '{ "snapshot": null }\n', sha: 'abc' }),
      proposeChange: async (c: { path: string; text: string; sha: string }) => {
        proposed.push(c);
        return 'https://example.test/pull/1';
      }
    };
    const r = toSnapshot(
      spec('measure=prints&period=month&value=2026-11'),
      [
        table('prints', [], '2026-11-01 to 2026-11-30', [
          { cell: {}, value: 99, suppressed: false }
        ])
      ],
      10,
      '2026-12-03'
    );
    if (!r.snapshot) throw new Error('no snapshot');
    const url = await publishImpact(gh as never, r.snapshot, 'an owner');
    expect(url).toBe('https://example.test/pull/1');
    expect(proposed[0]?.path).toBe(IMPACT_PATH);
    expect(proposed[0]?.sha).toBe('abc');
    expect(buildImpact(JSON.parse(proposed[0]?.text ?? '')).snapshot?.tables[0]?.rows).toEqual([
      { key: null, value: 99 }
    ]);
  });
});
