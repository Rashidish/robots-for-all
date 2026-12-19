import { describe, expect, it } from 'vitest';
import { guessLine, isConnected, sendGuess } from './usb-link';

describe('the phone as the brain (AI-14)', () => {
  it('sends only the group and how sure, as rfa_ai.py reads them', () => {
    expect(guessLine(1, 95.4)).toBe('ai:1,95\n');
    expect(guessLine(-1, 120)).toBe('ai:-1,100\n');
  });

  it('sends nothing before a micro:bit is connected', async () => {
    expect(isConnected()).toBe(false);
    expect(await sendGuess(0, 80)).toBe(false);
  });
});
