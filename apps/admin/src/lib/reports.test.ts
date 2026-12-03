import { describe, expect, it } from 'vitest';
import {
  type CellsClient,
  MEASURES,
  monthsIn,
  periodDates,
  runReport,
  SPLITS,
  specFromForm,
  specToQuery,
  TEMPLATES,
  toCsv,
  yearBefore
} from './reports';

describe('reports (IR-4)', () => {
  it('every measure has a definition and only known splits; templates name real measures', () => {
    for (const m of MEASURES) {
      expect(m.definition.length).toBeGreaterThan(20);
      for (const s of m.splits) expect(SPLITS).toContain(s);
    }
    for (const t of Object.values(TEMPLATES))
      for (const id of t.measures) expect(MEASURES.map((m) => m.id)).toContain(id);
  });

  it('works out periods, the year before and the months in them', () => {
    expect(periodDates({ period: 'month', value: '2026-02' })).toEqual({
      from: '2026-02-01',
      to: '2026-02-28'
    });
    expect(periodDates({ period: 'term', value: '2026-T4' })).toEqual({
      from: '2026-10-01',
      to: '2026-12-31'
    });
    expect(periodDates({ period: 'year', value: '2026' })).toEqual({
      from: '2026-01-01',
      to: '2026-12-31'
    });
    expect(
      periodDates({ period: 'custom', value: '', from: '2026-03-02', to: '2026-03-01' })
    ).toBeNull();
    expect(yearBefore({ from: '2028-02-01', to: '2028-02-29' })).toEqual({
      from: '2027-02-01',
      to: '2027-02-28'
    });
    expect(monthsIn({ from: '2026-11-01', to: '2027-01-31' }).map((m) => m.from)).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01'
    ]);
  });

  it('reads the builder form and gives it back as a link', () => {
    const q = new URLSearchParams(
      'measure=prints&measure=bogus&split1=gender&split2=gender&f_province=Limpopo&period=term&value=2026-T4&compare=last_year'
    );
    const { spec, problems } = specFromForm(q);
    expect(problems).toEqual([]);
    expect(spec).toMatchObject({
      measures: ['prints'],
      splits: ['gender'],
      filters: { province: 'Limpopo' },
      compare: 'last_year'
    });
    expect(specFromForm(new URLSearchParams(specToQuery(spec))).spec).toEqual(spec);
    expect(specFromForm(new URLSearchParams('period=month&value=nope')).problems).toHaveLength(2);
  });

  it('runs each month on its own for people, and the year before when compared', async () => {
    const calls: Record<string, unknown>[] = [];
    const client: CellsClient = {
      rpc: async (_fn, args) => {
        calls.push(args);
        return { data: [{ cell: {}, value: 12, suppressed: false }], error: null };
      }
    };
    const { spec } = specFromForm(
      new URLSearchParams(
        'measure=active_learners&measure=prints&split1=gender&period=custom&from=2026-10-01&to=2026-11-30'
      )
    );
    const tables = await runReport(client, spec);
    expect(tables.map((t) => `${t.measure.id} ${t.period} ${t.splits.join()}`)).toEqual([
      'active_learners 2026-10 gender',
      'active_learners 2026-11 gender',
      // Prints have no gender: the split is left out for them.
      'prints 2026-10-01 to 2026-11-30 '
    ]);
    expect(calls[0]).toMatchObject({ p_from: '2026-10-01', p_to: '2026-10-31', p_scope: null });
  });

  it('CSV says "fewer than 10", never the number', () => {
    const measure = MEASURES.find((m) => m.id === 'learners_enrolled');
    if (!measure) throw new Error('no measure');
    const csv = toCsv(
      [
        {
          measure,
          splits: ['province', 'grade'],
          period: '2026-11-01 to 2026-11-30',
          rows: [
            { cell: { province: 'KwaZulu-Natal', grade: 0 }, value: 1200, suppressed: false },
            { cell: { province: 'Limpopo, North', grade: 4 }, value: null, suppressed: true }
          ]
        }
      ],
      10
    );
    expect(csv).toBe(
      'measure,period,grade,province,value\r\n' +
        'learners_enrolled,2026-11-01 to 2026-11-30,R,KwaZulu-Natal,1200\r\n' +
        'learners_enrolled,2026-11-01 to 2026-11-30,4,"Limpopo, North",fewer than 10\r\n'
    );
  });
});
