// Competition certificates (CPT-5, CP-12).
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { about, awardName, bandWords, medal, medalFor, printable, rosette } from './competitions';
import { encryptName, loadKeys, toBytea } from './crypto';
import { type Env, handle } from './handler';
import { drawableSvg } from './svg';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const AWARD = '22222222-2222-4222-8222-222222222222';
const CLASS = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const COMP = '55555555-5555-4555-8555-555555555555';
const NOW = 1_800_000_000_000;
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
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

let rows: Record<string, unknown>[];
let asked: Record<string, unknown>[];
let issued: unknown[];
let design: Record<string, unknown>;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user'))
    return Response.json({ id: USER, email: 'teacher@example.org' });
  const fn = /\/rpc\/(\w+)$/.exec(url)?.[1] ?? '';
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  switch (fn) {
    case 'competition_certificates_for':
      asked.push(body);
      return Response.json(body['p_by'] === USER ? rows : []);
    case 'competition_certificate_design':
      return Response.json(design);
    case 'certificate_label':
      return Response.json('Sizwe Primary');
    case 'issue_competition_code':
      issued.push(body);
      return Response.json('RFA-NEWC-23');
    case 'verify_certificate':
      return Response.json([{ issued_by_label: 'Sizwe Primary' }]);
    default:
      return new Response('{}', { status: 404 });
  }
}) as typeof fetch;

const post = (body: unknown) =>
  handle(
    new Request('https://robotsforall.org.za/cert/competition', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW, fonts }
  );

const row = async (over: Record<string, unknown> = {}) => {
  const key = (await loadKeys(env.NAME_KEYS)).get(1);
  if (!key) throw new Error('no key');
  return {
    award_id: AWARD,
    learner_id: LEARNER,
    competition: 'Robot Race',
    place: 1,
    bracket: '4-6',
    team_name: 'Bolts',
    team_nicknames: ['Ben', 'Zee'],
    awarded_at: '2026-12-04T10:00:00Z',
    code: null,
    certificate_name: toBytea(await encryptName(key, LEARNER, 'Thandiwe Radebe')),
    key_version: 1,
    language: 'en',
    official: false,
    ...over
  };
};

beforeEach(() => {
  rows = [];
  asked = [];
  issued = [];
  design = { design: 'ours', taking_part: true, places: true, awards: true, branding: null };
});

describe('competition certificates', () => {
  it('medals use only shapes the PDF can draw, and no words', () => {
    for (const p of [null, 1, 2, 3]) {
      expect(drawableSvg(medal(p))).toBe(true);
      expect(medal(p)).not.toMatch(/<text/);
    }
  });

  it("awards (CPT-4d) draw a rosette without words and take the listed award's words", () => {
    expect(drawableSvg(rosette())).toBe(true);
    expect(rosette()).not.toMatch(/<text/);
    expect(awardName('en', { award_kind: 'teamwork', award_name: null })).toBe('Teamwork award');
    expect(awardName('en', { award_kind: 'own', award_name: 'Tidiest wiring' })).toBe(
      'Tidiest wiring'
    );
    expect(awardName('en', { award_kind: null, award_name: null })).toBeNull();
  });

  it('a project’s medal band (EV-SF-b3) prints in words and colours the medal, never a mark', async () => {
    expect(bandWords('en', { medal_band: 'gold' })).toBe('Medal band: Gold');
    expect(bandWords('en', { medal_band: 'commended' })).toBe('Medal band: Highly commended');
    expect(bandWords('en', { medal_band: null })).toBeNull();
    expect(bandWords('en', { medal_band: 'platinum' })).toBeNull();
    expect(medalFor({ place: null, medal_band: 'silver' })).toBe(medal(2));
    expect(medalFor({ place: null, medal_band: 'commended' })).toBe(medal(null));
    expect(medalFor({ place: 1, medal_band: 'bronze' })).toBe(medal(1));
    rows = [await row({ place: null, medal_band: 'gold' })];
    const res = await post({ award: AWARD });
    expect(res.status).toBe(200);
    expect((await PDFDocument.load(new Uint8Array(await res.arrayBuffer()))).getPageCount()).toBe(
      1
    );
  });

  it('names the bracket and the team with its nicknames', () => {
    expect(
      about('en', { bracket: '4-6', team_name: 'Bolts', team_nicknames: ['Ben', 'Zee'] })
    ).toBe('Grades 4 to 6. Team Bolts: Ben, Zee');
    expect(about('en', { bracket: 'adults', team_name: null, team_nicknames: null })).toBe(
      'Adults'
    );
  });

  it('a class’s certificates: one PDF, codes issued with the school’s label, never stored', async () => {
    rows = [
      await row(),
      await row({ award_id: `${AWARD.slice(0, -1)}3`, place: null, code: 'RFA-ABCD-23' })
    ];
    const res = await post({ competition: COMP, class: CLASS });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="competition-certificates.pdf"'
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    expect(issued).toEqual([{ p_award: AWARD, p_label: 'Sizwe Primary' }]);
    expect(asked[0]).toEqual({ p_by: USER, p_award: null, p_competition: COMP, p_class: CLASS });
  });

  it('official competitions are awarded by Robots For All', async () => {
    rows = [await row({ official: true })];
    expect((await post({ award: AWARD })).status).toBe(200);
    expect(issued).toEqual([{ p_award: AWARD, p_label: 'Robots For All' }]);
  });

  it('refuses what is not yours or badly asked, without echoing anything', async () => {
    const res = await post({ award: AWARD });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toMatch(/Thandi/);
    expect((await post({ award: 'nope' })).status).toBe(400);
    expect((await post({ competition: COMP })).status).toBe(400);
  });

  it('prints only the kinds the event gives (EV-25)', async () => {
    const d = { design: 'ours' as const, taking_part: false, places: true, awards: false };
    expect(printable(d, { place: null, award_kind: null })).toBe(false);
    expect(printable(d, { place: 2, award_kind: null })).toBe(true);
    expect(printable(d, { place: null, award_kind: 'teamwork' })).toBe(false);
    expect(printable({ design: 'ours' }, { place: null, award_kind: null })).toBe(true);
    design = { ...d };
    rows = [
      await row(),
      await row({ award_id: `${AWARD.slice(0, -1)}3`, place: null, code: 'RFA-ABCD-23' })
    ];
    const res = await post({ competition: COMP, class: CLASS });
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    rows = [await row({ place: null })];
    expect((await post({ award: AWARD })).status).toBe(404);
  });

  it('refuses to print when the outside body issues the certificates', async () => {
    design = { design: 'off' };
    rows = [await row()];
    const res = await post({ award: AWARD });
    expect(res.status).toBe(409);
    expect(issued).toEqual([]);
  });

  it('draws the branding pack’s logos and colour (EV-26)', async () => {
    const svg = Buffer.from(
      '<svg viewBox="0 0 20 10"><path d="M0 0 L20 0 L20 10 Z" fill="#00594f"/></svg>'
    ).toString('base64');
    design = {
      design: 'branding',
      branding: {
        organiser: 'Sunrise Primary',
        organiser_logo: PNG,
        outside_name: 'Robotics for Good',
        outside_logo: `data:image/svg+xml;base64,${svg}`,
        colour: '#00594f',
        runs_on: true
      }
    };
    rows = [await row()];
    const res = await post({ award: AWARD });
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    // A broken logo is left out, never a failed print.
    design = {
      ...design,
      branding: { organiser: 'Sunrise Primary', organiser_logo: 'data:image/png;base64,AAAA' }
    };
    expect((await post({ award: AWARD })).status).toBe(200);
  });
});
