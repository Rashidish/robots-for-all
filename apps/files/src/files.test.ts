// The files service (submissions S1, ADR-0023): files are checked before the database is asked;
// photos with EXIF are refused; links are signed, expire and are given only for files the
// database allows; clean-up removes deleted work's files.
import { describe, expect, it } from 'vitest';
import {
  type Bucket,
  checkClip,
  checkScan,
  sniffVideo,
  videoHasLocation,
  checkUpload,
  cleanUp,
  featureShelf,
  makerSweep,
  type Env,
  handle,
  hasMetadata,
  LINK_SECONDS,
  sha256,
  signedLink,
  sniff
} from './handler';

const SUB = 'a'.repeat(64);
const TICKET = '11111111-1111-4111-8111-111111111111';
const KEY = `sub/${SUB}/${TICKET}`;

function bucket(): Bucket & { files: Map<string, ArrayBuffer> } {
  const files = new Map<string, ArrayBuffer>();
  return {
    files,
    async put(key, value) {
      files.set(key, value);
      return {};
    },
    async get(key) {
      const f = files.get(key);
      return f ? { body: f, httpMetadata: { contentType: 'image/webp' } } : null;
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) files.delete(k);
    }
  };
}

const envWith = (b = bucket()): Env => ({
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  LINK_KEY: 'k'.repeat(48),
  EVIDENCE: b
});

/** A database stand-in: records the calls, answers by function name. */
function db(answers: Record<string, { status?: number; body: unknown }>) {
  const calls: { fn: string; args: Record<string, unknown>; auth: string }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const fn = String(input).split('/rpc/')[1] ?? '';
    calls.push({
      fn,
      args: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      auth: String((init?.headers as Record<string, string>).authorization)
    });
    const a = answers[fn] ?? { body: null };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as typeof fetch;
  return { calls, fetch: fetcher };
}

const webp = (extra: Uint8Array = new Uint8Array()) => {
  const head = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
  const out = new Uint8Array(head.length + 4 + 10 + extra.length);
  out.set(head);
  out.set([10, 0, 0, 0], head.length);
  out.set(extra, head.length + 14);
  return out;
};
const exifChunk = () => {
  const c = new Uint8Array(12);
  c.set(new TextEncoder().encode('EXIF'));
  c.set([4, 0, 0, 0], 4);
  return c;
};
const jpeg = (withExif: boolean) =>
  new Uint8Array([
    0xff,
    0xd8,
    ...(withExif ? [0xff, 0xe1, 0x00, 0x04, 0x45, 0x78] : [0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]),
    0xff,
    0xda,
    0x00,
    0x02,
    0x01,
    0x02,
    0xff,
    0xd9
  ]);

const uploadRequest = (body: Uint8Array, meta: object, type = 'photo') =>
  new Request('https://robotsforall.org.za/files/upload', {
    method: 'POST',
    headers: {
      authorization: 'Bearer learner.session.token',
      'x-rfa-upload': JSON.stringify({ submission: SUB, type, position: 8, meta })
    },
    body: body as Uint8Array<ArrayBuffer>
  });
const PHOTO_META = { face_check: 'passed', description: 'The whole robot', shot: 'whole' };

describe('what a file is', () => {
  it('knows photos and programs by their bytes, not their names', () => {
    expect(sniff(webp())).toBe('image/webp');
    expect(sniff(jpeg(false))).toBe('image/jpeg');
    expect(sniff(new TextEncoder().encode('{"format": "robot-for-all-program"}'))).toBe(
      'application/json'
    );
    expect(sniff(new TextEncoder().encode('<html>'))).toBeNull();
    expect(sniff(new TextEncoder().encode('{not json'))).toBeNull();
  });

  it('finds EXIF in JPEG and WebP photos (location lives there)', () => {
    expect(hasMetadata(jpeg(true), 'image/jpeg')).toBe(true);
    expect(hasMetadata(jpeg(false), 'image/jpeg')).toBe(false);
    expect(hasMetadata(webp(exifChunk()), 'image/webp')).toBe(true);
    expect(hasMetadata(webp(), 'image/webp')).toBe(false);
  });

  it('checks the upload description', () => {
    expect(
      checkUpload(JSON.stringify({ submission: SUB, type: 'photo', position: 8, meta: PHOTO_META }))
    ).not.toBeNull();
    expect(checkUpload(JSON.stringify({ submission: SUB, type: 'video', position: 8 }))).toBeNull();
    expect(checkUpload(JSON.stringify({ submission: SUB, type: 'code', position: 2 }))).toBeNull();
    expect(
      checkUpload(
        JSON.stringify({ submission: SUB, type: 'photo', position: 8, meta: { name: 'Thandi' } })
      )
    ).toBeNull();
    // A teacher's photo in Collect mode (SUB-2a).
    expect(
      checkUpload(
        JSON.stringify({
          submission: SUB,
          type: 'photo',
          position: 9,
          meta: { ...PHOTO_META, source: 'collect' }
        })
      )
    ).not.toBeNull();
  });
});

