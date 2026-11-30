// Content → Electronics (electronics spec EL-15): topics and maps are reviewed with electrical
// safety on their checklists, have no build test, and can be withdrawn; the merge check accepts
// only a status-only change.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { possibleDecisions } from './kinds';
import { ELECTRONICS, ELECTRONICS_MAP, summariseMap } from './electronics';
import type { GitHub } from './github';
import { mergeIfReady } from './merge';
import { withdrawTypesFor } from './roles';
import { checkWithdrawn } from '../../../../packages/settings/src/withdrawn';

const root = join(import.meta.dirname, '../../../../');
const TOPIC = 'content/electronics/led/index.md';
const MAP = 'content/electronics/maps/two-wheel-car/map.json';
const topic = readFileSync(join(root, TOPIC), 'utf8');
const map = readFileSync(join(root, MAP), 'utf8');
const APP = 'robots-for-all-back-office[bot]';

const pr = (path: string, type: string, before: string, head: string) => {
  const merged: string[] = [];
  const gh = {
    getPull: async () => ({
      number: 12,
      html_url: 'https://github.com/x/y/pull/12',
      title: 'approved',
      state: 'open',
      user: { login: APP },
      head: { ref: `admin/${type}-x-20261129-180000`, sha: 'head-sha' },
      base: { ref: 'main' }
    }),
    pullFiles: async () => [{ filename: path, status: 'modified' }],
    readFile: async (_p: string, ref: string) => ({
      text: ref === 'main' ? before : head,
      sha: ref
    }),
    checks: async () => 'passed',
    merge: async (_n: number, sha: string) => void merged.push(sha)
  } as unknown as GitHub;
  return { gh, merged };
};
const decided = async () => true;

describe('Content → Electronics', () => {
  it('reads a topic, never offering a build test; electrical safety is on the checklist', () => {
    const t = ELECTRONICS.summarise('led', topic);
    expect(t).toMatchObject({
      id: 'led',
      title: 'LED (light)',
      family: 'muscles',
      buildTestedBy: 'n/a'
    });
    expect(possibleDecisions({ ...t, status: 'in_review', reviewedBy: null })).toEqual([
      'approved',
      'changes_requested'
    ]);
    expect(ELECTRONICS.checklist.map((c) => c.key)).toContain('electrical_safety');
    expect(ELECTRONICS.list.skip).toEqual(['maps']);
  });

  it('reads a map: its parts and placeholders', () => {
    const m = summariseMap('two-wheel-car', map);
    expect(m).toMatchObject({ title: 'Two-wheel car', parts: 11, buildTestedBy: 'n/a' });
    expect(m.placeholders).toBe(0);
    const waiting = JSON.parse(map) as { hotspots: { topic: string | null; planned?: string }[] };
    const first = waiting.hotspots[0];
    if (first) Object.assign(first, { topic: null, planned: 'microcontroller' });
    expect(summariseMap('two-wheel-car', JSON.stringify(waiting)).placeholders).toBe(1);
    expect(ELECTRONICS_MAP.checklist.map((c) => c.key)).toEqual([
      'parts_right',
      'all_families',
      'electrical_safety',
      'picture_no_words',
      'list_alone',
      'history',
      'ai_read'
    ]);
  });

  it('approving a map changes only its status lines, and the merge check accepts only that', async () => {
    const m = summariseMap('two-wheel-car', map);
    const approved = ELECTRONICS_MAP.withStatus(
      map,
      ELECTRONICS_MAP.after(m, 'approved', 'Reviewer 3')
    );
    expect(JSON.parse(approved)).toMatchObject({ status: 'published', reviewed_by: 'Reviewer 3' });
    expect(ELECTRONICS_MAP.onlyStatusChanged(map, approved)).toBe(true);
    const ok = pr(MAP, 'electronics_map', map, approved);
    expect((await mergeIfReady(ok.gh, 12, { appLogin: APP, decided })).ok).toBe(true);
    const sneaky = pr(MAP, 'electronics_map', map, approved.replace('Two-wheel car', 'Car'));
    const r = await mergeIfReady(sneaky.gh, 12, { appLogin: APP, decided });
    expect(r.waiting.join('; ')).toContain('more than the status lines');
  });

  it('a topic approval merges only when nothing but the status lines changed', async () => {
    const t = { ...ELECTRONICS.summarise('led', topic), status: 'in_review' as const };
    const approved = ELECTRONICS.withStatus(topic, ELECTRONICS.after(t, 'approved', 'Reviewer 3'));
    expect(approved).toMatch(/^status: published$/m);
    const ok = pr(TOPIC, 'electronics', topic, approved);
    expect((await mergeIfReady(ok.gh, 12, { appLogin: APP, decided })).ok).toBe(true);
    const sneaky = pr(
      TOPIC,
      'electronics',
      topic,
      approved.replace('title: LED (light)', 'title: Lamp')
    );
    expect((await mergeIfReady(sneaky.gh, 12, { appLogin: APP, decided })).ok).toBe(false);
  });

  it('topics and maps can be withdrawn by owners and reviewers', () => {
    for (const type of ['electronics', 'electronics_map'] as const) {
      const item = { type, id: 'led', reason: 'Wrong picture on it', since: '2026-11-29' };
      expect(checkWithdrawn({ items: [item] })).toEqual([]);
      expect(checkWithdrawn({ items: [{ ...item, id: 'LED!' }] })).toHaveLength(1);
    }
    expect(withdrawTypesFor(['reviewer'])).toEqual(
      expect.arrayContaining(['electronics', 'electronics_map', 'machine'])
    );
    expect(withdrawTypesFor(['competition_manager'])).toEqual(['world', 'season']);
  });
});
