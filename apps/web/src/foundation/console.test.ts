import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { auditKey, colourProblems, type MyFoundation, stageOf } from './console';

const base: MyFoundation = {
  id: 'f',
  name: 'Ubuntu Robotics Trust',
  role: 'admin',
  verified: true,
  mfa_needed: false,
  centres: 0,
  classes: 0,
  staff: 1
};

describe('Foundation console (FO-a2)', () => {
  it('asks for the authenticator app first, then waits for verification', () => {
    expect(stageOf({ ...base, mfa_needed: true, verified: false })).toBe('mfa');
    expect(stageOf({ ...base, verified: false })).toBe('unverified');
    expect(stageOf(base)).toBe('admin');
    expect(stageOf({ ...base, role: 'facilitator' })).toBe('facilitator');
    expect(stageOf({ ...base, role: 'content_checker' })).toBe('staff');
  });

  it('explains colours that are badly written or too light on white', () => {
    expect(colourProblems(['#005f73', '', '005f73', '#ffd166'])).toEqual([
      null,
      null,
      'format',
      'contrast'
    ]);
  });

  it('has words for every audit action the database writes (migration 0161)', () => {
    const words = en as Record<string, string>;
    for (const action of [
      'foundation.branding_set',
      'foundation.centre_saved',
      'foundation.centre_removed',
      'foundation.class_made',
      'foundation.class_moved',
      'foundation.staff_invited',
      'foundation.staff_insert',
      'foundation.staff_update',
      'foundation.staff_delete',
      // FO-b1 (migration 0162)
      'foundation.programme_saved',
      'foundation.programme_lessons',
      'foundation.programme_assigned',
      'foundation.programme_unassigned',
      'foundation.programme_removed',
      // FO-c1 (migration 0164)
      'foundation.lesson_saved',
      'foundation.lesson_signed_off',
      'foundation.lesson_unpublished',
      'foundation.lesson_removed'
    ])
      expect(words[auditKey(action)], action).toBeTruthy();
  });
});