describe('uploading (§3, §9)', () => {
  it('stores a checked photo under the ticket the database gives, then records it', async () => {
    const b = bucket();
    const d = db({ begin_upload: { body: TICKET }, finish_upload: { body: KEY } });
    const body = webp();
    const res = await handle(uploadRequest(body, PHOTO_META), envWith(b), { fetch: d.fetch });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      key: KEY,
      bytes: body.length,
      sha256: await sha256(body.buffer)
    });
    expect([...b.files.keys()]).toEqual([KEY]);
    expect(d.calls.map((c) => [c.fn, c.auth])).toEqual([
      ['begin_upload', 'Bearer learner.session.token'],
      ['finish_upload', 'Bearer service']
    ]);
    expect(d.calls[0]?.args).toMatchObject({ p_content_type: 'image/webp', p_meta: PHOTO_META });
  });

  it('refuses photos with EXIF, wrong kinds and big files before asking the database', async () => {
    const d = db({});
    const env = envWith();
    expect((await handle(uploadRequest(jpeg(true), PHOTO_META), env, d)).status).toBe(422);
    expect(
      (await handle(uploadRequest(new TextEncoder().encode('{}'), PHOTO_META), env, d)).status
    ).toBe(415);
    expect((await handle(uploadRequest(webp(), {}, 'code'), env, d)).status).toBe(415);
    expect((await handle(uploadRequest(new Uint8Array(204_801), PHOTO_META), env, d)).status).toBe(
      413
    );
    expect(d.calls).toEqual([]);
  });

  it('a full quota says so; a refusal stores nothing', async () => {
    const b = bucket();
    const d = db({ begin_upload: { status: 400, body: { message: 'quota: storage is full' } } });
    const res = await handle(uploadRequest(webp(), PHOTO_META), envWith(b), d);
    expect(res.status).toBe(507);
    expect(b.files.size).toBe(0);
  });

  it('needs a session', async () => {
    const req = new Request('https://robotsforall.org.za/files/upload', { method: 'POST' });
    expect((await handle(req, envWith(), db({}))).status).toBe(401);
  });
});

describe('seeing files (§7)', () => {
  it('signs links only for files the database allows, and they expire', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const env = envWith(b);
    const other = `sub/${SUB}/22222222-2222-4222-8222-222222222222`;
    const d = db({ files_i_may_see: { body: [KEY] } });
    const now = Date.UTC(2026, 11, 5, 10);
    const res = await handle(
      new Request('https://robotsforall.org.za/files/links', {
        method: 'POST',
        headers: { authorization: 'Bearer teacher.session' },
        body: JSON.stringify({ keys: [KEY, other] })
      }),
      env,
      { fetch: d.fetch, now: () => now }
    );
    const { links } = (await res.json()) as { links: Record<string, string> };
    expect(Object.keys(links)).toEqual([KEY]);
    const link = links[KEY] ?? '';
    const get = (at: number, path = link) =>
      handle(new Request(`https://robotsforall.org.za${path}`), env, {
        fetch: d.fetch,
        now: () => at
      });
    const ok = await get(now + 1000);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('private, max-age=600');
    expect(ok.headers.get('content-security-policy')).toContain('sandbox');
    expect((await get(now + (LINK_SECONDS + 1) * 1000)).status).toBe(410);
    // A link for another file, or a changed signature, finds nothing.
    expect(
      (await get(now, link.replace(TICKET, '22222222-2222-4222-8222-222222222222'))).status
    ).toBe(404);
    const forged = await signedLink({ ...env, LINK_KEY: 'x'.repeat(48) }, KEY, now / 1000 + 60);
    expect((await get(now, forged)).status).toBe(404);
  });
});

