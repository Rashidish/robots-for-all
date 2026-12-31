// Cloudflare Pages Function: the server's check on the library pages (access and profile AP-5,
// ADR-0032; AP-a3b2). _routes.json (written at build, apps/web/src/access/locked-build.ts) sends
// only the libraries' paths here, never the rest of the site, so a free plan's daily calls go on
// library pages alone. The check itself is in apps/web/src/access/library-check.ts.
import { libraryCheck, type CheckEnv } from '../apps/web/src/access/library-check';

interface Context {
  request: Request;
  env: CheckEnv;
  next: () => Promise<Response>;
}

export async function onRequest({ request, env, next }: Context): Promise<Response> {
  const out = await libraryCheck(request, env);
  return out === 'next' ? next() : out;
}
