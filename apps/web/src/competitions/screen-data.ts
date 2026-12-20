// The big screen's news for one event (CPT-4b, EV-51, big screen CI §2a): its event-day display,
// leaderboard, bracket and programme, asked for together. When the connection drops, the last
// news kept on this device is shown with the time it was seen, so the screen never blanks and
// says how old it is (big screen CI §3). Used by the one-event screen and by each panel of the
// All events view.
import type { BoardRow } from './board';
import type { Bracket } from './bracket';
import {
  DISPLAY_STORE,
  type Display,
  keep,
  kept,
  type ScreenRun,
  type Slot,
  tableNow
} from './eventday';
import type { NowNextSession } from './programme';

export interface ScreenNews {
  display: Display | null;
  rows: BoardRow[];
  bracket: Bracket | null;
  programme: NowNextSession[] | null;
}

export type ScreenState =
  | { kind: 'live'; news: ScreenNews; at: number }
  | { kind: 'stale'; news: ScreenNews; at: number }
  | { kind: 'refused' }
  | { kind: 'offline' };

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Ask = <T>(fn: string) => Promise<T>;

/** Asks the database for one event's news, signed in or not, as the screen does. */
export function asker(id: string, token: string | undefined, post: typeof fetch = fetch): Ask {
  return async <T>(fn: string): Promise<T> => {
    const res = await post(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ p_id: id })
    });
    if (res.status === 401 || res.status === 403) throw new Error('refused');
    if (!res.ok) throw new Error(res.statusText);
    return (await res.json()) as T;
  };
}

/** One event's news now, or the last kept on this device with the time it was seen. */
export async function loadScreen(
  id: string,
  ask: Ask,
  store: Store | undefined,
  now: () => number = Date.now
): Promise<ScreenState> {
  try {
    const [display, rows, bracket, programme] = await Promise.all([
      ask<Display | null>('competition_display'),
      ask<BoardRow[]>('competition_leaderboard'),
      ask<Bracket | null>('competition_bracket').catch(() => null),
      ask<NowNextSession[] | null>('event_now_next').catch(() => null)
    ]);
    if (display) keep(store, DISPLAY_STORE, id, { display, rows, bracket, programme });
    return { kind: 'live', news: { display, rows, bracket, programme }, at: now() };
  } catch (err) {
    if (err instanceof Error && err.message === 'refused') return { kind: 'refused' };
    const old = kept<{
      display: Display;
      rows: BoardRow[];
      bracket?: Bracket | null;
      programme?: NowNextSession[] | null;
    }>(store, DISPLAY_STORE, id);
    if (!old) return { kind: 'offline' };
    return {
      kind: 'stale',
      at: old.at,
      news: {
        display: old.value.display,
        rows: old.value.rows,
        bracket: old.value.bracket ?? null,
        programme: old.value.programme ?? null
      }
    };
  }
}

/** The events a screen shows, from ?events=a,b,c (or ?c=<id> for one), without repeats. */
export function screenEvents(search: string): string[] {
  const q = new URLSearchParams(search);
  const list = (q.get('events') ?? q.get('c') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-f-]{36}$/i.test(s));
  return [...new Set(list)].slice(0, 8);
}

/** Seconds each event shows full screen when rotating (?rotate=20..60), or null for no rotation. */
export function rotateSeconds(search: string): number | null {
  const n = Number(new URLSearchParams(search).get('rotate'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(60, Math.max(20, Math.round(n)));
}

/** The panels across, for 1–8 events: 2, 3 or 4 side by side; 5 to 8 as two rows of four. */
export const panelColumns = (n: number): number => (n <= 4 ? Math.max(1, n) : 4);

/** Each panel's header band colour, in the order the CI gives (big screen CI §2a). */
export const PANEL_BANDS = ['petrol', 'schools', 'families', 'clubs'] as const;
export const panelBand = (i: number): (typeof PANEL_BANDS)[number] =>
  PANEL_BANDS[i % PANEL_BANDS.length] ?? 'petrol';

type Label = (key: string) => string;

/** A best time as minutes, seconds and hundredths (0:12.47), as the big screen shows it. */
export function raceTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 10));
  const minutes = Math.floor(total / 6000);
  const seconds = Math.floor((total % 6000) / 100);
  const hundredths = total % 100;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/** What a leaderboard row shows on the big screen: the best time, else the points. */