describe('moderation links (assessment ASM-6c2)', () => {
  it('signs links for a moderator outside the school only for files their link opens', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const d = db({ moderation_link_files: { body: [KEY] } });
    const post = (body: unknown) =>
      handle(
        new Request('https://robotsforall.org.za/files/moderation-links', {
          method: 'POST',
          body: JSON.stringify(body)
        }),
        envWith(b),
        { fetch: d.fetch, now: () => Date.UTC(2026, 11, 5, 10) }
      );
    expect((await post({ keys: [KEY] })).status).toBe(400);
    const res = await post({ keys: [KEY], link: 'L'.repeat(32) });
    const { links } = (await res.json()) as { links: Record<string, string> };
    expect(Object.keys(links)).toEqual([KEY]);
    // Asked as the service, with the link's secret for the database to check.
    expect(d.calls).toEqual([
      {
        fn: 'moderation_link_files',
        args: { p_token: 'L'.repeat(32), p_keys: [KEY] },
        auth: 'Bearer service'
      }
    ]);
  });
});

describe('clean-up', () => {
  it('removes deleted work’s files and tells the database', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const d = db({ files_to_remove: { body: [KEY] } });
    expect(await cleanUp(envWith(b), d)).toBe(1);
    expect(b.files.size).toBe(0);
    expect(d.calls.at(-1)).toMatchObject({ fn: 'files_removed', args: { p_keys: [KEY] } });
  });
});

describe('the featured shelf (project library PL-c4a)', () => {
  it('asks the database to choose this month’s shelf', async () => {
    const d = db({ library_feature_month: { body: 12 } });
    expect(await featureShelf(envWith(bucket()), d)).toBe(12);
    expect(d.calls).toEqual([{ fn: 'library_feature_month', args: {}, auth: 'Bearer service' }]);
    expect(await featureShelf(envWith(bucket()), db({}))).toBe(0);
  });
});

describe('maker badges (project library PL-e3a)', () => {
  it('asks the database to record the badges makers newly reached', async () => {
    const d = db({ library_maker_sweep: { body: 3 } });
    expect(await makerSweep(envWith(bucket()), d)).toBe(3);
    expect(d.calls).toEqual([{ fn: 'library_maker_sweep', args: {}, auth: 'Bearer service' }]);
    expect(await makerSweep(envWith(bucket()), db({}))).toBe(0);
  });
});

describe('files for the AI judge (project library PL-19)', () => {
  const RUN = '22222222-2222-4222-8222-222222222222';
  const JUDGE = 'j'.repeat(40);
  const judgeRequest = (key: string | null, run: unknown = RUN) =>
    new Request('https://robotsforall.org.za/files/judge', {
      method: 'POST',
      headers: key === null ? {} : { 'x-rfa-judge': key },
      body: JSON.stringify({ run })
    });

  it('serves only the run’s files, and only to the helper service', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    b.files.set(`sub/${SUB}/33333333-3333-4333-8333-333333333333`, webp().buffer);
    const env = { ...envWith(b), JUDGE_KEY: JUDGE };
    const d = db({ library_run_keys: { body: [KEY] } });
    expect((await handle(judgeRequest(null), env, d)).status).toBe(404);
    expect((await handle(judgeRequest('x'.repeat(40)), env, d)).status).toBe(404);
    expect((await handle(judgeRequest(JUDGE, 'not-a-run'), env, d)).status).toBe(400);
    expect(d.calls).toEqual([]);
    const res = await handle(judgeRequest(JUDGE), env, d);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { files: { key: string; type: string; data: string }[] };
    expect(body.files).toHaveLength(1);
    expect(body.files[0]?.key).toBe(KEY);
    expect(body.files[0]?.type).toBe('image/webp');
    expect(atob(body.files[0]?.data ?? '').slice(0, 4)).toBe('RIFF');
    expect(d.calls).toEqual([
      { fn: 'library_run_keys', args: { p_run: RUN }, auth: 'Bearer service' }
    ]);
  });

  it('is closed while no judge key is set', async () => {
    const d = db({});
    expect((await handle(judgeRequest(JUDGE), envWith(), d)).status).toBe(404);
  });
});

