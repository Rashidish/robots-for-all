// QUEUE-1 (docs/next.md, Lanes): no item goes missing from the build queue.
// An unticked item is a `- [ ]` line whose bold text starts with an ID (`**AP-a: …**`,
// `**EV-FO …**`, `1. - [ ] **QUEUE-1: …**`). Compared with the base branch, every unticked
// item must still be in docs/next.md, unticked or ticked (`- [x]`); it may move anywhere.
// An item can only leave on purpose: a line `Removed from the queue: ID, ID (why)` names it.
// In CI the base is RFA_QUEUE_BASE (the pull request's base, or the commit before a push),
// and RFA_REQUIRE_QUEUE_BASE=1 makes a missing base fail instead of skip.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const FILE = 'docs/next.md';

const ITEM = /^\s*(?:\d+\.\s+)?- \[( |x|X)\] (?:⏸\s*)?\*\*([A-Z][A-Z0-9]*-[A-Za-z0-9]+)\b/;
const REMOVED = /Removed from the queue:\s*([^(\n]*)/g;
const ID = /\b[A-Z][A-Z0-9]*-[A-Za-z0-9]+\b/g;

interface QueueItems {
  open: Set<string>;
  ticked: Set<string>;
  removed: Set<string>;
}

function queueItems(text: string): QueueItems {
  const items: QueueItems = { open: new Set(), ticked: new Set(), removed: new Set() };
  for (const line of text.split('\n')) {
    const m = ITEM.exec(line);
    if (m?.[2]) (m[1] === ' ' ? items.open : items.ticked).add(m[2]);
  }
  for (const m of text.matchAll(REMOVED)) {
    for (const id of (m[1] ?? '').match(ID) ?? []) items.removed.add(id);
  }
  return items;
}

/** Unticked items in the base that the new text no longer has (open, ticked or removed). */
function missingItems(base: string, head: string): string[] {
  const before = queueItems(base);
  const after = queueItems(head);
  return [...before.open]
    .filter((id) => !after.open.has(id) && !after.ticked.has(id) && !after.removed.has(id))
    .sort();
}

function baseText(): string | null {
  const ref = process.env.RFA_QUEUE_BASE || 'origin/main';
  try {
    return execFileSync('git', ['show', `${ref}:${FILE}`], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 16 * 1024 * 1024
    });
  } catch {
    return null;
  }
}

describe('queue items (QUEUE-1)', () => {
  it('finds open and ticked items with their IDs', () => {
    const q = queueItems(
      [
        '1. - [ ] **QUEUE-1: no item goes missing** (owner)',
        '- [ ] ⏸ **AI-e2b2: the category** (planning chat)',
        '  - [x] **TB-a: the spec** (2026-12-20, #716)',
        '    - [ ] **FR-d and NL-e: mailing list**',
        '- [ ] ⏸ **Owner review**, then a pilot.',
        '    - [ ] k3i onwards: dietary needs'
      ].join('\n')
    );
    expect([...q.open].sort()).toEqual(['AI-e2b2', 'FR-d', 'QUEUE-1']);
    expect([...q.ticked]).toEqual(['TB-a']);
  });

  it('fails an item that disappears or loses its ID, not one that is ticked or moves', () => {
    const base = [
      '- [ ] **AP-a: tiers**',
      '- [ ] **AP-b: adults**',
      '- [ ] **AP-c: sign-in**',
      '- [ ] **AP-d: move**'
    ].join('\n');
    const head = [
      '- [ ] **AP-c: sign-in**',
      '- [x] **AP-a: tiers** (2026-12-21, #730)',
      '- [ ] **access for adults**'
    ].join('\n');
    expect(missingItems(base, head)).toEqual(['AP-b', 'AP-d']);
  });

  it('lets an item leave when a line says it was removed from the queue', () => {
    const base = '- [ ] **NL-h1: editions**\n- [ ] **NL-h2: viewer**';
    const head = '- Removed from the queue: NL-h1, NL-h2 (covered by TB-a to TB-k)';
    expect(missingItems(base, head)).toEqual([]);
  });

  const base = baseText();
  const required = process.env.RFA_REQUIRE_QUEUE_BASE === '1';
  it.skipIf(!base && !required)('docs/next.md keeps every unticked item of the base branch', () => {
    expect(base, `no ${FILE} at ${process.env.RFA_QUEUE_BASE || 'origin/main'}`).not.toBeNull();
    const head = readFileSync(join(ROOT, FILE), 'utf8');
    const missing = missingItems(base ?? '', head);
    expect(
      missing,
      `These unticked items disappeared from ${FILE} (tick them, put them back, or add "Removed from the queue: ID (why)")`
    ).toEqual([]);
  });
});
