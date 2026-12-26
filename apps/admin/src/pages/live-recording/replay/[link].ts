// People → Live recording → one replay file (LS-REC4b2a; live sessions spec §4b, FR-28, FR-32).
// The session service signed the link after the database checked that this person may play the
// copy and audited it; this passes the file (with a single byte range, so players can seek)
// from the site straight to the browser. Nothing is stored or logged here, and only links in the
// session service's own shape are fetched, from the site's own replay path.
import type { APIRoute } from 'astro';
import { SITE_URL } from 'astro:env/server';
import { REPLAY_HEADERS, REPLAY_LINK, canSeeRecordingPage } from '../../../lib/live-recording';

const answer = async (request: Request, link: string | undefined) => {
  if (!link || !REPLAY_LINK.test(link)) return new Response('No such file.', { status: 404 });
  const range = request.headers.get('range');
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}/live/api/replay/${link}`, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: range && range.length <= 100 ? { range } : {},
      redirect: 'error'
    });
  } catch {
    return new Response('The session service did not answer.', { status: 502 });
  }
  if (![200, 206, 416].includes(res.status)) {
    return new Response(res.status === 403 ? 'This replay link has ended.' : 'No such file.', {
      status: res.status === 403 ? 403 : 404
    });
  }
  const headers = new Headers({
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-disposition': 'inline'
  });
  for (const h of REPLAY_HEADERS) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(request.method === 'HEAD' ? null : res.body, {
    status: res.status,
    headers
  });
};

export const GET: APIRoute = async ({ locals, params, request }) => {
  if (!canSeeRecordingPage(locals.roles)) return new Response('Not allowed.', { status: 403 });
  return answer(request, params.link);
};

export const HEAD: APIRoute = GET;
