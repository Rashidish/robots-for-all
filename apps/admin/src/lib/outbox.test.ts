import { describe, expect, it } from 'vitest';
import { canSeeOutbox, draftedBy, isOutboxKind, outboxFilters, rolesFrom } from './outbox';

describe('the Outbox (OB-a1)', () => {
  it('reads the filters and ignores anything unknown', () => {
    expect(outboxFilters(new URLSearchParams('kind=proposal&status=draft'))).toEqual({
      kind: 'proposal',
      status: 'draft'
    });
    expect(outboxFilters(new URLSearchParams('kind=toString&status=x'))).toEqual({
      kind: null,
      status: null
    });
    expect(isOutboxKind('designer_note')).toBe(true);
  });

  it('reads the send roles and shows the Outbox to the owner and growth writers', () => {
    expect(rolesFrom(['owner', 'communications', 'owner', 'nobody'])).toEqual([
      'owner',
      'communications'
    ]);
    expect(canSeeOutbox(['owner'])).toBe(true);
    expect(canSeeOutbox(['communications'])).toBe(true);
    expect(canSeeOutbox(['reviewer'])).toBe(false);
    expect(draftedBy('ai')).toBe('AI draft');
  });
});
