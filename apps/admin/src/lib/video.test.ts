import { describe, expect, it } from 'vitest';
import { settingsChanges, size, storageRand } from './video';

describe('the video screen (SUB-6c)', () => {
  const now = { enabled: true, force_sound_off: false, hide_existing: false, label_test: true };
  it('sends only the settings that changed', () => {
    const form = new Map<string, string>([
      ['enabled', 'on'],
      ['force_sound_off', 'on']
    ]);
    expect(settingsChanges(form, now)).toEqual({ force_sound_off: true, label_test: false });
    expect(
      settingsChanges(
        new Map([
          ['enabled', 'on'],
          ['label_test', 'on']
        ]),
        now
      )
    ).toEqual({});
  });
  it('shows sizes and a storage cost', () => {
    expect(size(512)).toBe('512 B');
    expect(size(1_572_864)).toBe('1.5 MB');
    expect(size(2_147_483_648)).toBe('2.00 GB');
    expect(storageRand(10e9)).toBe(2.7);
    expect(storageRand(10e9, 20)).toBe(3);
  });
});
