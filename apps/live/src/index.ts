// Cloudflare Worker entry for the live sessions service (route robotsforall.org.za/live/api/*).
import { type Env, handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch })
};