describe('the program of a hand-in for the AI check (submissions SUB-4a)', () => {
  const RUN = '44444444-4444-4444-8444-444444444444';
  const JUDGE = 'j'.repeat(40);
  const checkRequest = (key: string | null) =>
    new Request('https://robotsforall.org.za/files/check', {
      method: 'POST',
      headers: key === null ? {} : { 'x-rfa-judge': key },
      body: JSON.stringify({ run: RUN })
    });

  it('serves only the files the database lists for the check, and only to the helper', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const env = { ...envWith(b), JUDGE_KEY: JUDGE };
    const d = db({ ai_check_run_keys: { body: [{ ai_check_run_keys: KEY }] } });
    expect((await handle(checkRequest(null), env, d)).status).toBe(404);
    expect(d.calls).toEqual([]);
    const res = await handle(checkRequest(JUDGE), env, d);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { files: { key: string }[] };
    expect(body.files.map((f) => f.key)).toEqual([KEY]);
    expect(d.calls).toEqual([
      { fn: 'ai_check_run_keys', args: { p_run: RUN }, auth: 'Bearer service' }
    ]);
    const none = db({ ai_check_run_keys: { body: [] } });
    const empty = (await (await handle(checkRequest(JUDGE), env, none)).json()) as {
      files: unknown[];
    };
    expect(empty.files).toEqual([]);
  });

  it('serves a marking run’s files the same way (assessment ASM-8b1)', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const env = { ...envWith(b), JUDGE_KEY: JUDGE };
    // A scanned script page goes to AI moderation of marking (ASM-9c), and nowhere else.
    const SCANNED = `scan/${'a'.repeat(32)}/${TICKET}`;
    b.files.set(SCANNED, webp().buffer);
    const d = db({
      ai_marking_run_keys: {
        body: [{ ai_marking_run_keys: KEY }, { ai_marking_run_keys: SCANNED }]
      }
    });
    const check = db({ ai_check_run_keys: { body: [{ ai_check_run_keys: SCANNED }] } });
    const checked = await handle(
      new Request('https://robotsforall.org.za/files/check', {
        method: 'POST',
        headers: { 'x-rfa-judge': JUDGE },
        body: JSON.stringify({ run: RUN })
      }),
      env,
      check
    );
    expect(((await checked.json()) as { files: unknown[] }).files).toEqual([]);
    const req = (key: string | null) =>
      new Request('https://robotsforall.org.za/files/moderate', {
        method: 'POST',
        headers: key === null ? {} : { 'x-rfa-judge': key },
        body: JSON.stringify({ run: RUN })
      });
    expect((await handle(req(null), env, d)).status).toBe(404);
    const res = await handle(req(JUDGE), env, d);
    expect(((await res.json()) as { files: { key: string }[] }).files.map((f) => f.key)).toEqual([
      KEY,
      SCANNED
    ]);
    expect(d.calls).toEqual([
      { fn: 'ai_marking_run_keys', args: { p_run: RUN }, auth: 'Bearer service' }
    ]);
  });
});

describe('a published project’s files (project library PL-b1)', () => {
  const PROJECT = '1'.repeat(32);
  const get = (path: string) => new Request(`https://robotsforall.org.za${path}`);

  it('serves a file the database lists for the project, publicly and briefly cached', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const d = db({ library_public_file: { body: KEY } });
    const res = await handle(get(`/files/library/${PROJECT}/${TICKET}`), envWith(b), d);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(res.headers.get('content-type')).toBe('image/webp');
    expect(d.calls).toEqual([
      {
        fn: 'library_public_file',
        args: { p_project: PROJECT, p_item: TICKET },
        auth: 'Bearer service'
      }
    ]);
  });

  it('is a 404 for anything else', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const none = db({ library_public_file: { body: null } });
    expect(
      (await handle(get(`/files/library/${PROJECT}/${TICKET}`), envWith(b), none)).status
    ).toBe(404);
    expect((await handle(get(`/files/library/x/${TICKET}`), envWith(b), none)).status).toBe(404);
    expect((await handle(get(`/files/library/${PROJECT}/../get`), envWith(b), none)).status).toBe(
      404
    );
    expect(none.calls).toHaveLength(1);
  });
});

