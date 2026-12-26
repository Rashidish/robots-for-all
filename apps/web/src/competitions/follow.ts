// Event builder EV-71 (EV-FO): follow this event remotely, on /competitions/follow/?c=<id>. A
// phone-first page for families and fans away from the venue, from the big screen's own news
// (screen-data.ts), so the event's visibility and leaderboard setting are kept exactly as on the
// screen. Text only and low data: it asks for news every 30 seconds while the page is shown, and
// when the connection drops it keeps the last news with "as at <time>". No chat, comments or
// video from us.
import { arenas, type Display, type Slot, tableNow } from './eventday';
import { nowAndNext, type NowNextSession } from './programme';
import { hasCardNumber } from '../security/card-number';

/** How often the Follow page asks for news (seconds): half as often as the big screen. */
export const FOLLOW_POLL_SECONDS = 30;

/** One of the organiser's short text announcements (migration 0357). */
export interface Announcement {
  id: string;
  body: string;
  at: string;
}

/** What the Follow page is told about an event (event_follow, migrations 0356 and 0357). */
export interface FollowInfo {
  id: string;
  name: string;
  on: boolean;
  stream_url: string | null;
  /** The latest ten, newest first. */
  announcements?: Announcement[];
  /** The caller is the organiser and may post and remove announcements. */
  can_post?: boolean;
  /** Following needs a Follow ticket (EV-FO-b3c, migration 0388). */
  ticket?: boolean;
  /** The caller may follow: free following, the organiser, or a Follow ticket holder. */
  may_follow?: boolean;
}

/** The Follow page asks for a Follow ticket first: needed and not held (older news: free). */
export const needsFollowTicket = (info: FollowInfo | null): boolean =>
  !!info?.on && !!info.ticket && info.may_follow === false;

/** The longest announcement (characters), as the database keeps it. */
export const ANNOUNCEMENT_MAX = 280;

/**
 * Why an announcement can't be posted, checked on the page before sending (the database checks
 * the same): empty, too long, a link (the stream link has its own place), or what looks like a
 * card number. Null when it may be posted.
 */
export function announcementProblem(text: string): 'empty' | 'long' | 'link' | 'card' | null {
  const body = text.replace(/\s+/g, ' ').trim();
  if (body.length === 0) return 'empty';
  if (body.length > ANNOUNCEMENT_MAX) return 'long';
  if (
    /(https?:\/\/|www\.|[a-z0-9-]+\.(com|org|net|za|io|co|me|ly|tv|app|link)(\/|\s|$))/i.test(body)
  )
    return 'link';
  if (hasCardNumber(body)) return 'card';
  return null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Counts one opening of the Follow page (count_event_follow, migration 0357), once per tab and
 * sent signed out: no session, cookie or account id. Offline openings aren't counted.
 */
export async function countFollow(
  id: string,
  post: typeof fetch = fetch,
  session: Store | null = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  })()
): Promise<boolean> {
  const key = `rfa-followed-${id}`;
  try {
    if (session?.getItem(key)) return false;
  } catch {
    // Blocked storage: count it.
  }
  try {
    const r = await post('/db/rest/v1/rpc/count_event_follow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ p_comp: id })
    });
    if (!r.ok) return false;
  } catch {
    return false;
  }
  try {
    session?.setItem(key, '1');
  } catch {
    // Not kept: a reload may count again.
  }
  return true;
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
