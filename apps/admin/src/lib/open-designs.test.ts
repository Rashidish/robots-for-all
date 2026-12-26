import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { openDesignSchema } from '../../../web/src/opendesigns/schema';
import {
  designBranch,
  type FinderRun,
  designIdProblem,
  type Find,
  isReason,
  LICENCES,
  lessonFromFind,
  parseKeywords,
  rankCandidates,
  runLine,
  shownStatus,
  suggestDesignId,
  waitingDesigns
} from './open-designs';

const find: Find = {
  id: 'f1',
  title: 'Cardboard arm: "pick and place"',
  maker: 'A Maker',
  url: 'https://example.org/arm',
  licence: 'CC BY-NC-SA 4.0',
  permission: null,
  licence_evidence: 'Licence shown at the foot of the design page.',
  checked_on: '2026-12-20',
  status: 'accepted',
  reason: null,
  reason_note: null,
  lesson_id: null,
  changes: null,
  maker_contact: null,
  replies: null,
  found_at: '2026-12-20T10:00:00Z'
};

const frontOf = (text: string) => {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!m?.[1]) throw new Error('no front matter');
  return { front: parse(m[1]) as Record<string, unknown>, body: m[2] ?? '' };
};

describe('open designs register (OD-a3a)', () => {
  it('starts a lesson the site’s build check takes, with the source block and status draft', () => {
    const text = lessonFromFind(find, 'p2-arm-01', 'Our micro:bit instead of an Arduino.');
    const { front, body } = frontOf(text);
    const r = openDesignSchema.safeParse(front);
    expect(r.success ? null : r.error.issues).toBeNull();
    expect(front['status']).toBe('draft');
    expect(front['phase']).toBe(2);
    expect(front['source']).toMatchObject({
      title: 'Cardboard arm: "pick and place"',
      licence: 'CC BY-NC-SA 4.0',
      permission: null,
      checked_on: '2026-12-20',
      changes: 'Our micro:bit instead of an Arduino.'
    });
    for (const h of ['Predict', 'Run', 'Investigate', 'Modify', 'Make', 'Teacher notes'])
      expect(body).toContain(`## ${h}`);
  });

  it('keeps a permission-only find’s permission and no licence', () => {
    const text = lessonFromFind(
      { ...find, licence: null, permission: 'Email from the maker, 2026-12-20' },
      'p1-arm-01',
      'Redrawn on our A4 template.'
    );
    const { front } = frontOf(text);
    expect(openDesignSchema.safeParse(front).success).toBe(true);
    expect(front['source']).toMatchObject({ licence: 'permission' });
  });

  it('every licence offered is one the build check takes', () => {
    for (const licence of LICENCES) {
      const { front } = frontOf(
        lessonFromFind({ ...find, licence }, 'p1-arm-01', 'Redrawn on our A4 template.')
      );
      const r = openDesignSchema.safeParse(front);
      expect(r.success ? null : r.error.issues, licence).toBeNull();
    }
  });

  it('starts from an AI draft: its words, AI-generated and in review (OD-14)', () => {
    const ai = {
      front: {
        title: 'Lifting arm',
        grades: [5, 6],
        mechanism: 'lever',
        history: 'Cranes with long arms lifted stone blocks in ancient Greece.',
        outcomes: ['Explain how a lever arm lifts', 'Program a servo to lift'],
        concepts: ['lever', 'servo'],
        parts: [{ item: 'cardboard A4', qty: 2, substitute: 'cereal-box card' }],
        safety: { adult_help: true, notes: ['An adult cuts the cardboard.'] },
        assessment: ['I can explain the arm.', 'I can program it.', 'I can change it.']
      },
      body: [
        '## Predict\n\nWhat will it do?',
        '## Run\n\nBuild it.',
        '## Investigate\n\nHow far does it move?',
        '## Modify\n\nMake it longer.',
        '## Make\n\nDesign your own.',
        '## Teacher notes\n\nOne small servo.'
      ].join('\n\n')
    };
    const { front, body } = frontOf(
      lessonFromFind(find, 'p2-arm-01', 'Our micro:bit instead of an Arduino.', ai)
    );
    const r = openDesignSchema.safeParse(front);
    expect(r.success ? null : r.error.issues).toBeNull();
    expect(front).toMatchObject({
      title: 'Lifting arm',
      grades: [5, 6],
      mechanism: 'lever',
      status: 'in_review',
      ai_generated: true
    });
    expect(front['source']).toMatchObject({ title: 'Cardboard arm: "pick and place"' });
    expect(body).toContain('## Modify\n\nMake it longer.');
    expect(body).not.toContain('To write');
  });

  it('checks ids and suggests a free one', () => {
    expect(designIdProblem('arm', new Set())).toMatch(/look like/);
    expect(designIdProblem('j-arm-01', new Set())).toMatch(/look like/);
    expect(designIdProblem('p1-arm-01', new Set(['p1-arm-01']))).toMatch(/already/);
    expect(designIdProblem('p1-arm-01', new Set())).toBeNull();
    expect(suggestDesignId(find, 2, new Set(['p2-arm-01']))).toBe('p2-arm-02');
  });

  it('shows published and withdrawn from the repository', () => {
    const adapted = { ...find, status: 'adapted' as const, lesson_id: 'p1-arm-01' };
    expect(shownStatus(adapted, new Set(), new Set())).toBe('adapted');
    expect(shownStatus(adapted, new Set(['p1-arm-01']), new Set())).toBe('published');
    expect(shownStatus(adapted, new Set(['p1-arm-01']), new Set(['p1-arm-01']))).toBe('withdrawn');
    expect(shownStatus(find, new Set(['p1-arm-01']), new Set())).toBe('accepted');
  });

  it('finds ids waiting in open pull requests', () => {
    const b = designBranch('p1-arm-01', new Date('2026-12-25T10:11:12Z'));
    expect(b).toBe('admin/open-design-p1-arm-01-20261225-101112');
    expect(waitingDesigns([b, 'admin/other'])).toEqual(new Set(['p1-arm-01']));
    expect(isReason('safety')).toBe(true);
    expect(isReason('toString')).toBe(false);
  });
});

