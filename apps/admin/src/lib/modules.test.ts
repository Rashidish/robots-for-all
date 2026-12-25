import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isOutcomeId,
  isPackageId,
  isPackageRole,
  MEASURED,
  MODULE_LABELS,
  MODULES,
  moduleReportCsv,
  needsSecondConfirm,
  PACKAGEABLE,
  parseOrgIds,
  reportPeriod,
  SERVICES,
  stoppedByWords
} from './modules';

describe('the Modules screens', () => {
  it('have words for every module in the register', () => {
    expect(Object.keys(MODULE_LABELS).sort()).toEqual(MODULES.map((m) => m.id).sort());
  });

  it('say why a module is off', () => {
    expect(stoppedByWords(null)).toBe('On');
    expect(stoppedByWords('platform')).toBe('Off: platform switch');
    expect(stoppedByWords('needs:build_together')).toBe('Off: needs Build together');
    expect(stoppedByWords('licence')).toMatch(/licence/);
  });

  it('read organisation ids from pasted text, once each', () => {
    const a = '00000000-0000-4000-8000-0000000000aa';
    const b = '00000000-0000-4000-8000-0000000000BB';
    expect(parseOrgIds(`${a}\n${b}, ${a} and rubbish`)).toEqual([a, b.toLowerCase()]);
    expect(parseOrgIds('nothing here')).toEqual([]);
  });

  it('ask for a second confirm when people using the module would lose it', () => {
    const keep = { on_before: true, on_after: true };
    const lose = { on_before: true, on_after: false };
    const already = { on_before: false, on_after: false };
    expect(needsSecondConfirm([lose])).toBe(true);
    expect(needsSecondConfirm([already, already])).toBe(true);
    expect(needsSecondConfirm([already, keep])).toBe(false);
    expect(needsSecondConfirm([keep, keep])).toBe(false);
  });
});

describe('packages', () => {
  it('hold add-on modules only, never core learning or a kind of competition', () => {
    const ids = PACKAGEABLE.map((m) => m.id);
    expect(ids).toContain('price_list');
    expect(ids).not.toContain('lessons');
    expect(ids).not.toContain('simulator_challenges');
  });
  it('have plain ids', () => {
    expect(isPackageId('programme')).toBe(true);
    expect(isPackageId('pilot-2027')).toBe(true);
    expect(isPackageId('Programme')).toBe(false);
    expect(isPackageId('1st')).toBe(false);
  });
  it('know their roles, the services in migration 0461 and outcome ids (OP-a1)', () => {
    expect(isPackageRole('tier')).toBe(true);
    expect(isPackageRole('gold')).toBe(false);
    const sql = readFileSync(
      new URL('../../../../packages/db/migrations/0461_outcome_packages.sql', import.meta.url),
      'utf8'
    );
    const list = /<@ array\[([^\]]+)\]/.exec(sql)?.[1] ?? '';
    expect([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual(
      [...SERVICES].sort()
    );
    expect(isOutcomeId('op-5')).toBe(true);
    expect(isOutcomeId('op-five')).toBe(false);
  });
});

describe('the module report (MOD-20)', () => {
  it('measures the modules the database counts', () => {
    const sql = readFileSync(
      new URL('../../../../packages/db/migrations/0186_module_reports.sql', import.meta.url),
      'utf8'
    );
    const list = /p_module = any \(array\[([^\]]+)\]/.exec(sql)?.[1] ?? '';
    expect([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual(
      [...MEASURED].sort()
    );
    const ids = new Set(MODULES.map((m) => m.id));
    expect(MEASURED.every((m) => ids.has(m))).toBe(true);
  });

  it('reads its period: the last 30 days, at most a year', () => {
    const today = new Date('2027-03-31T10:00:00Z');
    expect(reportPeriod(new URLSearchParams(), today)).toEqual({
      from: '2027-03-02',
      to: '2027-03-31',
      problem: null
    });
    expect(reportPeriod(new URLSearchParams('from=2027-01-01&to=2027-02-01')).problem).toBeNull();
    expect(reportPeriod(new URLSearchParams('from=2027-03-01&to=2027-01-01')).problem).toMatch(
      /at most a year/
    );
    expect(reportPeriod(new URLSearchParams('from=2026-01-01&to=2027-06-01')).problem).toMatch(
      /at most a year/
    );
    expect(reportPeriod(new URLSearchParams('from=soon&to=2027-01-01')).problem).toMatch(/YYYY/);
  });

  it('writes CSV with small counts as words', () => {
    const csv = moduleReportCsv(
      [
        {
          organisation_id: 'o1',
          organisation: 'Sizwe "Primary", Soweto',
          kind: 'school',
          package: 'programme',
          addons_on: ['build_together', 'class_kits'],
          usage: { build_together: 12, submissions: null }
        }
      ],
      10
    );
    const [head, row] = csv.split('\r\n');
    expect(head?.startsWith('organisation,id,kind,package,add-on modules on,ai_helper')).toBe(true);
    expect(row).toBe(
      '"Sizwe ""Primary"", Soweto",o1,school,programme,build_together class_kits,0,12,0,fewer than 10,0,0,0,0'
    );
  });
});
