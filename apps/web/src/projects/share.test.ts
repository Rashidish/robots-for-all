import { describe, expect, it } from 'vitest';
import {
  actions,
  draftFrom,
  emptyDraft,
  type Mine,
  newProjectId,
  payload,
  problems,
  reasonHint,
  reasonKey
} from './share';

const ready = () => ({
  ...emptyDraft(),
  title: '  Waving   rhino ',
  description: 'A cardboard rhino that waves its head.',
  grades: [5, 4],
  parts: [{ part: 'cardboard-thick', qty: 2 }],
  safety_notes: ['Ask an adult to cut the slots.', ' '],
  photo_items: ['p1'],
  code_item: 'c1',
  steps: [
    { body: 'Cut out the parts.', photo_item: 'p1' },
    { body: '', photo_item: null }
  ],
  credit_name: 'Mr Maker'
});

describe('the share form (PL-1)', () => {
  it('lists what is missing, by kind of maker', () => {
    expect(problems(emptyDraft(), true, false)).toEqual([
      'project_need_title',
      'project_need_description',
      'project_need_grades',
      'project_need_parts',
      'project_need_safety',
      'project_need_steps',
      'project_need_photo',
      'project_need_licence'
    ]);
    expect(problems(ready(), true, true)).toEqual([]);
    expect(problems({ ...ready(), credit_name: '' }, false, true)).toEqual(['project_need_credit']);
    expect(problems({ ...ready(), photo_items: [] }, false, true)).toEqual([]);
  });

  it('sends tidy words; adults send no hand-in files', () => {
    const learner = payload(ready(), true);
    expect(learner).toMatchObject({
      title: 'Waving rhino',
      grades: [4, 5],
      safety_notes: ['Ask an adult to cut the slots.'],
      steps: [{ body: 'Cut out the parts.', photo_item: 'p1' }],
      photo_items: ['p1'],
      code_item: 'c1'
    });
    expect(learner).not.toHaveProperty('credit_name');
    const adult = payload(ready(), false);
    expect(adult).toMatchObject({ photo_items: [], code_item: null, credit_name: 'Mr Maker' });
    expect(adult['steps']).toEqual([{ body: 'Cut out the parts.', photo_item: null }]);
  });

  it('sends the hand-in’s circuit for a learner only (electronics lab EL-i3a)', () => {
    const d = { ...ready(), circuit_item: 'e1' };
    expect(payload(d, true)['circuit_item']).toBe('e1');
    expect(payload(d, false)['circuit_item']).toBeNull();
    expect(draftFrom({ circuit_item: 'e1' }).circuit_item).toBe('e1');
    expect(reasonHint('circuit')).toBe('your turn');
  });

  it('opens a saved project again', () => {
    const d = draftFrom({ title: 'Rhino', grades: [4], steps: [], safety_notes: [] });
    expect(d.title).toBe('Rhino');
    expect(d.steps).toEqual([{ body: '', photo_item: null }]);
    expect(d.safety_notes).toEqual(['']);
  });

  it('makes 32-character ids', () => {
    expect(newProjectId((a) => a.fill(171))).toBe('ab'.repeat(16));
  });
});

describe('My projects (PL-9, PL-21)', () => {
  const mine = (over: Partial<Mine> = {}): Mine => ({
    id: 'x',
    title: 'Rhino',
    status: 'changes_requested',
    version: 1,
    reasons: ['name'],
    shared_at: '2026-12-09T10:00:00Z',
    published_at: null,
    appeal_used: false,
    ...over
  });

  it('changes and appeals only when they make sense', () => {
    expect(actions(mine())).toEqual({ change: true, appeal: true, withdraw: true });
    expect(actions(mine({ appeal_used: true })).appeal).toBe(false);
    expect(actions(mine({ reasons: ['parent'] })).appeal).toBe(false);
    expect(actions(mine({ status: 'declined', reasons: ['unsafe_design'] }))).toEqual({
      change: false,
      appeal: true,
      withdraw: true
    });
    expect(actions(mine({ status: 'published', reasons: [] }))).toEqual({
      change: false,
      appeal: false,
      withdraw: true
    });
  });

  it('gives every reason words and a picture hint', () => {
    expect(reasonKey('face')).toBe('project_reason_face');
    expect(reasonKey('something_new')).toBe('project_reason_other');
    expect(reasonHint('face')).toBe('look here');
    expect(reasonHint('unsafe_part')).toBe('help');
    expect(reasonHint('name')).toBe('your turn');
    expect(reasonHint('low_confidence')).toBe('review');
  });
});
