// Cloudflare Worker entry for the files service (route robotsforall.org.za/files/*).
import { cleanUp, type Env, featureShelf, handle, makerSweep } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(
      Promise.all([
        cleanUp(env, { fetch }),
        featureShelf(env, { fetch }).then(() => makerSweep(env, { fetch }))
      ])
    );
  }
};
