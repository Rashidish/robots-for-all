// Starts lesson readiness on a lesson page (IN-9; IN-c3), loaded after the page. Shown only to
// an adult signed in on this phone who keeps an inventory here: My inventory, or an
// organisation's inventory as last seen. Nothing is fetched: it works offline.
import { mount } from 'svelte';
import LessonReady from '../components/LessonReady.svelte';
import { storedUserId } from '../account/client';
import { learnerHere } from '../store/cart';
import { cachedListing, ORGS_KEY } from './inventory';
import { browserMine } from './mine';
import { myStock, orgStock, type ReadyNeed, type Stock } from './ready';

function storage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

/** True when My inventory's database exists, so a look doesn't make an empty one. */
async function mineExists(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  if (typeof indexedDB.databases !== 'function') return true;
  try {
    return (await indexedDB.databases()).some((d) => d.name === 'rfa-my-inventory');
  } catch {
    return true;
  }
}

export async function start(target: HTMLElement): Promise<void> {
  const local = storage('localStorage');
  const user = storedUserId(local);
  if (!user || learnerHere(storage('sessionStorage'))) return;
  const labels = JSON.parse(target.dataset['labels'] ?? '{}') as Record<string, string>;
  const needs = JSON.parse(target.dataset['needs'] ?? '[]') as ReadyNeed[];

  const sources: { id: string; name: string; stock: Stock }[] = [];
  if (await mineExists()) {
    const mine = await browserMine()
      .list()
      .catch(() => []);
    if (mine.length > 0)
      sources.push({ id: 'mine', name: labels['ready_mine'] ?? 'mine', stock: myStock(mine) });
  }
  let orgs: { id: string; name: string }[] = [];
  try {
    const kept = JSON.parse(local?.getItem(ORGS_KEY) ?? '{}') as {
      user?: string;
      orgs?: { id: string; name: string }[];
    };
    if (kept.user === user) orgs = kept.orgs ?? [];
  } catch {
    orgs = [];
  }
  for (const org of orgs) {
    const hit = cachedListing(local, user, org.id);
    if (hit && hit.listing.items.length > 0)
      sources.push({ id: org.id, name: org.name, stock: orgStock(hit.listing.items) });
  }
  if (sources.length === 0) return;
  target.replaceChildren();
  mount(LessonReady, { target, props: { needs, sources, labels } });
  target.hidden = false;
}
