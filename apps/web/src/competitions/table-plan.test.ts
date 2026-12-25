import { describe, expect, it } from 'vitest';
import {
  categoryChoice,
  categoryCode,
  categoryName,
  closedNow,
  closuresPayload,
  hallBoard,
  hallForm,
  hallsPayload,
  newRow,
  planCategories,
  tableName,
  type TablePlan
} from './table-plan';

const plan: TablePlan = {
  id: 'c',
  on: true,
  can_edit: true,
  halls: [
    {
      id: 'h1',
      name: 'Main hall',
      rows: [{ label: 'A', tables: 2, width_cm: 150, depth_cm: 80 }],
      tables: [
        { id: 't1', row: 'A', number: 1, width_cm: 150, depth_cm: 80 },
        { id: 't2', row: 'A', number: 2, width_cm: 150, depth_cm: 80 }
      ]
    }
  ],
  projects: [
    {
      stand_id: 's1',
      name: 'Solar car',
      team: 'Ants',
      category: 'ENG',
      code: 'ENG-001',
      table_id: 't2',
      table: { hall: 'Main hall', hall_id: 'h1', row: 'A', number: 2, width_cm: 150, depth_cm: 80 }
    }
  ]
};

describe('the table plan forms (EV-91)', () => {
  it('round-trips halls and checks rows, sizes and names', () => {
    const form = hallForm(plan.halls);
    expect(hallsPayload(form)).toEqual([
      {
        id: 'h1',
        name: 'Main hall',
        rows: [{ label: 'A', tables: 2, width_cm: 150, depth_cm: 80 }]
      }
    ]);
    const row = newRow(form[0]?.rows ?? []);
    expect(row).toEqual({ label: 'B', tables: '10', width: '150', depth: '80' });
    expect(hallsPayload([{ id: null, name: 'Library', rows: [{ ...row, label: 'b' }] }])).toEqual([
      { name: 'Library', rows: [{ label: 'B', tables: 10, width_cm: 150, depth_cm: 80 }] }
    ]);
    expect(hallsPayload([{ id: null, name: '', rows: [row] }])).toBeNull();
    expect(hallsPayload([{ id: null, name: 'X', rows: [] }])).toBeNull();
    expect(hallsPayload([{ id: null, name: 'X', rows: [row, row] }])).toBeNull();
    expect(hallsPayload([{ id: null, name: 'X', rows: [{ ...row, width: '20' }] }])).toBeNull();
    expect(
      hallsPayload([
        { id: null, name: 'Hall', rows: [row] },
        { id: null, name: 'hall', rows: [row] }
      ])
    ).toBeNull();
  });

  it('reads category codes and shows tables', () => {
    expect(categoryCode(' eng ')).toBe('ENG');
    expect(categoryCode('E')).toBeNull();
    expect(categoryCode('ENG1')).toBeNull();
    expect(tableName({ hall: 'Main hall', row: 'B', number: 4 })).toBe('Main hall · B4');
    const board = hallBoard(plan);
    expect(board[0]?.rows[0]?.tables.map((x) => x.project?.code ?? null)).toEqual([
      null,
      'ENG-001'
    ]);
  });
});

describe('the judging-hall rule (EV-92)', () => {
  const times = [
    { hall: 'h1', starts_at: '2026-12-24T07:00:00Z', ends_at: '2026-12-24T09:00:00Z' },
    { hall: null, starts_at: '2026-12-24T12:00:00Z', ends_at: '2026-12-24T13:00:00Z' }
  ];
  it('finds the judging time that closes a hall now', () => {
    const at = (iso: string) => Date.parse(iso);
    expect(closedNow(times, 'h1', at('2026-12-24T08:00:00Z'))?.hall).toBe('h1');
    expect(closedNow(times, 'h2', at('2026-12-24T08:00:00Z'))).toBeNull();
    // The door only closes for judging in every hall.
    expect(closedNow(times, null, at('2026-12-24T08:00:00Z'))).toBeNull();
    expect(closedNow(times, null, at('2026-12-24T12:30:00Z'))?.hall).toBeNull();
    expect(closedNow(times, 'h2', at('2026-12-24T12:30:00Z'))).not.toBeNull();
    expect(closedNow(times, 'h1', at('2026-12-24T09:00:00Z'))).toBeNull();
  });

  it('sends times that end after they start, within 12 hours', () => {
    expect(
      closuresPayload([{ hall: 'h1', from: '2026-12-24T09:00', to: '2026-12-24T11:00' }])?.[0]?.hall
    ).toBe('h1');
    expect(
      closuresPayload([{ hall: '', from: '2026-12-24T09:00', to: '2026-12-24T11:00' }])?.[0]?.hall
    ).toBeNull();
    expect(
      closuresPayload([{ hall: '', from: '2026-12-24T11:00', to: '2026-12-24T09:00' }])
    ).toBeNull();
    expect(
      closuresPayload([{ hall: '', from: '2026-12-24T00:00', to: '2026-12-24T13:00' }])
    ).toBeNull();
    expect(closuresPayload([{ hall: '', from: '', to: '2026-12-24T13:00' }])).toBeNull();
  });
});

describe('the categories the organiser picks from (EV-SF-g2a)', () => {
  const own = [{ code: 'ROB', name: 'Robots', subs: ['Arms'] }];
  it("offers the template's categories, else the 13 every plan starts with", () => {
    expect(planCategories({ categories: own })).toEqual(own);
    expect(planCategories({ categories: [] })).toHaveLength(13);
    expect(planCategories({}).map((c) => c.code)).toContain('ENG');
  });
  it('picks a listed code, none, or another code typed by hand', () => {
    expect(categoryChoice('', own)).toBe('');
    expect(categoryChoice(' rob ', own)).toBe('ROB');
    expect(categoryChoice('ENG', own)).toBe('other');
    expect(categoryName('ROB', own)).toBe('Robots');
    expect(categoryName('ENG', own)).toBeNull();
    expect(categoryName(null, own)).toBeNull();
  });
});
