import { describe, expect, it } from 'vitest';
import {
  isPackageId,
  MODULE_LABELS,
  MODULES,
  needsSecondConfirm,
  PACKAGEABLE,
  parseOrgIds,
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
});
