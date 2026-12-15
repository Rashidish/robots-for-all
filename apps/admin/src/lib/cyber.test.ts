// Content → Cyber (cyber spec CY-a2): topics are reviewed with the safe help steps on their
// checklist, have no build test, and can be withdrawn; the merge check accepts only a status-only
// change.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { possibleDecisions } from './kinds';
import { CYBER } from './cyber';
import type { GitHub } from './github';
import { mergeIfReady } from './merge';
import { withdrawTypesFor } from './roles';
import { checkWithdrawn } from '../../../../packages/settings/src/withdrawn';

const root = join(import.meta.dirname, '../../../../');
const TOPIC = 'content/cyber/one-time-codes/index.md';
const topic = readFileSync(join(root, TOPIC), 'utf8');
const APP = 'robots-for-all-back-office[bot]';

const pr = (before: string, head: string) => {
  const gh = {
    getPull: async () => ({
      number: 12,
      html_url: 'https://github.com/x/y/pull/12',
      title: 'approved',
      state: 'open',
      user: { login: APP },
      head: { ref: 'admin/cyber-x-20261215-180000', sha: 'head-sha' },
      base: { ref: 'main' }
    }),
    pullFiles: async () => [{ filename: TOPIC, status: 'modified' }],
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

describe('Content → Cyber', () => {
  it('reads a topic, never offering a build test; the safe help steps are on the checklist', () => {
    const t = CYBER.summarise('one-time-codes', topic);
    expect(t).toMatchObject({
      id: 'one-time-codes',
      title: 'One-time codes',
      family: 'accounts',
      buildTestedBy: 'n/a'
    });
    expect(possibleDecisions({ ...t, status: 'in_review', reviewedBy: null })).toEqual([
      'approved',
      'changes_requested'
    ]);
    // The same keys as the database's checklist (migration 0207).
    expect(CYBER.checklist.map((c) => c.key)).toEqual([
      'explains_right',
      'safe_steps',
      'no_real_numbers',
      'picture_no_words',
      'age_language',
      'caps',
      'history',
      'ai_read'
    ]);
    expect(CYBER.path('sim-swap')).toBe('content/cyber/sim-swap/index.md');
  });

  it('an approval merges only when nothing but the status lines changed', async () => {
    const t = { ...CYBER.summarise('one-time-codes', topic), status: 'in_review' as const };
    const approved = CYBER.withStatus(topic, CYBER.after(t, 'approved', 'Reviewer 3'));
    expect(approved).toMatch(/^status: published$/m);
    expect(approved).toMatch(/^reviewed_by: .*Reviewer 3/m);
    expect((await mergeIfReady(pr(topic, approved), 12, { appLogin: APP, decided })).ok).toBe(true);
    const sneaky = approved.replace('title: One-time codes', 'title: Codes');
    expect((await mergeIfReady(pr(topic, sneaky), 12, { appLogin: APP, decided })).ok).toBe(false);
  });

  it('topics can be withdrawn by owners and reviewers', () => {
    const item = {
      type: 'cyber',
      id: 'sim-swap',
      reason: 'Help steps out of date',
      since: '2026-12-15'
    };
    expect(checkWithdrawn({ items: [item] })).toEqual([]);
    expect(checkWithdrawn({ items: [{ ...item, id: 'SIM swap' }] })).toHaveLength(1);
    expect(withdrawTypesFor(['reviewer'])).toContain('cyber');
    expect(withdrawTypesFor(['competition_manager'])).not.toContain('cyber');
  });
});
