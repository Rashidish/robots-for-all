// Event builder EV-80, EV-83 to EV-85 (EV-ME-a): My event for a learner in a registered team, on
// /competitions/my-event/?c=<id> and the learner's home. The team's next slot counted in teams
// before it (never a countdown: slots move on the day), the whole programme with a filter, and
// Watch on the organiser's other events with the team's slot pinned. The last copy stays on the
// phone with "as at" (EV-84). Nothing about where anyone is (EV-85): hall and table come from the
// programme. The database works out the live queue (my_event, migration 0392).

/** The team's next run in the live queue. */
export interface NextSlot {
  arena: number;
  slot: number;
  run: number;
  /** The programme's planned time: shown only as "planned" (EV-83). */
  planned: string;
  /** Teams still to run before yours on your table. */
  before: number;
  runs_left: number;
}
export interface ProgrammeSlot {
  arena: number;
  slot: number;
  kind: 'run' | 'break';
  run: number | null;
  planned: string;
  mine: boolean;
  /** Null for a break, a name waiting for a moderator, or a leaderboard the learner can't see. */
  team: string | null;
  category: string | null;
  done: boolean;
}
export interface MyEvent {
  id: string;
  name: string;
  venue: string | null;
  day_name: string | null;
  on_deck: number;
  confirmed: boolean;
  team: { id: string; name: string | null; category: string | null };
  next: NextSlot | null;
  programme: boolean;
  slots: ProgrammeSlot[];
  watch: { id: string; name: string; venue: string | null }[];
}
/** One of the learner's events on now, for their home (my_events). */
export interface MyEventSummary {
  id: string;
  name: string;
  venue: string | null;
  on_deck: number;
  team: string | null;
  next: NextSlot | null;
}

/** How often My event asks for the queue while it is shown (seconds), as the Follow page does. */
export const MY_EVENT_POLL_SECONDS = 30;

/**
 * Where the team stands (EV-83): its turn (nobody before it), next (one team before it), on deck
 * (no more teams before it than the organiser's on deck count), later, or all its runs done.
 */
export type Standing = 'turn' | 'next' | 'on_deck' | 'later' | 'done';
export function standing(next: NextSlot | null, onDeck: number): Standing {
  if (!next) return 'done';
  if (next.before <= 0) return 'turn';
  if (next.before === 1) return 'next';
  if (next.before <= Math.max(1, onDeck)) return 'on_deck';
  return 'later';
}

/** The programme's filter (EV-80): a table, a category, or the learner's own team. */
export interface SlotFilter {
  arena: number | null;
  category: string | null;
  mine: boolean;
}
export const noFilter = (): SlotFilter => ({ arena: null, category: null, mine: false });
export function filterSlots(slots: readonly ProgrammeSlot[], f: SlotFilter): ProgrammeSlot[] {
  return slots.filter(
    (s) =>
      (f.arena === null || s.arena === f.arena) &&
      (f.category === null || s.category === f.category) &&
      (!f.mine || s.mine)
  );
}
/** The filter's choices: the tables and categories in the programme, in order. */
export function filterChoices(slots: readonly ProgrammeSlot[]): {
  arenas: number[];
  categories: string[];
} {
  return {
    arenas: [...new Set(slots.map((s) => s.arena))].sort((a, b) => a - b),
    categories: [...new Set(slots.map((s) => s.category).filter((c): c is string => !!c))].sort()
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An event id from the address (?c= for My event, ?pin= on the Follow page); null otherwise. */
export function idFrom(search: string, key: 'c' | 'pin'): string | null {
  const id = (new URLSearchParams(search).get(key) ?? '').trim();
  return UUID.test(id) ? id.toLowerCase() : null;
}
/** Watch another event on the Follow page with the learner's own slot pinned at the top. */
export const watchHref = (other: string, mine: string) =>
  `/competitions/follow/?c=${encodeURIComponent(other)}&pin=${encodeURIComponent(mine)}`;

// The last copy on the phone, per learner and event (EV-84), the eight most recent only.
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const MY_EVENT_STORE = 'rfa-my-event-v1';
const keyOf = (learner: string, id: string) => `${learner}:${id}`;
export function keepMyEvent(
  store: Store | undefined,
  learner: string,
  value: MyEvent,
  at = Date.now()
): void {
  try {
    const all = JSON.parse(store?.getItem(MY_EVENT_STORE) ?? '{}') as Record<
      string,
      { at: number; value: MyEvent }
    >;
    const key = keyOf(learner, value.id);
    const recent = [
      [key, { at, value }] as const,
      ...Object.entries(all)
        .filter(([k]) => k !== key)
        .sort(([, a], [, b]) => b.at - a.at)
    ].slice(0, 8);
    store?.setItem(MY_EVENT_STORE, JSON.stringify(Object.fromEntries(recent)));
  } catch {
    // A full or blocked store: the page still works while online.
  }
}
export function keptMyEvent(
  store: Store | undefined,
  learner: string,
  id: string
): { at: number; value: MyEvent } | null {
  try {
    const all = JSON.parse(store?.getItem(MY_EVENT_STORE) ?? '{}') as Record<
      string,
      { at: number; value: MyEvent }
    >;
    return all[keyOf(learner, id)] ?? null;
  } catch {
    return null;
  }
}

/**
 * Asks for My event with the learner's own session; when there is no connection, the copy on
 * the phone with the time it was kept ("as at", EV-84). Null when the learner isn't in a team
 * of the event or My event is off for it.
 */
export async function loadMyEvent(
  id: string,
  learner: string,
  token: string,
  store: Store | undefined,
  get: typeof fetch
): Promise<{ event: MyEvent | null; asAt: number | null }> {
  try {
    const res = await get('/db/rest/v1/rpc/my_event', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_comp: id })
    });
    if (!res.ok) throw new Error(String(res.status));
    const event = (await res.json()) as MyEvent | null;
    if (event) keepMyEvent(store, learner, event);
    return { event, asAt: null };
  } catch {
    const old = keptMyEvent(store, learner, id);
    return old ? { event: old.value, asAt: old.at } : { event: null, asAt: null };
  }
}
