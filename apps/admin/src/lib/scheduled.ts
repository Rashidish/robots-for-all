// The back office's cron triggers (wrangler.jsonc) and the job each runs (src/worker.ts):
//   * the funders register's weekly read (FR-b2c1, funders register §12a; Monday 01:00 UTC,
//     03:00 SAST), as the fr_collector role only;
//   * the open designs finder's daily ask (OD-b3, open designs OD-15; 00:30 UTC, 02:30 SAST): a
//     run only when one is due (every 30 days), as the od_finder role only.
// Private class (the back office).
import { weeklyRead, type WeeklyEnv } from './funders-weekly';
import { finderRun, type FinderRunEnv, libraryFromEnv } from './open-design-run';

export const FUNDERS_CRON = '0 1 * * 1';
export const FINDER_CRON = '30 0 * * *';

export type ScheduledEnv = WeeklyEnv & FinderRunEnv;
const fetcher = (input: string, init?: RequestInit) => fetch(input, init);

/** The job a cron trigger runs; an unknown cron runs nothing. */
export function scheduledJob(cron: string, env: ScheduledEnv): Promise<unknown> | null {
  if (cron === FUNDERS_CRON) return weeklyRead(env, fetcher);
  if (cron === FINDER_CRON) return finderRun(env, fetcher, libraryFromEnv(env));
  return null;
}
