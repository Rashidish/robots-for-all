// Cloudflare Worker entry for the shop service (route robotsforall.org.za/shop/*).
import { clearAddresses, type Env, handle, refundTickets } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    // Daily at 01:23: delivery addresses; every hour: ticket refunds.
    if (event.cron === '23 1 * * *') ctx.waitUntil(clearAddresses(env, { fetch }));
    else ctx.waitUntil(refundTickets(env, { fetch }));
  }
};
