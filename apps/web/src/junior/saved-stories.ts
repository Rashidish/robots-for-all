// Make your own, saved on the phone (junior stories spec S-4): up to 10 stories for each learner
// on a device (or for free play, when no one is signed in), named by their picture, not by text.
// Nothing leaves the phone.
import { type Story, storyProblems } from '../../../../packages/sim/src/stories';

export const SAVED_KEY = 'rfa-stories-saved';
export const MAX_SAVED = 10;
/** The shelf used when no learner is signed in on this tab. */
export const FREE_PLAY = 'free';

export interface Saved {
  id: string;
  savedAt: number;
  story: Story;
}
type Shelves = Record<string, Saved[]>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

function read(storage: Storage | null): Shelves {
  try {
    const v = JSON.parse(storage?.getItem(SAVED_KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Shelves) : {};
  } catch {
    return {};
  }
}

function write(storage: Storage | null, shelves: Shelves): boolean {
  try {
    storage?.setItem(SAVED_KEY, JSON.stringify(shelves));
    return !!storage;
  } catch {
    return false;
  }
}

/** This owner's stories, newest first; any that no longer pass the checks are left out. */
export function savedStories(storage: Storage | null, owner: string): Saved[] {
  const list = read(storage)[owner];
  return (Array.isArray(list) ? list : [])
    .filter((s) => typeof s?.id === 'string' && storyProblems(s.story).length === 0)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/**
 * Saves a story: replaces the one with this id, or adds a new one. Returns the saved story, "full"
 * when the owner already has 10, or "blocked" when the phone won't store anything.
 */
export function saveStory(
  storage: Storage | null,
  owner: string,
  story: Story,
  now: number,
  id?: string
): Saved | 'full' | 'blocked' {
  const shelves = read(storage);
  const list = savedStories(storage, owner);
  const kept = id ? list.filter((s) => s.id !== id) : list;
  if (kept.length >= MAX_SAVED) return 'full';
  const saved: Saved = {
    id: id ?? `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    savedAt: now,
    story: JSON.parse(JSON.stringify(story)) as Story
  };
  shelves[owner] = [saved, ...kept];
  return write(storage, shelves) ? saved : 'blocked';
}

export function removeStory(storage: Storage | null, owner: string, id: string): void {
  const shelves = read(storage);
  shelves[owner] = savedStories(storage, owner).filter((s) => s.id !== id);
  write(storage, shelves);
}
