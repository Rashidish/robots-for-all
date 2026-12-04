// Cloudflare Worker entry for the competition service (route robotsforall.org.za/compete/*).
import { type Env, handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch })
};