describe('a remote build gallery photo (SUB-4d4)', () => {
  const ENTRY = '2'.repeat(32);
  const get = (path: string) => new Request(`https://robotsforall.org.za${path}`);

  it('serves only a photo the database shows for the entry, publicly and briefly cached', async () => {
    const b = bucket();
    b.files.set(KEY, webp().buffer);
    const d = db({ gallery_public_file: { body: KEY } });
    const res = await handle(get(`/files/gallery/${ENTRY}/${TICKET}`), envWith(b), d);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(d.calls).toEqual([
      {
        fn: 'gallery_public_file',
        args: { p_entry: ENTRY, p_item: TICKET },
        auth: 'Bearer service'
      }
    ]);
    const none = db({ gallery_public_file: { body: null } });
    expect((await handle(get(`/files/gallery/${ENTRY}/${TICKET}`), envWith(b), none)).status).toBe(
      404
    );
    expect((await handle(get(`/files/gallery/x/${TICKET}`), envWith(b), none)).status).toBe(404);
    expect(none.calls).toHaveLength(1);
  });
});

describe('scanned paper scripts (assessment ASM-9a)', () => {
  const ALLOC = '33333333-3333-4333-8333-333333333333';
  const LEARNER = '44444444-4444-4444-8444-444444444444';
  const SCAN = `scan/${ALLOC.replaceAll('-', '')}/${TICKET}`;
  const scanRequest = (body: Uint8Array, meta: object) =>
    new Request('https://robotsforall.org.za/files/scan', {
      method: 'POST',
      headers: { authorization: 'Bearer teacher.session', 'x-rfa-scan': JSON.stringify(meta) },
      body: body as Uint8Array<ArrayBuffer>
    });
  const META = { allocation: ALLOC, learner: LEARNER, page: 2, covered: true };

  it('checks the scan description: the name area must be covered', () => {
    expect(checkScan(JSON.stringify(META))).toEqual({
      allocation: ALLOC,
      learner: LEARNER,
      page: 2
    });
    expect(checkScan(JSON.stringify({ ...META, covered: false }))).toBeNull();
    expect(checkScan(JSON.stringify({ ...META, page: 21 }))).toBeNull();
    expect(checkScan(JSON.stringify({ ...META, learner: 'Thandi' }))).toBeNull();
    expect(checkScan(null)).toBeNull();
  });

  it('stores a page as the teacher, under the ticket, and links it for the school only', async () => {
    const b = bucket();
    const d = db({
      begin_scan_upload: { body: TICKET },
      finish_scan_upload: { body: SCAN },
      scan_files_i_may_see: { body: [SCAN] }
    });
    const env = envWith(b);
    const res = await handle(scanRequest(webp(), META), env, { fetch: d.fetch });
    expect(res.status).toBe(201);
    expect([...b.files.keys()]).toEqual([SCAN]);
    expect(d.calls.map((c) => [c.fn, c.auth])).toEqual([
      ['begin_scan_upload', 'Bearer teacher.session'],
      ['finish_scan_upload', 'Bearer service']
    ]);
    expect(d.calls[0]?.args).toMatchObject({ p_page: 2, p_name_covered: true });

    const now = Date.UTC(2027, 1, 10);
    const linked = await handle(
      new Request('https://robotsforall.org.za/files/links', {
        method: 'POST',
        headers: { authorization: 'Bearer dh.session' },
        body: JSON.stringify({ keys: [SCAN] })
      }),
      env,
      { fetch: d.fetch, now: () => now }
    );
    const { links } = (await linked.json()) as { links: Record<string, string> };
    expect(d.calls.at(-1)?.fn).toBe('scan_files_i_may_see');
    const got = await handle(new Request(`https://robotsforall.org.za${links[SCAN]}`), env, {
      fetch: d.fetch,
      now: () => now
    });
    expect(got.status).toBe(200);
  });

  it('refuses uncovered pages, non-photos and photos with metadata before asking', async () => {
    const d = db({});
    const env = envWith();
    expect((await handle(scanRequest(webp(), { ...META, covered: false }), env, d)).status).toBe(
      400
    );
    expect((await handle(scanRequest(new TextEncoder().encode('{}'), META), env, d)).status).toBe(
      415
    );
    expect((await handle(scanRequest(jpeg(true), META), env, d)).status).toBe(422);
    expect(d.calls).toEqual([]);
  });

  it('a refusal from the database stores nothing', async () => {
    const b = bucket();
    const d = db({
      begin_scan_upload: { status: 403, body: { message: 'scans are not on for this school' } }
    });
    const res = await handle(scanRequest(webp(), META), envWith(b), d);
    expect(res.status).toBe(403);
    expect(b.files.size).toBe(0);
  });

  it('the clean-up first queues the scans of schools that turned scans off', async () => {
    const d = db({ files_to_remove: { body: [] } });
    await cleanUp(envWith(), d);
    expect(d.calls.map((c) => c.fn)).toEqual(['script_scans_sweep', 'files_to_remove']);
  });
});

