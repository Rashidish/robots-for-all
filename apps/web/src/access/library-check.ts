// The server's check on the library pages (access and profile AP-5, ADR-0032; AP-a3b2), kept out
// of the Pages Function file so it can be tested. Only the libraries' paths reach it (_routes.json
// at build); a page past the tries is let through with a valid "registered" cookie, and otherwise
// answered with the built Register free to keep going page, status 403, never kept by a cache.
import { cookieValue, regExpiry } from './registered-cookie';
import { KEEP_GOING, LOCKED_FILE, langPrefix, lockedSet, requestKey } from './locked';

export interface CheckEnv {
  REGISTERED_COOKIE_KEY?: string;
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
}

let memo: { set: Set<string>; languages: string[] } | null = null;

/** Forgets the kept list (tests; each deploy starts a new isolate anyway). */
export const forgetLocked = (): void => {
  memo = null;
};

async function locked(env: CheckEnv, origin: string) {
  if (memo) return memo;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(LOCKED_FILE, origin)));
    const list = res.ok
      ? ((await res.json()) as { pages?: unknown; languages?: unknown })
      : { pages: [] };
    const pages = Array.isArray(list.pages)
      ? list.pages.filter((p): p is string => typeof p === 'string')
      : [];
    const languages = Array.isArray(list.languages)
      ? list.languages.filter((l): l is string => typeof l === 'string')
      : [];
    memo = { set: lockedSet({ pages }), languages };
  } catch {
    // No list: nothing is refused by the server; the page's own gate still runs.
    memo = { set: new Set(), languages: [] };
  }
  return memo;
}

/**
 * What the Function does with a request: 'next' (serve the file as usual) or the refusal. No key
 * set means no cookie can exist yet, so nothing is refused (the page's own gate still runs).
 */
export async function libraryCheck(
  request: Request,
  env: CheckEnv,
  nowSec: number = Date.now() / 1000
): Promise<'next' | Response> {
  if (!env.REGISTERED_COOKIE_KEY) return 'next';
  if (request.method !== 'GET' && request.method !== 'HEAD') return 'next';
  const url = new URL(request.url);
  const key = requestKey(url.pathname);
  const list = await locked(env, url.origin);
  if (!list.set.has(key)) return 'next';
  const cookie = cookieValue(request.headers.get('cookie'));
  if ((await regExpiry(env.REGISTERED_COOKIE_KEY, cookie, nowSec)) !== null) return 'next';

  const headers = new Headers({
    'cache-control': 'no-store',
    vary: 'cookie',
    'x-robots-tag': 'noindex'
  });
  if (key.endsWith('.json')) {
    headers.set('content-type', 'application/json');
    return new Response(JSON.stringify({ error: 'register' }), { status: 403, headers });
  }
  const page = await env.ASSETS.fetch(
    new Request(new URL(`${langPrefix(key, list.languages)}${KEEP_GOING}`, url.origin))
  );
  headers.set('content-type', page.headers.get('content-type') ?? 'text/html; charset=utf-8');
  return new Response(request.method === 'HEAD' ? null : page.body, { status: 403, headers });
}
