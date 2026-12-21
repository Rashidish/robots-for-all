// QUEUE-1 (owner, 2026-12-21: no item goes missing). docs/next.md is worked by four lanes at once
// and edited by the planning chat; a combined PR (#716) once dropped unbuilt items from it. This
// test compares docs/next.md with the base branch and fails when an unticked item (a `- [ ]` line
// with a bold ID) disappears or loses its ID without being ticked. A line may move anywhere in the
// file. An item leaves the queue unticked only when a line names it as removed on purpose:
//   - Removed **<ID>**: <why, and who decided>
//
// The base is the commit in QUEUE_BASE (CI fetches the PR's base branch, or the commit before a
// push to main, or "none" when a push has no commit before it); locally it is origin/main when there is one, and the comparison is skipped when
// neither is available.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const FILE = 'docs/next.md';

export interface Item {
  id: string;
  ticked: boolean;
  line: number;
}

// `- [ ] **ID: words**`, `1. - [x] **ID** words`, `- [ ] ⏸ **ID: words**`, at any indent.
const ITEM = /^\s*(?:\d+\.\s+)?[-*]\s+\[( |x|X)\]\s+(?:⏸\s*)?\*\*([^*]+?)\*\*/;
const REMOVED = /^\s*[-*]\s+Removed\s+\*\*([^*]+?)\*\*/i;

/** An item's ID: its bold words up to the first colon, spaces tidied. */
export const idOf = (bold: string) => (bold.split(':')[0] ?? '').replace(/\s+/g, ' ').trim();

/** Every checkbox line with a bold ID, ticked or not. Lines inside code fences are left out. */
export function items(text: string): Item[] {
  const out: Item[] = [];
  let fence = false;
  text.split('\n').forEach((raw, i) => {
    if (/^\s*```/.test(raw)) fence = !fence;
    if (fence) return;
    const m = ITEM.exec(raw);
    if (m) out.push({ id: idOf(m[2] ?? ''), ticked: m[1] !== ' ', line: i + 1 });
  });
  return out;
}

/** IDs named on a `- Removed **ID**: …` line. */
export function removed(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.split('\n')) {
    const m = REMOVED.exec(raw);
    if (m) out.add(idOf(m[1] ?? ''));
  }
  return out;
}

/**
 * The base's unticked items that the head lost: each unticked item in the base must still be in
 * the head under the same ID, ticked or not (counted, so two "Owner review" stops stay two), or be
 * named as removed.
 */
export function missing(base: string, head: string): Item[] {
  const have = new Map<string, number>();
  for (const it of items(head)) have.set(it.id, (have.get(it.id) ?? 0) + 1);
  const gone = removed(head);
  const lost: Item[] = [];
  for (const it of items(base).filter((x) => !x.ticked)) {
    if (gone.has(it.id)) continue;
    const n = have.get(it.id) ?? 0;
    if (n > 0) have.set(it.id, n - 1);
    else lost.push(it);
  }
  return lost;
}

function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
  } catch {
    return null;
  }
}

function baseText(): { ref: string; text: string | null } | null {
  const ref = process.env.QUEUE_BASE;
  if (ref === 'none') return null; // a new branch pushed with no commit before it
  if (ref) return { ref, text: git('show', `${ref}:${FILE}`) };
  const local = git('rev-parse', '--verify', '--quiet', 'origin/main');
  if (!local) return null;
  return { ref: 'origin/main', text: git('show', `origin/main:${FILE}`) };
}

describe('the queue check (QUEUE-1)', () => {
  const base = [
    '## Lanes',
    '1. - [ ] **QUEUE-1: no item goes missing** (owner)',
    '## Queue',
    '- [ ] **AP-a: access tiers** (spec)',
    '  - [ ] ⏸ **Owner review**, then a pilot.',
    '- [ ] ⏸ **Owner review**, then a rehearsal.',
    '    - [ ] k3i onwards: no bold ID, not checked',
    '- [x] **AP-0: done before** (2026-12-01, #1)',
    '```',
    '- [ ] **IN-FENCE: an example in a code block**',
    '```'
  ].join('\n');

  it('reads IDs, ticks and stops', () => {
    expect(items(base).map((i) => [i.id, i.ticked])).toEqual([
      ['QUEUE-1', false],
      ['AP-a', false],
      ['Owner review', false],
      ['Owner review', false],
      ['AP-0', true]
    ]);
  });

  it('passes when nothing changes, an item moves, is ticked or is reworded after its ID', () => {
    expect(missing(base, base)).toEqual([]);
    const moved = base
      .replace('- [ ] **AP-a: access tiers** (spec)\n', '')
      .replace('## Lanes\n', '## Lanes\n- [ ] **AP-a: access tiers, new words** (spec)\n');
    expect(missing(base, moved)).toEqual([]);
    expect(missing(base, base.replace('1. - [ ] **QUEUE-1', '1. - [x] **QUEUE-1'))).toEqual([]);
    expect(
      missing(base, base.replace('**AP-a: access tiers**', '**AP-a: tiers and the profile**'))
    ).toEqual([]);
  });

  it('passes when a ticked item goes, or the dropped item is named as removed', () => {
    expect(
      missing(base, base.replace('- [x] **AP-0: done before** (2026-12-01, #1)\n', ''))
    ).toEqual([]);
    const dropped = base.replace('- [ ] **AP-a: access tiers** (spec)\n', '');
    expect(
      missing(base, dropped + '\n- Removed **AP-a**: folded into AP-b (owner, 2026-12-21)')
    ).toEqual([]);
  });

  it('fails when an unticked item disappears or loses its ID', () => {
    const dropped = base.replace('- [ ] **AP-a: access tiers** (spec)\n', '');
    expect(missing(base, dropped).map((i) => i.id)).toEqual(['AP-a']);
    const renamed = base.replace('**AP-a: access tiers**', 'AP-a: access tiers');
    expect(missing(base, renamed).map((i) => i.id)).toEqual(['AP-a']);
    const oneStop = base.replace('- [ ] ⏸ **Owner review**, then a rehearsal.\n', '');
    expect(missing(base, oneStop).map((i) => i.id)).toEqual(['Owner review']);
  });

  it(`keeps every unticked item of the base branch in ${FILE}`, (ctx) => {
    const b = baseText();
    if (!b) {
      if (process.env.CI && process.env.QUEUE_BASE !== 'none')
        throw new Error(
          'No base to compare with: set QUEUE_BASE (CI fetches it before the unit tests)'
        );
      ctx.skip();
      return;
    }
    expect(b.text, `${FILE} at ${b.ref}`).not.toBeNull();
    const head = readFileSync(join(ROOT, FILE), 'utf8');
    const lost = missing(b.text ?? '', head).map((i) => `${i.id} (line ${i.line} at ${b.ref})`);
    expect(
      lost,
      `unticked items lost from ${FILE}: put them back, tick them, or add "- Removed **<ID>**: <why>"`
    ).toEqual([]);
  });
});
