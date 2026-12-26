import { describe, expect, it } from 'vitest';
import { aboutText, emailable, isOutboxKind, isOutboxStatus, readRoles } from './outbox';

describe('the Outbox (OB-a1)', () => {
  it('names what an email is about', () => {
    expect(aboutText('organisation', 'Acme Trust')).toBe('Register entry: Acme Trust');
    expect(aboutText('event', 'Rhino Run')).toBe('Event: Rhino Run');
    expect(aboutText('opportunity', '')).toBe('Funding call');
    expect(aboutText('none', 'x')).toBe('');
  });

  it('emails proposals, letters and follow-ups only, and gives only the offered send roles', () => {
    expect(['proposal', 'letter', 'event_followup', 'social', 'newsletter'].map(emailable)).toEqual(
      [true, true, true, false, false]
    );
    expect(readRoles(['communications', 'super_admin', 'communications', 'fundraising'])).toEqual([
      'communications',
      'fundraising'
    ]);
    expect(isOutboxStatus('queued')).toBe(true);
    expect(isOutboxStatus('toString')).toBe(false);
    expect(isOutboxKind('designer_note')).toBe(true);
    expect(isOutboxKind('stem_brief_invite')).toBe(true);
  });
});
