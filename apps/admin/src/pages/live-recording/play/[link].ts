// People → Live recording → replay (live sessions spec §4b, FR-28, FR-32; LS-REC4b2b): one
// file of a recording, played through the back office from the session service's short-lived
// replay link, so the back office's strict CSP needs no other origin. Only for people who may see
// the page; the link itself was given only after the database checked the use and audited the
// play, and it ends after a few hours. Byte ranges pass through so a player can seek.
import type { APIRoute } from 'astro';
import { SITE_URL } from 'astro:env/server';
import { REPLAY_LINK, canSeeRecordingPage } from '../../../lib/live-recording';

const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

const play: APIRoute = async ({ locals, params, request }) => {
  if (!canSeeRecordingPage(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const link = params.link ?? '';
  if (!REPLAY_LINK.test(link)) return new Response('Not a replay link.', { status: 400 });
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
  const headers = new Headers({ 'content-disposition': 'inline' });
  for (const h of PASS) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(request.method === 'HEAD' ? null : res.body, {
    status: res.status,
    headers
  });
};

export const GET = play;
export const HEAD = play;
