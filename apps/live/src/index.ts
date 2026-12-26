// Cloudflare Worker entry for the live sessions service (route robotsforall.org.za/live/api/*).
import { cleanUp, type Env, handle, measureFiles } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  // Recording clean-up (LS-REC2b): every hour, recordings past their time leave the bucket; then
  // files without a size are measured for the capacity view (LS-REC4b2a).
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(cleanUp(env, { fetch }).then(() => measureFiles(env, { fetch })));
  }
};
