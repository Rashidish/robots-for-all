// Lives at the repository root: "wrangler pages deploy" (run from the root) picks up ./functions.
// Cloudflare Pages Function: /db/* → Supabase, for allowed requests only (ADR-0017).
// Secrets (Cloudflare Pages settings): SUPABASE_URL, SUPABASE_ANON_KEY (and DRAFTS_SITE_KEY on the
// drafts deployment only). Without them the
// function answers 503, so the site works unchanged until accounts are set up.
// REGISTERED_COOKIE_KEY (ADR-0032, AP-a3b): the key of the "registered" cookie. While it is set,
// an answered call with a signed-in person's token (or an evaluation pass opened) gives the phone
// rfa_reg, which says only "registered" (access/registered-cookie.ts), and POST /db/registered/clear
// takes it away; without it, no cookie is ever made.
import {
  allowedPath,
  areaHeader,
  FORWARDED_HEADERS,
  type RequestArea
} from '../../apps/web/src/account/proxy';
import {
  CLEAR_REG_COOKIE,
  PASS_CALL,
  registeredCookie
} from '../../apps/web/src/access/registered-cookie';

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  /** Drafts deployment only (docs/deploy.md §8c): the secret marker sample events need. */
  DRAFTS_SITE_KEY?: string;
  /** The "registered" cookie's key (ADR-0032); at least 32 characters. */
  REGISTERED_COOKIE_KEY?: string;
}

interface Context {
  request: Request & { cf?: RequestArea };
  env: Env;
  params: { path?: string | string[] };
}

export async function onRequest({ request, env, params }: Context): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return new Response('Accounts are not set up yet.', { status: 503 });
  }
  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path ?? '');
  // ADR-0032: the phone takes the cookie away when the last session on it ends.
  if (path === 'registered/clear') {
    if (request.method !== 'POST') return new Response('Not allowed.', { status: 405 });
    return new Response(null, {
      status: 204,
      headers: { 'set-cookie': CLEAR_REG_COOKIE, 'cache-control': 'no-store' }
    });
  }
  const target = allowedPath(request.method, path);
  if (!target) return new Response('Not allowed.', { status: 404 });
  const url = new URL(request.url);
  const headers = new Headers();
  for (const h of FORWARDED_HEADERS) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }
  // The drafts marker (migration 0292): set only on the drafts deployment, never from the browser.
  if (env.DRAFTS_SITE_KEY) headers.set('x-rfa-drafts', env.DRAFTS_SITE_KEY);
  // Where the request came from (impact reporting IR-31, migration 0343): the database counts it
  // once a month while the place_counts legal switch is on, and keeps nothing against the person.
  const area = areaHeader(request.cf);
  if (area) headers.set('x-rfa-area', area);
  headers.set('apikey', env.SUPABASE_ANON_KEY);
  if (!headers.has('authorization'))
    headers.set('authorization', `Bearer ${env.SUPABASE_ANON_KEY}`);
  const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/${target}${url.search}`, {
    method: request.method,
    headers,
    body: request.method === 'GET' ? null : await request.text()
  });
  const out = new Headers();
  for (const h of ['content-type', 'content-range']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  // Account data is never stored by the browser, the service worker or any cache.
  out.set('cache-control', 'no-store');
  const passCall = target === PASS_CALL;
  const text = passCall ? await upstream.text() : null;
  const cookie = await registeredCookie({
    key: env.REGISTERED_COOKIE_KEY,
    anonKey: env.SUPABASE_ANON_KEY,
    target,
    request,
    status: upstream.status,
    body: async () => text ?? '',
    nowSec: Date.now() / 1000
  });
  if (cookie) out.set('set-cookie', cookie);
  return new Response(passCall ? text : upstream.body, { status: upstream.status, headers: out });
}
