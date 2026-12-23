import { describe, expect, it } from 'vitest';
import { channelChoices, moveChannel, needsPhone, normalisePhone, withInbox } from './parent';

describe('parent channels (PE-11)', () => {
  it('reads South African and international numbers', () => {
    expect(normalisePhone('082 123 4567')).toBe('+27821234567');
    expect(normalisePhone('(082) 123-4567')).toBe('+27821234567');
    expect(normalisePhone('27821234567')).toBe('+27821234567');
    expect(normalisePhone('+27 82 123 4567')).toBe('+27821234567');
    expect(normalisePhone('0026771234567')).toBe('+26771234567');
    expect(normalisePhone('12345')).toBeNull();
    expect(normalisePhone('0001234567')).toBeNull();
    expect(normalisePhone('call me')).toBeNull();
  });

  it('keeps the inbox, each channel once, and moves channels in order', () => {
    expect(withInbox(['whatsapp', 'email', 'whatsapp'])).toEqual(['whatsapp', 'email', 'inbox']);
    expect(withInbox(['inbox', 'sms'])).toEqual(['inbox', 'sms']);
    expect(moveChannel(['whatsapp', 'email', 'inbox'], 'email', -1)).toEqual([
      'email',
      'whatsapp',
      'inbox'
    ]);
    expect(moveChannel(['whatsapp', 'email'], 'whatsapp', -1)).toEqual(['whatsapp', 'email']);
    expect(moveChannel(['whatsapp', 'email'], 'sms', 1)).toEqual(['whatsapp', 'email']);
    expect(needsPhone(['email', 'inbox'])).toBe(false);
    expect(needsPhone(['sms'])).toBe(true);
  });
});

describe('channels for a phone-only parent (AP-b4b2b)', () => {
  it('drops email without an email address and offers the account number', () => {
    expect(
      channelChoices({ has_email: false, phone: null, account_phone: '+27821234567' })
    ).toEqual({ optional: ['whatsapp', 'sms'], phone: '+27821234567' });
    expect(channelChoices({ has_email: true, phone: '+27831234567', account_phone: null })).toEqual(
      {
        optional: ['whatsapp', 'sms', 'email'],
        phone: '+27831234567'
      }
    );
    // An older answer without the fields keeps every channel.
    expect(channelChoices({ phone: null }).optional).toEqual(['whatsapp', 'sms', 'email']);
  });
});
