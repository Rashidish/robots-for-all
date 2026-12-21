// Content → Learning paths (learn your way LW-c1b): paths are reviewed with their own checklist,
// have no build test, and can be withdrawn; the merge check accepts only a status-only change.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { possibleDecisions } from './kinds';
import { makePathKind, PATH } from './paths';
import type { GitHub } from './github';
import { mergeIfReady } from './merge';
import { withdrawTypesFor } from './roles';
import { checkWithdrawn } from '../../../../packages/settings/src/withdrawn';

const root = join(import.meta.dirname, '../../../../');
const FILE = 'content/paths/robot-pet/path.json';
const path = readFileSync(join(root, FILE), 'utf8');
const english = JSON.parse(readFileSync(join(root, 'content/i18n/en.json'), 'utf8')) as Record<
  string,
  string
>;
const APP = 'robots-for-all-back-office[bot]';

const pr = (before: string, head: string) => {
  const gh = {
    getPull: async () => ({
      number: 12,
      html_url: 'https://github.com/x/y/pull/12',
      title: 'approved',
      state: 'open',
      user: { login: APP },
      head: { ref: 'admin/path-x-20261215-180000', sha: 'head-sha' },
      base: { ref: 'main' }
    }),
    pullFiles: async () => [{ filename: FILE, status: 'modified' }],
    readFile: async (_p: string, ref: string) => ({
      text: ref === 'main' ? before : head,
      sha: ref
    }),
    checks: async () => 'passed',
    merge: async () => undefined
  } as unknown as GitHub;
  return gh;
};
const decided = async () => true;

describe('Content → Learning paths', () => {
  it('reads a path with its English name, never offering a build test', () => {
    const p = makePathKind(english).summarise('robot-pet', path);
    expect(p).toMatchObject({
      id: 'robot-pet',
      title: 'Build a robot pet in 6 sessions',
      level: 'builder',
      kit: 'cardboard',
      buildTestedBy: 'n/a'
    });
    expect(p.lessons).toHaveLength(6);
    expect(possibleDecisions({ ...p, status: 'in_review', reviewedBy: null })).toEqual([
      'approved',
      'changes_requested'
    ]);
    // The same keys as the database's checklist (migration 0312).
    expect(PATH.checklist.map((c) => c.key)).toEqual([
      'order_right',
      'ends_in_something',
      'level_right',
      'kit_right',
      'plain_words'
    ]);
    expect(PATH.path('first-ai-robot')).toBe('content/paths/first-ai-robot/path.json');
  });

  it('an approval merges only when nothing but the status lines changed', async () => {
    const p = { ...PATH.summarise('robot-pet', path), status: 'in_review' as const };
    const approved = PATH.withStatus(path, PATH.after(p, 'approved', 'Reviewer 3'));
    expect(approved).toMatch(/"status": "published"/);
    expect(approved).toMatch(/"reviewed_by": "Reviewer 3"/);
    expect((await mergeIfReady(pr(path, approved), 12, { appLogin: APP, decided })).ok).toBe(true);
    const sneaky = approved.replace('"p1-wheel-01"', '"p1-crank-01"');
    expect((await mergeIfReady(pr(path, sneaky), 12, { appLogin: APP, decided })).ok).toBe(false);
  });

  it('paths can be withdrawn by owners and reviewers', () => {
    const item = { type: 'path', id: 'robot-pet', reason: 'Out of date now', since: '2026-12-19' };
    expect(checkWithdrawn({ items: [item] })).toEqual([]);
    expect(checkWithdrawn({ items: [{ ...item, id: 'Robot pet' }] })).toHaveLength(1);
    expect(withdrawTypesFor(['reviewer'])).toContain('path');
    expect(withdrawTypesFor(['competition_manager'])).not.toContain('path');
  });
});
