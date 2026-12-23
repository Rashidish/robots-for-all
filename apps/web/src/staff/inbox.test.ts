import { describe, expect, it } from 'vitest';
import { itemName, messageText, parseKept, unread, type StaffMessage } from './inbox';

const labels = {
  account_staff_inbox_low: '{name}: {n} left, reorder at {level}.',
  account_staff_inbox_place: '{name} ({at})',
  part_aa_battery_name: 'AA battery'
};
const msg = (over: Partial<StaffMessage> = {}): StaffMessage => ({
  id: 1,
  kind: 'running_low',
  at: '2026-12-23T08:00:00Z',
  read: false,
  done: false,
  organisation: 'Sizwe Primary',
  organisation_id: 'o1',
  item: { kind: 'consumable', part: null, name: 'Glue sticks', place: 'Cupboard 2', quantity: 4 },
  reorder_level: 5,
  ...over
});

describe('staff inbox words (IN-4a)', () => {
  it('names the item, its place and the numbers', () => {
    expect(messageText(msg(), labels)).toBe('Glue sticks (Cupboard 2): 4 left, reorder at 5.');
  });
  it('uses the catalogue name for a part, and leaves out an empty place', () => {
    const item = {
      kind: 'part' as const,
      part: 'aa-battery',
      name: null,
      place: null,
      quantity: 2
    };
    expect(itemName(item, labels)).toBe('AA battery');
    expect(messageText(msg({ item }), labels)).toBe('AA battery: 2 left, reorder at 5.');
    expect(itemName({ ...item, part: 'no-such-part' }, labels)).toBe('no-such-part');
  });
  it('counts only unread messages that are still open', () => {
    expect(unread([msg(), msg({ id: 2, read: true }), msg({ id: 3, done: true })])).toBe(1);
  });
  it('reads a kept inbox, and nothing from a broken one', () => {
    expect(parseKept(JSON.stringify({ staff: true, messages: [msg()] }))?.messages).toHaveLength(1);
    expect(parseKept('{')).toBeNull();
    expect(parseKept('{"staff":1}')).toBeNull();
    expect(parseKept(null)).toBeNull();
  });
});
