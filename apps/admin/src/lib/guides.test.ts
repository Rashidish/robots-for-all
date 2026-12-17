import { describe, expect, it } from 'vitest';
import {
  GUIDE,
  GUIDE_CHECKLIST,
  guideLanguages,
  guidePath,
  makeGuideKind,
  splitGuideId,
  summariseGuide
} from './guides';
import { possibleDecisions } from './kinds';
import { mergeIfReady } from './merge';
import type { GitHub } from './github';
import en from '../../../../content/i18n/en.json';
import text from '../../../../content/guides/lab/add-part.json?raw';

const english = en as Record<string, string>;

describe('guides in the back office (guides GD-a2)', () => {
  it('names a guide "<tool>-<file>" and finds its file', () => {
    expect(splitGuideId('lab-add-part')).toEqual({ tool: 'lab', file: 'add-part' });
    expect(splitGuideId('lab')).toBeNull();
    expect(splitGuideId('Lab-add-part')).toBeNull();
    expect(guidePath('lab-connect-wire')).toBe('content/guides/lab/connect-wire.json');
    expect(() => guidePath('../x')).toThrow();
    expect(GUIDE.list).toEqual({ folder: 'content/guides', entries: 'nested-json-files' });
  });

  it('summarises a guide: its kind, stage, steps and every word in order', () => {
    const g = summariseGuide('lab-add-part', text, english);
    expect(g).toMatchObject({
      id: 'lab-add-part',
      tool: 'lab',
      kind: 'task',
      stage: 1,
      doneWhen: 'part',
      steps: 3,
      status: 'in_review',
      reviewedBy: null,
      buildTestedBy: 'n/a',
      title: english['guide_lab_part_title']
    });
    expect(g.words.map((w) => w.where)).toEqual([
      'Title',
      'Step 1: tray',
      'Step 2: library',
      'Step 3: board',
      'Hint: tray'
    ]);
    expect(GUIDE.summarise('lab-add-part', text).title).toBe('lab-add-part');
  });

  it('shows the words in each language and flags those still in English', () => {
    const g = summariseGuide('lab-add-part', text, english);
    const [zu] = guideLanguages(g, [
      { code: 'zu', name: 'isiZulu', words: { guide_lab_part_title: 'Engeza ingxenye', x: 1 } }
    ]);
    expect(zu?.missing).toBe(4);
    expect(zu?.words[0]).toMatchObject({ where: 'Title', text: 'Engeza ingxenye' });
    expect(zu?.words[1]?.text).toBeNull();
  });

  it('approving publishes it with the reviewer; only the status lines change', () => {
    const kind = makeGuideKind(english);
    const after = kind.after(summariseGuide('lab-add-part', text), 'approved', 'R. Reviewer');
    const out = kind.withStatus(text, after);
    expect(JSON.parse(out)).toMatchObject({ status: 'published', reviewed_by: 'R. Reviewer' });
    expect(kind.onlyStatusChanged(text, out)).toBe(true);
    expect(kind.onlyStatusChanged(text, out.replace('"tray"', '"board"'))).toBe(false);
    expect(possibleDecisions(summariseGuide('lab-add-part', text))).not.toContain('build_tested');
    expect(GUIDE_CHECKLIST.map((c) => c.key)).toEqual([
      'controls_right',
      'plain_words',
      'stage_right',
      'child_safe'
    ]);
  });

  it('the back office merges a status-only change to a guide (ADR-0012)', async () => {
    const path = 'content/guides/lab/add-part.json';
    const head = GUIDE.withStatus(text, { status: 'published', reviewedBy: 'Reviewer 3' });
    const merged: string[] = [];
    const APP = 'robots-for-all-back-office[bot]';
    const gh = {
      getPull: async () => ({
        number: 12,
        html_url: 'https://github.com/Rashidish/robots-for-all/pull/12',
        title: 'Add a part (lab-add-part): approved',
        state: 'open',
        user: { login: APP },
        head: { ref: 'admin/guide-lab-add-part-20261217-150000', sha: 'head-sha' },
        base: { ref: 'main' }
      }),
      pullFiles: async () => [{ filename: path, status: 'modified' }],
      readFile: async (_p: string, ref: string) => ({
        text: ref === 'main' ? text : head,
        sha: ref
      }),
      checks: async () => 'passed',
      merge: async (_n: number, sha: string) => void merged.push(sha)
    } as unknown as GitHub;
    const r = await mergeIfReady(gh, 12, { appLogin: APP, decided: async () => true });
    expect(r.ok).toBe(true);
    expect(merged).toEqual(['head-sha']);
  });
});
