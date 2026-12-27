// The back-office Worker's entry (ADR-0011): Astro's pages for every request, plus the cron
// trigger in wrangler.jsonc for the funders register's weekly read (FR-b2c1, funders register
// §12a; Monday 01:00 UTC, 03:00 SAST). The cron runs as the fr_collector role only.
import { handle } from '@astrojs/cloudflare/handler';
import { weeklyRead, type WeeklyEnv } from './lib/funders-weekly';

export default {
  fetch: handle,
  scheduled(
    _event: { cron: string },
    env: WeeklyEnv,
    ctx: { waitUntil(p: Promise<unknown>): void }
  ) {
    ctx.waitUntil(weeklyRead(env, (input, init) => fetch(input, init)));
  }
};
