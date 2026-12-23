// AP-a2c: registration-only areas ask to register in the try gate's words.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerAsks, SWITCH_LABEL } from './register-ask';
import { PREVIEW_FLAG } from './tiers';

const en = JSON.parse(
  readFileSync(new URL('../../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

describe('registerAsks', () => {
  const words = (on: boolean) => (k: string) => (k === SWITCH_LABEL ? (on ? 'on' : 'off') : k);

  it('follows the access_tiers switch, sent with the words', () => {
    expect(registerAsks(words(true), false)).toBe(true);
    expect(registerAsks(words(false), false)).toBe(false);
    // Words without the switch (an older page): no ask.
    expect(registerAsks((k) => k, false)).toBe(false);
  });

  it("on the drafts site, only with the owner's preview flag", () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null
    } as unknown as Storage;
    const g = globalThis as { localStorage?: Storage | undefined };
    const was = g.localStorage;
    g.localStorage = fake;
    try {
      expect(registerAsks(words(false), true)).toBe(false);
      store.set(PREVIEW_FLAG, '1');
      expect(registerAsks(words(false), true)).toBe(true);
    } finally {
      g.localStorage = was;
    }
  });
});

describe('the register ask words', () => {
  it('exist in English, and the ways in are the try gate words', () => {
    for (const key of [
      'register_ask_title',
      'register_ask_text',
      'try_gate_learner_title',
      'try_gate_learner_text',
      'try_gate_signin',
      'try_gate_adult_title',
      'try_gate_adult_text',
      'try_gate_register'
    ]) {
      expect(en[key], key).toBeTruthy();
    }
  });

  it('every component that asks gets the words from its page', () => {
    const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
    // Each page (and the courses' labels) adds registerAskLabels(), with the switch.
    for (const page of [
      '../pages/me.astro',
      '../pages/class.astro',
      '../pages/lessons/[id]/hand-in.astro',
      '../pages/remote-build.astro',
      '../pages/school-task.astro',
      '../pages/projects/mine.astro',
      '../pages/live/index.astro',
      '../pages/news.astro',
      '../pages/build/index.astro',
      '../components/HelperPanel.astro',
      '../pages/code/index.astro',
      '../pages/code/lab.astro',
      '../courses/labels.ts'
    ]) {
      expect(src(page), page).toContain('registerAskLabels()');
    }
  });
});
