// Cloudflare Worker entry for the live sessions service (route robotsforall.org.za/live/api/*).
import { type Env, handle } from './handler';
import { tidyRecordings } from './recording';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  // Every hour: recordings tidied, and files whose time has ended deleted (LS-REC2a).
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(tidyRecordings(env, { fetch }));
  }
};
