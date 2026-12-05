// Content → Assessment (ASM-2b): a decision changes only a pack's or rubric's own status lines, and
// the merge check never lets a pull request that changes a rule's "status" merge by itself.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GitHub } from './github';
import { possibleDecisions } from './kinds';
import { checkMerge } from './merge';
import {
  ASSESSMENT_PACK,
  makeRubricKind,
  onlyTopStatusChanged,
  packPath,
  rubricPath,
  summarisePack,
  withTopStatus
} from './packs';
import { readItems } from './review';

const senior = readFileSync('content/assessment-packs/senior/2027.json', 'utf8');
const rubric = readFileSync('content/assessment-packs/rubrics/coding-practical.json', 'utf8');
const en = JSON.parse(readFileSync('content/i18n/en.json', 'utf8')) as Record<string, string>;

describe('Content → Assessment', () => {
  it('maps ids to files', () => {
    expect(packPath('senior-2027')).toBe('content/assessment-packs/senior/2027.json');
    expect(() => packPath('rubrics-coding')).toThrow(/not an assessment pack id/);
    expect(rubricPath('coding-practical')).toBe(
      'content/assessment-packs/rubrics/coding-practical.json'
    );
  });

  it('reads a pack: schemes, pending rules, no build test', () => {
    const p = summarisePack('senior-2027', senior);
    expect(p).toMatchObject({
      id: 'senior-2027',
      title: 'senior phase, 2027',
      status: 'in_review',
      buildTestedBy: 'n/a',
      grades: [7, 8, 9],
      kind: 'marks'
    });
    expect(p.schemes.map((s) => [s.id, s.default])).toEqual([
      ['caps-2025', true],
      ['caps-2024', false]
    ]);
    expect(p.pending).toBeGreaterThanOrEqual(2);
    expect(possibleDecisions(p)).toContain('approved');
  });

  it('reads a rubric with its English title', () => {
    const kind = makeRubricKind(en);
    const r = kind.summarise('coding-practical', rubric);
    expect(r.title).toBe(en['rubric_coding']);
    expect(r.criteria).toBeGreaterThanOrEqual(2);
  });

  it('approving changes only the top-level lines; a rule inside stays pending', () => {
    const p = summarisePack('senior-2027', senior);
    const approved = withTopStatus(senior, ASSESSMENT_PACK.after(p, 'approved', 'Reviewer 3'));
    const parsed = JSON.parse(approved) as {
      status: string;
      reviewed_by: string;
      schemes: { source: { status: string } }[];
    };
    expect(parsed).toMatchObject({ status: 'published', reviewed_by: 'Reviewer 3' });
    expect(parsed.schemes.every((s) => s.source.status === 'pending')).toBe(true);
    expect(onlyTopStatusChanged(senior, approved)).toBe(true);
    expect(() => withTopStatus('{\n    "status": "draft"\n}', { status: 'published' })).toThrow(
      /no top-level "status"/
    );
  });

  it('the merge check refuses a change to a nested status, or anything else', () => {
    const confirmed = senior.replace('"status": "pending"', '"status": "confirmed"');
    expect(confirmed).not.toBe(senior);
    expect(onlyTopStatusChanged(senior, confirmed)).toBe(false);
    expect(onlyTopStatusChanged(senior, senior.replace('"weight": 60', '"weight": 70'))).toBe(
      false
    );
    expect(onlyTopStatusChanged(senior, `${senior}\n`)).toBe(false);
  });

  it('lists packs from each phase folder, leaving out the rubrics folder', async () => {
    const files: Record<string, string> = {
      'content/assessment-packs/senior/2027.json': senior,
      'content/assessment-packs/senior/2028.json': senior.replace('"year": 2027', '"year": 2028')
    };
    const gh = {
      listDirs: async () => ['rubrics', 'senior'],
      listDir: async (path: string) =>
        path.endsWith('/senior')
          ? [
              { name: '2027.json', path: '' },
              { name: '2028.json', path: '' },
              { name: 'README.md', path: '' }
            ]
          : [{ name: 'coding-practical.json', path: '' }],
      readFile: async (path: string) => {
        const text = files[path];
        if (text === undefined) throw new Error(`read ${path}`);
        return { text, sha: 'x' };
      }
    } as unknown as GitHub;
    expect((await readItems(gh, ASSESSMENT_PACK)).map((p) => p.id)).toEqual([
      'senior-2027',
      'senior-2028'
    ]);
  });

  it('auto-merges a pack pull request only when just the top-level lines change', async () => {
    const path = 'content/assessment-packs/senior/2027.json';
    const gh = (after: string) =>
      ({
        getPull: async () => ({
          number: 1,
          state: 'open',
          title: 't',
          user: { login: 'app[bot]' },
          head: { sha: 'h', ref: 'admin/x' },
          base: { ref: 'main' },
          html_url: 'u'
        }),
        pullFiles: async () => [{ filename: path, status: 'modified' }],
        readFile: async (_p: string, ref?: string) => ({
          text: ref === 'h' ? after : senior,
          sha: 'x'
        }),
        checks: async () => 'passed'
      }) as unknown as GitHub;
    const opts = { appLogin: 'app[bot]', decided: async () => true };
    const approved = withTopStatus(senior, { status: 'published', reviewedBy: 'Reviewer 3' });
    expect((await checkMerge(gh(approved), 1, opts)).ok).toBe(true);
    const confirmed = approved.replace('"status": "pending"', '"status": "confirmed"');
    const r = await checkMerge(gh(confirmed), 1, opts);
    expect(r.ok).toBe(false);
    expect(r.waiting.join()).toMatch(/more than the status lines/);
  });
});
