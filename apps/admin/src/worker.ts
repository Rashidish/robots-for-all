// The back-office Worker's entry (ADR-0011): Astro's pages for every request, plus the cron
// triggers in wrangler.jsonc (lib/scheduled.ts): the funders register's weekly read (FR-b2c1) as
// the fr_collector role, and the open designs finder's run every 30 days (OD-b3) as od_finder.
import { handle } from '@astrojs/cloudflare/handler';
import { scheduledJob, type ScheduledEnv } from './lib/scheduled';

export default {
  fetch: handle,
  scheduled(
    event: { cron: string },
    env: ScheduledEnv,
    ctx: { waitUntil(p: Promise<unknown>): void }
  ) {
    const job = scheduledJob(event.cron, env);
    if (job) ctx.waitUntil(job);
  }
};
