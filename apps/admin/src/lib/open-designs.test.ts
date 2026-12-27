import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { openDesignSchema } from '../../../web/src/opendesigns/schema';
import {
  designBranch,
  designIdProblem,
  type Find,
  isReason,
  LICENCES,
  lessonFromFind,
  makerEmail,
  type MakerNote,
  notesToDraft,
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

describe('courtesy notes (OD-19, OD-b2)', () => {
  const adapted = (id: string, licence: string | null, contact: string | null): Find => ({
    ...find,
    id,
    licence,
    permission: licence ? null : 'By email',
    status: 'adapted',
    lesson_id: `p1-arm-0${id}`,
    maker_contact: contact
  });
  const note = (findId: string, status: MakerNote['status']): MakerNote => ({
    item_id: `i${findId}`,
    kind: 'designer_note',
    find_id: findId,
    link: '',
    status,
    recipient: 'a@example.org',
    created_at: '',
    sent_at: null,
    replies: 0
  });

  it('reads the first email in a public contact', () => {
    expect(makerEmail('Ada <Ada.M@Example.org>, @ada on social')).toBe('ada.m@example.org');
    expect(makerEmail('@ada on social')).toBeNull();
    expect(makerEmail(null)).toBeNull();
  });

  it('drafts only for published CC designs with an email and no note yet', () => {
    const finds = [
      adapted('1', 'CC BY 4.0', 'a@example.org'),
      adapted('2', 'CC BY 4.0', 'a@example.org'),
      adapted('3', null, 'a@example.org'),
      adapted('4', 'CC BY 4.0', 'no email'),
      adapted('5', 'CC BY 4.0', 'a@example.org'),
      adapted('6', 'CC BY 4.0', 'a@example.org')
    ];
    const published = new Set(['p1-arm-01', 'p1-arm-02', 'p1-arm-03', 'p1-arm-04', 'p1-arm-06']);
    const withdrawn = new Set(['p1-arm-06']);
    const due = notesToDraft(finds, published, withdrawn, [
      note('2', 'sent'),
      note('1', 'discarded')
    ]);
    expect(due.map((f) => f.id)).toEqual(['1']);
  });
});