export function boardValue(row: BoardRow, t: Label): string {
  if (row.status === 'done' && row.time_ms !== null) return raceTime(row.time_ms);
  if (row.score !== null) return `${row.score} ${t('comp_screen_pts')}`;
  return t('comp_board_not_finished');
}

/** The podium (2 · 1 · 3) from a category's rows, places 1 to 3 only. */
export function podium<T extends { place: number }>(rows: readonly T[]): T[] {
  const top = [2, 1, 3]
    .map((p) => rows.find((r) => r.place === p))
    .filter((r): r is T => r !== undefined);
  return top;
}

/** Whole seconds since a moment, never below 0. */
export const secondsSince = (at: number, now: number): number =>
  Math.max(0, Math.floor((now - at) / 1000));

/** The address of the All events view for the events chosen, rotating or not (§2a). */
export function screenAddress(ids: readonly string[], rotate: number | null): string {
  const q = new URLSearchParams();
  q.set('events', [...new Set(ids)].slice(0, 8).join(','));
  if (rotate !== null) q.set('rotate', String(rotate));
  return `?${q.toString().replaceAll('%2C', ',')}`;
}

/** The organiser's events that run today (open at some time today, not cancelled). */
export function todayEvents<T extends { opens_at: string; closes_at: string; status: string }>(
  list: readonly T[],
  now: number
): T[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = start.getTime() + 24 * 3600 * 1000;
  return list.filter(
    (c) =>
      c.status !== 'cancelled' &&
      Date.parse(c.opens_at) < end &&
      Date.parse(c.closes_at) >= start.getTime()
  );
}

/** A slot still to start, with its event, for the Coming up strip across events. */
export interface ComingUp {
  event: string;
  starts_at: string;
  team: string | null;
  arena: number;
}

/** The next runs across all the events shown, soonest first. */
export function comingUp(
  shown: readonly { name: string; slots: readonly Slot[] }[],
  now: number,
  max = 6
): ComingUp[] {
  return shown
    .flatMap((d) =>
      d.slots
        .filter((s) => s.kind !== 'break' && Date.parse(s.starts_at) > now)
        .map((s) => ({ event: d.name, starts_at: s.starts_at, team: s.team, arena: s.arena }))
    )
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .slice(0, max);
}

/** For judged events without a timer: how many teams have their result (6 of 10 judged). */
export function judged(rows: readonly BoardRow[]): { done: number; total: number } {
  return { done: rows.filter((r) => r.status === 'done').length, total: rows.length };
}

/** A run's progress as dots, filled for each count (●●○ for 2 of 3). */
export const progressDots = (count: number, max: number): string =>
  '●'.repeat(Math.max(0, Math.min(count, max))) + '○'.repeat(Math.max(0, max - count));

/**
 * The scored run to show at the foot of a table's card (EV-BS3): the table's last scored run while
 * it is the run on the table now or the run just before it (runs are scored as they end), shown
 * with its team's name so it is never taken for the next team's. Null otherwise, or without items.
 */
export function tableProgress(display: Display, arena: number, now: Slot | null): ScreenRun | null {
  const last = (display.tables_last ?? []).find((r) => r.arena === arena);
  if (!now || !last?.items?.length || last.slot === null) return null;
  const before = display.slots
    .filter((s) => s.arena === arena && s.kind === 'run' && s.slot < now.slot)
    .reduce<number | null>((m, s) => (m === null || s.slot > m ? s.slot : m), null);
  return last.slot === now.slot || last.slot === before ? last : null;
}

/** What a scored run shows: its points, else its time with penalties, else did not finish. */
export function runValue(run: ScreenRun, t: Label): string {
  if (run.points !== null) return `${run.points} ${t('comp_screen_pts')}`;
  if (run.did_not_finish || run.time_ms === null) return t('comp_board_not_finished');
  return raceTime(run.time_ms + run.penalties * 5000);
}

/** The round on the tables now (the highest run number running), or null between rounds. */
export function roundNow(
  display: Display,
  arenaList: readonly number[],
  now: number
): number | null {
  const runs = arenaList
    .map((a) => tableNow(display.slots, a, display.cycle_seconds, now).now)
    .filter((s): s is Slot => s !== null && s.kind === 'run' && s.run !== null)
    .map((s) => s.run as number);
  return runs.length ? Math.max(...runs) : null;
}

/** The day's name across the events shown, when they all give the same one (All events view). */
export function sharedDayName(displays: readonly (Display | null)[]): string | null {
  const names = new Set(displays.map((d) => d?.day_name ?? null));
  if (names.size !== 1) return null;
  return [...names][0] ?? null;
}
