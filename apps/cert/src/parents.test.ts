// Parent engagement PE-19: a parent's certificate for one of their badges. The name is used for
// the PDF and forgotten; the database decides whether the parent holds the badge.
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Env, handle } from './handler';
import { drawableSvg } from './svg';

const USER = '44444444-4444-4444-8444-444444444444';
const NOW = 1_800_000_000_000;
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 3).toString('base64') }),
  NAME_KEY_CURRENT: '1',
  SITE_URL: 'https://robotsforall.org.za'
};
const fonts = () =>
  Promise.resolve({
    regular: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Regular.ttf')),
    bold: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Bold.ttf'))
  });
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, amr: [{ timestamp: NOW / 1000 }] })}.sig`;

let calls: { fn: string; body: Record<string, unknown> }[];
let holds: boolean;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: USER, email: 'p@example.org' });
  if (url.endsWith('/badges/home-builder.svg')) {
    return new Response(readFileSync('content/badges/home-builder.svg', 'utf8'));
  }
  const fn = /\/rpc\/(\w+)$/.exec(url)?.[1] ?? '';
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  calls.push({ fn, body });
  if (fn === 'parent_badge_certificate_code') {
    return holds
      ? Response.json([{ code: 'RFA-PRNT-23', issued_on: '2027-01-20', awarded_at: '2027-01-16' }])
      : Response.json({ message: 'you have not earned this badge' }, { status: 403 });
  }
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const post = (body: unknown) =>
  handle(
    new Request('https://robotsforall.org.za/cert/parent-badge', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW, fonts }
  );

beforeEach(() => {
  calls = [];
  holds = true;
});

describe('parent badge certificates (PE-19)', () => {
  it('a one-page PDF for a badge the parent holds; the name is used and forgotten', async () => {
    const res = await post({ badge: 'home-builder', name: 'Thandi Mokoena', language: 'zu' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="certificate-home-builder.pdf"'
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    expect(calls).toEqual([
      { fn: 'parent_badge_certificate_code', body: { p_user: USER, p_badge: 'home-builder' } }
    ]);
    expect(JSON.stringify(calls)).not.toContain('Thandi');
  });

  it('refuses a badge the parent does not hold, a bad name or another badge', async () => {
    holds = false;
    const res = await post({ badge: 'home-builder', name: 'Thandi' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ message: 'you have not earned this badge' });
    expect((await post({ badge: 'home-builder', name: '1' })).status).toBe(422);
    expect((await post({ badge: 'first-build', name: 'Thandi' })).status).toBe(400);
  });

  it('every parent badge picture can be drawn on a certificate', () => {
    for (const id of ['curious-parent', 'home-builder', 'showcase-supporter', 'steady-supporter']) {
      expect(drawableSvg(readFileSync(`content/badges/${id}.svg`, 'utf8'))).toBe(true);
    }
  });
});
