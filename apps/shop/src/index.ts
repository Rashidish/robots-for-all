// Cloudflare Worker entry for the shop service (route robotsforall.org.za/shop/*).
import { clearAddresses, type Env, handle, issueHostSalesInvoices, refundTickets } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    // Daily at 01:23: delivery addresses and last month's sales invoices; every hour: refunds.
    if (event.cron === '23 1 * * *') {
      ctx.waitUntil(clearAddresses(env, { fetch }));
      ctx.waitUntil(issueHostSalesInvoices(env, { fetch }));
    } else ctx.waitUntil(refundTickets(env, { fetch }));
  }
};
