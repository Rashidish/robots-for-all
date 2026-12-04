import { describe, expect, it } from 'vitest';
import { gate } from './training';

describe('volunteer training gate (CP-28)', () => {
  it('opens when a needed role is allowed, else asks for the training of a held role', () => {
    expect(gate(null, ['judge'])).toEqual({ open: true });
    expect(gate([], ['judge'])).toEqual({ open: true });
    expect(
      gate([{ role: 'judge', allowed: true, trained: true }], ['judge', 'scorekeeper'])
    ).toEqual({ open: true });
    expect(
      gate(
        [
          { role: 'judge', allowed: false, trained: false },
          { role: 'referee', allowed: true, trained: true }
        ],
        ['judge']
      )
    ).toEqual({ open: false, train: 'judge' });
    // A role the volunteer doesn't hold: nothing to train for here; ask the organiser.
    expect(gate([{ role: 'referee', allowed: true, trained: true }], ['inspector'])).toEqual({
      open: false,
      train: null
    });
  });
});
