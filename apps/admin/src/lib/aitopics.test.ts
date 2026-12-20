// Content → Understand AI (AI Lab AI-f2b): topics are reviewed with their own checklist, have no
// build test, and can be withdrawn; the merge check accepts only a status-only change.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { possibleDecisions } from './kinds';
import { AI_TOPIC } from './aitopics';
import type { GitHub } from './github';
import { mergeIfReady } from './merge';
import { withdrawTypesFor } from './roles';
import { checkWithdrawn } from '../../../../packages/settings/src/withdrawn';

const root = join(import.meta.dirname, '../../../../');
const TOPIC = 'content/ai/what-ai-is/index.md';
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
      head: { ref: 'admin/ai_topic-x-20261215-180000', sha: 'head-sha' },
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

describe('Content → Understand AI', () => {
  it('reads a topic, never offering a build test; the safe habits are on the checklist', () => {
    const t = AI_TOPIC.summarise('what-ai-is', topic);
    expect(t).toMatchObject({
      id: 'what-ai-is',
      title: "What AI is (and isn't)",
      family: 'inside',
      buildTestedBy: 'n/a'
    });
    expect(possibleDecisions({ ...t, status: 'in_review', reviewedBy: null })).toEqual([
      'approved',
      'changes_requested'
    ]);
    // The same keys as the database's checklist (migration 0278).
    expect(AI_TOPIC.checklist.map((c) => c.key)).toEqual([
      'explains_right',
      'safe_habits',
      'no_brands',
      'picture_no_words',
      'age_language',
      'caps',
      'history',
      'ai_read'
    ]);
    expect(AI_TOPIC.path('how-ai-learns')).toBe('content/ai/how-ai-learns/index.md');
  });

  it('an approval merges only when nothing but the status lines changed', async () => {
    const t = { ...AI_TOPIC.summarise('what-ai-is', topic), status: 'in_review' as const };
    const approved = AI_TOPIC.withStatus(topic, AI_TOPIC.after(t, 'approved', 'Reviewer 3'));
    expect(approved).toMatch(/^status: published$/m);
    expect(approved).toMatch(/^reviewed_by: .*Reviewer 3/m);
    expect((await mergeIfReady(pr(topic, approved), 12, { appLogin: APP, decided })).ok).toBe(true);
    const sneaky = approved.replace("title: What AI is (and isn't)", 'title: AI');
    expect((await mergeIfReady(pr(topic, sneaky), 12, { appLogin: APP, decided })).ok).toBe(false);
  });

  it('topics can be withdrawn by owners and reviewers', () => {
    const item = {
      type: 'ai_topic',
      id: 'how-ai-learns',
      reason: 'Out of date now',
      since: '2026-12-15'
    };
    expect(checkWithdrawn({ items: [item] })).toEqual([]);
    expect(checkWithdrawn({ items: [{ ...item, id: 'How AI learns' }] })).toHaveLength(1);
    expect(withdrawTypesFor(['reviewer'])).toContain('ai_topic');
    expect(withdrawTypesFor(['competition_manager'])).not.toContain('ai_topic');
  });
});
