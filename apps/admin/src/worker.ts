// The back-office Worker's entry (ADR-0011): Astro's pages for every request, plus the cron
// triggers in wrangler.jsonc: the funders register's weekly read (FR-b2c1, funders register §12a;
// Monday 01:00 UTC, 03:00 SAST), which runs as the fr_collector role only, and the open designs
// finder's daily check (OD-b3, OD-15; 02:00 UTC, 04:00 SAST; a run every 30 days), which runs as
// the od_finder role only.
import { handle } from '@astrojs/cloudflare/handler';
import { weeklyRead, type WeeklyEnv } from './lib/funders-weekly';
import { type FinderRunEnv, scheduledFinder } from './lib/open-designs-run';

const FUNDERS_CRON = '0 1 * * 1';
const FINDER_CRON = '0 2 * * *';

export default {
  fetch: handle,
  scheduled(
    event: { cron: string },
    env: WeeklyEnv & FinderRunEnv,
    ctx: { waitUntil(p: Promise<unknown>): void }
  ) {
    const fetcher = (input: string, init?: RequestInit) => fetch(input, init);
    if (event.cron === FUNDERS_CRON) ctx.waitUntil(weeklyRead(env, fetcher));
    else if (event.cron === FINDER_CRON) ctx.waitUntil(scheduledFinder(env, fetcher));
  }
};
