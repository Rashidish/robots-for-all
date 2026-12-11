// Cloudflare Worker entry for the lesson store (route robotsforall.org.za/lesson-store/*).
import { type Env, handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch })
};
