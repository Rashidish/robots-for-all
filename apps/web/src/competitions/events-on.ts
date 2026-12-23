// Event builder EV-81 (EV-ME-b): which learners on this phone have an event on, so the reminder
// banner's code loads on other pages only then (BaseLayout). Kept tiny: every page imports it.

// Which learners on this phone have an event on, until when (ms): set by Me and My event when
// the database says an event is on, so no other page asks anything unless one is.
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const EVENTS_ON_STORE = 'rfa-events-on-v1';
/** How long the phone keeps asking after the last time it heard an event is on. */
export const EVENTS_ON_HOURS = 12;

function readOn(store: Store | null | undefined): Record<string, number> {
  try {
    const v = JSON.parse(store?.getItem(EVENTS_ON_STORE) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}
function writeOn(store: Store | null | undefined, all: Record<string, number>, now: number) {
  try {
    const live = Object.fromEntries(Object.entries(all).filter(([, until]) => until > now));
    store?.setItem(EVENTS_ON_STORE, JSON.stringify(live));
  } catch {
    // A full or blocked store: reminders show on My event and Me only.
  }
}
/** Notes that the learner has an event on (or not), for the next 12 hours. */
export function noteEventsOn(
  store: Store | null | undefined,
  learner: string,
  on: boolean,
  now = Date.now()
): void {
  const others = Object.entries(readOn(store)).filter(([k]) => k !== learner);
  const all = Object.fromEntries(
    on ? [...others, [learner, now + EVENTS_ON_HOURS * 3_600_000] as const] : others
  );
  writeOn(store, all, now);
}
/** Does any learner on this phone have an event on (so the reminders script is worth loading)? */
export function anyEventsOn(store: Store | null | undefined, now = Date.now()): boolean {
  return Object.values(readOn(store)).some((until) => until > now);
}
export function eventsOnFor(
  store: Store | null | undefined,
  learner: string,
  now = Date.now()
): boolean {
  return (readOn(store)[learner] ?? 0) > now;
}
