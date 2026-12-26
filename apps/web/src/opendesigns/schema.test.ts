// Open designs OD-2, OD-3 and acceptance 1: a lesson without a source block, or with a licence
// we can't use, fails the build.
import { describe, expect, it } from 'vitest';
import { licenceProblem, openDesignSchema } from './schema';

const lesson = {
  id: 'p1-flap-01',
  title: 'Flapping cardboard bird',
  phase: 1,
  grades: [4, 5],
  mechanism: 'crank',
  history: 'People have made flapping toy birds from paper and wood for hundreds of years.',
  syllabus_links: [],
  duration_minutes: 45,
  cost_estimate_zar: 10,
  parts: [{ item: 'cardboard A4', qty: 2 }],
  outcomes: ['Build a crank that flaps two wings', 'Explain how a crank turns into a flap'],
  concepts: ['crank'],
  safety: { adult_help: true, notes: ['An adult cuts with the craft knife.'] },
  assessment: ['I can turn the crank', 'I can explain the flap', 'I can change the wing size'],
  status: 'draft',
  ai_generated: false,
  reviewed_by: null
};
const source = {
  title: 'Cardboard bird',
  maker: 'A Maker',
  url: 'https://example.org/bird',
  licence: 'CC BY-NC-SA 4.0',
  licence_evidence: 'Licence stated at the foot of the design page, archived 2026-12-25.',
  checked_on: '2026-12-25',
  permission: null,
  changes: 'Our micro:bit instead of an Arduino, a 3 V battery box, CAPS links added.'
};

describe('open designs (OD-2, OD-3)', () => {
  it('takes a lesson with a source block under an open licence', () => {
    const r = openDesignSchema.safeParse({ ...lesson, source });
    expect(r.success).toBe(true);
  });

  it('fails a lesson without a source block (acceptance 1)', () => {
    expect(openDesignSchema.safeParse(lesson).success).toBe(false);
  });

  it.each([
    'CC BY-ND 4.0',
    'CC BY-NC-ND 4.0',
    'GPL-3.0',
    'MIT',
    'All rights reserved',
    'CC0',
    'CC BY 9.9',
    'permission'
  ])('fails the licence %s (acceptance 1)', (licence) => {
    const r = openDesignSchema.safeParse({ ...lesson, source: { ...source, licence } });
    expect(r.success).toBe(false);
  });

  it.each(['CC BY', 'CC BY-SA 4.0', 'CC BY-NC 3.0', 'CC BY-NC-SA 4.0'])('allows %s', (l) => {
    expect(licenceProblem(l, null)).toBeNull();
  });

  it('allows the maker’s written permission when it is recorded', () => {
    expect(licenceProblem('permission', 'Outbox reply 2026-12-20')).toBeNull();
    const r = openDesignSchema.safeParse({
      ...lesson,
      source: { ...source, licence: 'permission', permission: 'Outbox reply 2026-12-20' }
    });
    expect(r.success).toBe(true);
  });

  it('takes a date checked written without quotes (YAML reads it as a date)', () => {
    const r = openDesignSchema.safeParse({
      ...lesson,
      source: { ...source, checked_on: new Date('2026-12-25T00:00:00Z') }
    });
    expect(r.success && r.data.source.checked_on).toBe('2026-12-25');
  });

  it('needs an https link and a date checked', () => {
    for (const bad of [{ url: 'http://example.org/bird' }, { checked_on: '25 Dec 2026' }])
      expect(openDesignSchema.safeParse({ ...lesson, source: { ...source, ...bad } }).success).toBe(
        false
      );
  });
});
