// People → Live recording → a replay file (live sessions spec §4b, FR-28, FR-32; LS-REC4b2a).
// The session service signed this link for someone allowed to play the copy (the play is already
// in the audit log); the back office passes the file through from the site, with one byte range,
// so the page's Content-Security-Policy stays 'self'. The link ends after 3 hours.
import type { APIRoute } from 'astro';
import { SITE_URL } from 'astro:env/server';
import { canSeeRecordingPage, REPLAY_LINK } from '../../../lib/live-recording';

const PASSED = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

const file: APIRoute = async ({ locals, params, request }) => {
  if (!canSeeRecordingPage(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const link = params.link ?? '';
  if (!REPLAY_LINK.test(link)) return new Response('Not a replay link.', { status: 404 });
  const range = request.headers.get('range');
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}/live/api/replay/${link}`, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: range && /^bytes=\d*-\d*$/.test(range) ? { range } : {}
    });
  } catch {
    return new Response('The session service did not answer.', { status: 502 });
  }
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'content-disposition': 'inline'
  });
  for (const h of PASSED) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (![200, 206, 416].includes(res.status)) {
    return new Response(res.status === 403 ? 'This replay link has ended.' : 'No such file.', {
      status: res.status === 403 ? 403 : 404
    });
  }
  return new Response(request.method === 'HEAD' ? null : res.body, {
    status: res.status,
    headers
  });
};

export const GET = file;
export const HEAD = file;
