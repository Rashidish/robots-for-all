// Cloudflare Worker entry for the parent messaging service (route robotsforall.org.za/notify/*).
import { type Env, handle, sendDue } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(sendDue(env, { fetch }));
  }
};
