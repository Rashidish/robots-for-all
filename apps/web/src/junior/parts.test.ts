import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import zu from '../../../../content/i18n/zu.json';
import raw from '../../../../content/junior/parts/cards.json';
import { PART_SOUNDS, soundLength } from './part-sounds';
import { PART_CARDS, partCardKey, partCardProblems, type PartCards } from './parts';

const folders = (dir: string) =>
  new Set(
    readdirSync(new URL(`../../../../content/${dir}/`, import.meta.url), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
  );
const known = {
  machines: folders('machines'),
  electronics: folders('electronics'),
  words: new Set(Object.keys(en))
};

describe('Junior part cards (robot-parts-next §5)', () => {
  it('has the eight cards, each linked to a topic, with words in English and isiZulu', () => {
    expect(partCardProblems(raw, known)).toEqual([]);
    expect((raw as PartCards).cards.map((c) => c.id)).toEqual([...PART_CARDS]);
    for (const id of PART_CARDS) {
      for (const which of ['name', 'home'] as const) {
        expect(Object.keys(zu)).toContain(partCardKey(id, which));
      }
    }
  });

  it('is waiting for review until a person publishes it', () => {
    const cards = raw as PartCards;
    expect(cards.ai_generated).toBe(true);
    expect(cards.status === 'published' ? cards.reviewed_by : 'ok').toBeTruthy();
  });

  it('refuses words in pictures, unknown topics and sounds, missing words and the wrong cards', () => {
    const cards = structuredClone(raw) as PartCards;
    const [first] = cards.cards;
    if (!first) throw new Error('no cards');
    first.topic = 'flux-capacitor';
    first.sound = 'moo' as never;
    first.picture = [{ d: '<text>Wheel</text>', fill: 'red' }];
    cards.cards = [first, ...cards.cards.slice(2)];
    cards.status = 'published';
    expect(partCardProblems(cards, { ...known, words: new Set() })).toEqual(
      expect.arrayContaining([
        'content/junior/parts/cards.json: published needs "reviewed_by"',
        'content/junior/parts/cards.json: the cards must be wheel, lever, gear, spring, battery, light, motor, button, in that order',
        'content/junior/parts/cards.json: card "wheel": no machines topic "flux-capacitor"',
        expect.stringContaining('card "wheel": "sound" must be one of'),
        'content/junior/parts/cards.json: card "wheel": picture shape 1 must be a plain SVG path',
        'content/junior/parts/cards.json: card "wheel": picture shape 1 fill must be a colour like #1c5fb8',
        'content/junior/parts/cards.json: card "wheel": add "junior_part_wheel" to content/i18n/en.json'
      ])
    );
  });

  it('keeps every sound short', () => {
    for (const sound of Object.keys(PART_SOUNDS) as (keyof typeof PART_SOUNDS)[]) {
      expect(soundLength(sound)).toBeGreaterThan(0);
      expect(soundLength(sound)).toBeLessThanOrEqual(700);
    }
  });
});
