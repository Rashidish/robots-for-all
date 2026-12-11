// Cloudflare Worker entry for the lesson store (route robotsforall.org.za/lesson-store/*).
import { cleanUp, type Env, handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(cleanUp(env, { fetch }));
  }
};
