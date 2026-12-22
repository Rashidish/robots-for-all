// Event builder EV-71 (EV-FO): follow this event remotely, on /competitions/follow/?c=<id>. A
// phone-first page for families and fans away from the venue, from the big screen's own news
// (screen-data.ts), so the event's visibility and leaderboard setting are kept exactly as on the
// screen. Text only and low data: it asks for news every 30 seconds while the page is shown, and
// when the connection drops it keeps the last news with "as at <time>". No chat, comments or
// video from us.
import { arenas, type Display, type Slot, tableNow } from './eventday';
import { nowAndNext, type NowNextSession } from './programme';

/** How often the Follow page asks for news (seconds): half as often as the big screen. */
export const FOLLOW_POLL_SECONDS = 30;

/** What the Follow page is told about an event (event_follow, migration 0356). */
export interface FollowInfo {
  id: string;
  name: string;
  on: boolean;
  stream_url: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The event to follow, from ?c=<id>; null without a proper id. */
export function followId(search: string): string | null {
  const id = (new URLSearchParams(search).get('c') ?? '').trim();
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** One table on the Follow page: what runs now, what runs next, and the time left. */
export interface FollowTable {
  arena: number;
  now: Slot | null;
  next: Slot | null;
  secondsLeft: number;
}

/** The tables with something still to run, in order; finished tables drop off. */
export function followTables(display: Display | null, at: number): FollowTable[] {
  if (!display) return [];
  return arenas(display.slots)
    .map((arena) => {
      const s = tableNow(display.slots, arena, display.cycle_seconds, at);
      return { arena, now: s.now, next: s.next, secondsLeft: s.secondsLeft };
    })
    .filter((x) => x.now !== null || x.next !== null);
}

/** What the Follow page shows, in its order, from the news it has. */
export interface FollowParts {
  tables: FollowTable[];
  sessions: { now: NowNextSession[]; next: NowNextSession[] };
  /** The leaderboard has rows the caller may see. */
  board: boolean;
  bracket: boolean;
  /** Results are confirmed: the podium and the special awards show. */
  results: boolean;
  /** Nothing to show yet (before the event starts, or no schedule). */
  empty: boolean;
}

export function followParts(
  news: {
    display: Display | null;
    rows: readonly unknown[];
    bracket: unknown;
    programme: readonly NowNextSession[] | null;
  },
  at: number
): FollowParts {
  const tables = followTables(news.display, at);
  const sessions = nowAndNext(news.programme ?? [], at);
  const board = news.rows.length > 0;
  const bracket = news.bracket !== null && news.bracket !== undefined;
  const results = !!news.display?.confirmed && board;
  const empty =
    tables.length === 0 && sessions.now.length + sessions.next.length === 0 && !board && !bracket;
  return { tables, sessions, board, bracket, results, empty };
}

/** A stream link the page may show: https only, as the database keeps it. */
export const streamShown = (url: string | null | undefined): url is string =>
  typeof url === 'string' && /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/\S*)?$/.test(url);