describe('video hand-ins (submissions SUB-6a)', () => {
  const META = {
    submission: SUB,
    position: 9,
    duration_s: 12.34,
    has_audio: false,
    face_check: 'passed',
    source: 'camera'
  };
  const webm = () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 2, 3]);
  const mp4 = (extra: number[] = []) =>
    new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, ...extra]);
  const clipRequest = (body: Uint8Array, meta: object) =>
    new Request('https://robotsforall.org.za/files/video', {
      method: 'POST',
      headers: {
        authorization: 'Bearer learner.session.token',
        'x-rfa-video': JSON.stringify(meta)
      },
      body: body as Uint8Array<ArrayBuffer>
    });

  it('checks the clip and what it really is', () => {
    expect(checkClip(JSON.stringify(META))).toMatchObject({
      duration_s: 12.3,
      face_check: 'passed'
    });
    expect(checkClip(JSON.stringify({ ...META, duration_s: 16 }))).toBeNull();
    expect(checkClip(JSON.stringify({ ...META, face_check: 'blurred' }))).toBeNull();
    expect(checkClip(JSON.stringify({ ...META, source: 'gallery' }))).toBeNull();
    expect(sniffVideo(webm())).toBe('video/webm');
    expect(sniffVideo(mp4())).toBe('video/mp4');
    expect(sniffVideo(webp())).toBeNull();
    expect(videoHasLocation(mp4([0xa9, 0x78, 0x79, 0x7a]))).toBe(true);
    expect(videoHasLocation(mp4())).toBe(false);
  });

  it("stores a clip under its ticket, and refuses photos, locations and the database's no", async () => {
    const b = bucket();
    const key = `sub/${SUB}/${TICKET}`;
    const d = db({ begin_video_upload: { body: TICKET }, finish_video_upload: { body: key } });
    const res = await handle(clipRequest(webm(), META), envWith(b), { fetch: d.fetch });
    expect(res.status).toBe(201);
    expect([...b.files.keys()]).toEqual([key]);
    expect(d.calls.map((c) => [c.fn, c.auth])).toEqual([
      ['begin_video_upload', 'Bearer learner.session.token'],
      ['finish_video_upload', 'Bearer service']
    ]);
    expect(d.calls[0]?.args).toMatchObject({
      p_content_type: 'video/webm',
      p_duration: 12.3,
      p_has_audio: false
    });

    const none = db({});
    expect((await handle(clipRequest(webp(), META), envWith(), { fetch: none.fetch })).status).toBe(
      415
    );
    expect(
      (
        await handle(clipRequest(mp4([0xa9, 0x78, 0x79, 0x7a]), META), envWith(), {
          fetch: none.fetch
        })
      ).status
    ).toBe(422);
    expect(none.calls).toEqual([]);
    const no = db({ begin_video_upload: { status: 403, body: { message: 'video: not on' } } });
    const kept = bucket();
    const refused = await handle(clipRequest(webm(), META), envWith(kept), { fetch: no.fetch });
    expect(refused.status).toBe(403);
    expect(kept.files.size).toBe(0);
  });
});