describe('open design reviews (OD-a3b)', () => {
  it('ticks a lesson’s checklist plus the licence, credit and rules (as migration 0495)', async () => {
    const { CHECKLIST, OPEN_DESIGN, OPEN_DESIGN_CHECKLIST, pullsFor } = await import('./review');
    expect(OPEN_DESIGN_CHECKLIST.map((c) => c.key)).toEqual([
      ...CHECKLIST.map((c) => c.key),
      'licence_checked',
      'credit_right',
      'rules_kept'
    ]);
    expect(OPEN_DESIGN.type).toBe('open_design');
    expect(OPEN_DESIGN.path('p1-arm-01')).toBe('content/open-designs/p1-arm-01/index.md');
    const pull = { head: { ref: 'admin/open_design-p1-arm-01-20261225-101112' } };
    expect(pullsFor('open_design', [pull as never]).has('p1-arm-01')).toBe(true);
    expect(pullsFor('lesson', [pull as never]).size).toBe(0);
  });
});

describe('the finder in the back office (OD-b1)', () => {
  const run: FinderRun = {
    id: 'r1',
    started_at: '2026-12-26T10:00:00Z',
    finished_at: '2026-12-26T10:20:00Z',
    status: 'done',
    cap_cents: 500,
    cost_cents: 650,
    over_cap: true,
    seen: 40,
    saved: 20,
    skipped_licence: 9,
    skipped_duplicate: 3,
    skipped_off_topic: 5,
    skipped_over_limit: 3,
    rechecked: 2,
    flagged: 1,
    failure: null
  };

  it('sums up a run in one line', () => {
    expect(runLine(run)).toBe(
      '2026-12-26: 40 seen, 20 saved; skipped 9 for the licence, 3 already known, 5 off-topic, ' +
        '3 past the 20 best; rechecked 2, 1 flagged; R6.50 of R5.00 (over the cap).'
    );
    expect(runLine({ ...run, status: 'switched_off' })).toMatch(/switched off/);
    expect(runLine({ ...run, status: 'failed', failure: 'source' })).toMatch(/Failed \(source\)/);
  });

  it('puts the finder’s best ranked candidates first, then a person’s finds', () => {
    const ranked = rankCandidates([
      { ...find, id: 'person' },
      { ...find, id: 'low', rank: 2 },
      { ...find, id: 'high', rank: 9 }
    ]);
    expect(ranked.map((f) => f.id)).toEqual(['high', 'low', 'person']);
  });

  it('reads keywords one per line or with commas', () => {
    expect(parseKeywords('cardboard robot\npaper robot, cardboard robot,\n x \n')).toEqual([
      'cardboard robot',
      'paper robot'
    ]);
  });
});
