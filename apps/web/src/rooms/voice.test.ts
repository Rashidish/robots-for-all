// Build together voice on the phone (BT-B3): the data estimate, mobile data and the reasons.
import { describe, expect, it } from 'vitest';
import { onMobileData, voiceMbPerMinute, voiceWhy } from './voice';

describe('Build together voice on the phone (BT-B3)', () => {
  it('estimates about 0.12 MB a minute for each voice at 16 kbps', () => {
    expect(voiceMbPerMinute(1)).toBe(0.12);
    expect(voiceMbPerMinute(3)).toBe(0.35);
    expect(voiceMbPerMinute(0)).toBe(0.12);
  });
  it('waits for "use mobile data" on mobile data or data saver; unknown counts as Wi-Fi', () => {
    expect(onMobileData({ type: 'cellular' })).toBe(true);
    expect(onMobileData({ saveData: true, type: 'wifi' })).toBe(true);
    expect(onMobileData({ type: 'wifi' })).toBe(false);
    expect(onMobileData(undefined)).toBe(false);
  });
  it('knows every reason the rooms service gives, and calls anything else closed', () => {
    expect(voiceWhy('reported')).toBe('reported');
    expect(voiceWhy('guardian')).toBe('guardian');
    expect(voiceWhy('<b>')).toBe('closed');
  });
});
