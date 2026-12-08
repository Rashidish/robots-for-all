// Cloudflare Worker entry for the shop service (route robotsforall.org.za/shop/*).
import { clearAddresses, type Env, handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(clearAddresses(env, { fetch }));
  }
};
