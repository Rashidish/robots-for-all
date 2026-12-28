// The files service (submissions spec §3, §7, §9; ADR-0023). Served on our own hostname at
// /files/, the only holder of the evidence bucket (R2). The database decides who may upload or
// see each file; this service checks the file itself and keeps the bucket private.
//   POST /files/upload  body: the file; headers: authorization (the learner's session),
//        x-rfa-upload: {"submission", "type", "position", "meta"} as JSON.
//        Checks size, kind and hash; refuses photos that still carry EXIF or location data;
//        asks the database for a five-minute ticket (quota, ownership), stores, then records.
//   POST /files/scan    body: one page of a paper script; headers: authorization (the
//        teacher's session), x-rfa-scan: {"allocation", "learner", "page", "covered"} as JSON.
//        Photos only, without metadata; the name area covered on the phone (assessment ASM-9a).
//   POST /files/video   body: a clip of up to 15 seconds and 2 MB (WebM or MP4); headers:
//        authorization, x-rfa-video: {"submission", "position", "duration_s", "has_audio",
//        "face_check", "source", "captured_at"} as JSON (submissions SUB-6a). The database checks
//        the video switch, the parent's consent, sound and the face check.
//   POST /files/links   {"keys": [...]} with the caller's session: signed links, 10 minutes,
//        for the files the database says they may see (hand-ins, and scans for the school's
//        staff).
//   GET  /files/get/<key>?e=<expiry>&s=<signature>: the file, private and never cached publicly.
//   POST /files/judge   {"run"} with x-rfa-judge: JUDGE_KEY (the helper service only): the photos
//        and program of one community project being judged (project library PL-19), base64,
//        only the files the database lists for that run, and only while the run is fresh.
//   POST /files/check   {"run"} with x-rfa-judge: JUDGE_KEY (the helper service only): the program
//        of one hand-in being AI checked (submissions SUB-4a), the same way, behind ai_checks.
//   POST /files/moderate {"run"}: the program, checked photos and scanned script pages of one
//        learner's formal work under AI first moderation (assessment ASM-8b1, ASM-9c), the same
//        way, behind ai_moderation (and script_scans for the pages).
//   GET  /files/library/<project>/<item>: a photo or the program of a published community project
//        (project library PL-4, PL-b1), public and cached for five minutes; anything the
//        database doesn't list for that project, or once it is withdrawn or hidden, is a 404.
//   GET  /files/gallery/<entry>/<item>: a photo of a remote build gallery entry (SUB-4d4), the same
//        way: only while the database shows that entry (reviewed, switched on, consent current).
// Clean-up (scheduled): files of deleted work are removed from the bucket.

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** The part of an R2 bucket this service uses (tests pass a map). */
export interface Bucket {
  put(
    key: string,
    value: ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<{
    body: ReadableStream | ArrayBuffer | null;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  /** Signs download links (a long random secret, `wrangler secret put LINK_KEY`). */
  LINK_KEY: string;
  EVIDENCE: Bucket;
  BY_ADDRESS?: RateLimiter;
  /** Shared with the helper service for the AI judge (`wrangler secret put JUDGE_KEY`). */
  JUDGE_KEY?: string;
}

export interface Deps {
  fetch: typeof fetch;
  now?: () => number;
}

/** Largest file: about 150 KB photos and 200 KB programs (spec §3.1, §3.2). */
export const MAX_BYTES = 204_800;
export const MAX_VIDEO_BYTES = 2_097_152;
/** How long a download link works. */
export const LINK_SECONDS = 600;

const SUBMISSION = /^[0-9a-f]{32,64}$/;
const KEY = /^sub\/[0-9a-f]{32,64}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SCAN_KEY =
  /^scan\/[0-9a-f]{32}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TYPES = new Set(['code', 'photo', 'file']);
const FACE = new Set(['passed', 'blurred', 'off']);
const SOURCES = new Set(['camera', 'gallery', 'editor', 'upload', 'collect']);

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer'
};
const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });

async function rpc<T>(
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>,
  asUser?: string
) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: asUser ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${asUser ?? env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    const status = res.status === 401 ? 401 : res.status === 403 ? 403 : 400;
    return { ok: false as const, status, message };
  }
  return { ok: true as const, body: body as T };
}

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(data: ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', data));
}

async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

/** A download link for one file, signed with LINK_KEY and good until `expires` (seconds). */
export async function signedLink(env: Env, key: string, expires: number): Promise<string> {
  const s = await hmac(env.LINK_KEY, `${key}|${expires}`);
  return `/files/get/${key}?e=${expires}&s=${s}`;
}

/** Constant-time comparison of two strings (hex signatures, the judge's key). */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * What the file really is, from its first bytes: a WebP or JPEG photo, or a program as JSON.
 * Null for anything else.
 */
export function sniff(bytes: Uint8Array): 'image/webp' | 'image/jpeg' | 'application/json' | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (bytes.length > 1 && (bytes[0] === 0x7b || bytes[0] === 0x5b)) {
    try {
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      return 'application/json';
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * True when a photo still carries metadata the phone should have removed (spec §3.2): a JPEG's
 * EXIF or XMP segment, or a WebP's EXIF or XMP chunk. Location lives there.
 */
export function hasMetadata(bytes: Uint8Array, type: string): boolean {
  if (type === 'image/jpeg') {
    let at = 2;
    while (at + 4 <= bytes.length && bytes[at] === 0xff) {
      const marker = bytes[at + 1] ?? 0;
      if (marker === 0xda || marker === 0xd9) return false; // image data starts
      const len = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
      if (marker === 0xe1) return true; // APP1: EXIF or XMP
      at += 2 + len;
    }
    return false;
  }
  if (type === 'image/webp') {
    let at = 12;
    while (at + 8 <= bytes.length) {
      const id = String.fromCharCode(...bytes.subarray(at, at + 4));
      if (id === 'EXIF' || id === 'XMP ') return true;
      const len =
        (bytes[at + 4] ?? 0) |
        ((bytes[at + 5] ?? 0) << 8) |
        ((bytes[at + 6] ?? 0) << 16) |
        ((bytes[at + 7] ?? 0) << 24);
      at += 8 + len + (len % 2);
    }
    return false;
  }
  return false;
}

interface Upload {
  submission: string;
  type: 'code' | 'photo' | 'file';
  position: number;
  meta: Record<string, string | boolean>;
}

/** The upload's description, checked. Null if anything is wrong. */
export function checkUpload(raw: string | null): Upload | null {
  if (!raw || raw.length > 2000) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const { submission, type, position, meta } = v as Record<string, unknown>;
  if (typeof submission !== 'string' || !SUBMISSION.test(submission)) return null;
  if (typeof type !== 'string' || !TYPES.has(type)) return null;
  if (typeof position !== 'number' || !Number.isInteger(position) || position < 8 || position > 20)
    return null;
  const m = (meta ?? {}) as Record<string, unknown>;
  if (typeof m !== 'object' || Array.isArray(m)) return null;
  const out: Record<string, string | boolean> = {};
  for (const [k, value] of Object.entries(m)) {
    if (k === 'face_check' && typeof value === 'string' && FACE.has(value)) out[k] = value;
    else if (k === 'source' && typeof value === 'string' && SOURCES.has(value)) out[k] = value;
    else if (k === 'shot' && typeof value === 'string' && /^[a-z]+(-[a-z]+)*$/.test(value))
      out[k] = value;
    else if (k === 'description' && typeof value === 'string' && value.length <= 120)
      out[k] = value;
    else if (k === 'runs' && typeof value === 'boolean') out[k] = value;
    else if (k === 'captured_at' && typeof value === 'string' && !Number.isNaN(Date.parse(value)))
      out[k] = value;
    else return null;
  }
  return { submission, type: type as Upload['type'], position, meta: out };
}

async function upload(request: Request, env: Env, deps: Deps, token: string) {
  const up = checkUpload(request.headers.get('x-rfa-upload'));
  if (!up) return reply(400, { error: 'bad upload' });
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BYTES) return reply(413, { error: 'too big' });
  const data = await request.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_BYTES) return reply(413, { error: 'too big' });
  const bytes = new Uint8Array(data);
  const kind = sniff(bytes);
  if (!kind || (up.type === 'photo') !== kind.startsWith('image/'))
    return reply(415, { error: 'wrong kind of file' });
  if (hasMetadata(bytes, kind)) return reply(422, { error: 'photo has metadata' });
  const hash = await sha256(data);
  const ticket = await rpc<string>(
    env,
    deps,
    'begin_upload',
    {
      p_submission: up.submission,
      p_type: up.type,
      p_position: up.position,
      p_content_type: kind,
      p_bytes: data.byteLength,
      p_sha256: hash,
      p_meta: up.meta
    },
    token
  );
  if (!ticket.ok) {
    const quota = /quota/.test(ticket.message);
    // MOD-g4bi: the school or club's storage, not the learner's own, says so.
    const full = /school/.test(ticket.message) ? 'school storage full' : 'storage full';
    return reply(quota ? 507 : ticket.status, { error: quota ? full : ticket.message });
  }
  const key = `sub/${up.submission}/${ticket.body}`;
  await env.EVIDENCE.put(key, data, { httpMetadata: { contentType: kind } });
  const done = await rpc<string>(env, deps, 'finish_upload', { p_ticket: ticket.body, p_key: key });
  if (!done.ok) {
    await env.EVIDENCE.delete(key);
    return reply(400, { error: done.message });
  }
  return reply(201, { key, bytes: data.byteLength, sha256: hash });
}

/** What a clip really is, from its first bytes: WebM (EBML) or MP4 (ftyp). Null otherwise. */
export function sniffVideo(bytes: Uint8Array): 'video/webm' | 'video/mp4' | null {
  if (
    bytes.length > 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return 'video/webm';
  if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp')
    return 'video/mp4';
  return null;
}

/** True when an MP4 carries a location (the ©xyz atom some phones add). */
export function videoHasLocation(bytes: Uint8Array): boolean {
  for (let i = 0; i + 4 <= bytes.length; i++) {
    if (
      bytes[i] === 0xa9 &&
      bytes[i + 1] === 0x78 &&
      bytes[i + 2] === 0x79 &&
      bytes[i + 3] === 0x7a
    )
      return true;
  }
  return false;
}

interface Clip {
  submission: string;
  position: number;
  duration_s: number;
  has_audio: boolean;
  face_check: 'passed' | 'off';
  source: 'camera' | 'collect';
  captured_at: string | null;
}

/** A clip's description, checked. Null if anything is wrong. */
export function checkClip(raw: string | null): Clip | null {
  if (!raw || raw.length > 500) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const c = v as Record<string, unknown>;
  const { submission, position, duration_s, has_audio, face_check, source } = c;
  if (typeof submission !== 'string' || !SUBMISSION.test(submission)) return null;
  if (typeof position !== 'number' || !Number.isInteger(position) || position < 8 || position > 20)
    return null;
  if (typeof duration_s !== 'number' || !(duration_s > 0) || duration_s > 15.5) return null;
  if (typeof has_audio !== 'boolean') return null;
  if (face_check !== 'passed' && face_check !== 'off') return null;
  if (source !== 'camera' && source !== 'collect') return null;
  const at = c['captured_at'];
  if (at !== undefined && (typeof at !== 'string' || Number.isNaN(Date.parse(at)))) return null;
  return {
    submission,
    position,
    duration_s: Math.round(duration_s * 10) / 10,
    has_audio,
    face_check,
    source,
    captured_at: typeof at === 'string' ? at : null
  };
}

async function videoUpload(request: Request, env: Env, deps: Deps, token: string) {
  const clip = checkClip(request.headers.get('x-rfa-video'));
  if (!clip) return reply(400, { error: 'bad video' });
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_VIDEO_BYTES) return reply(413, { error: 'too big' });
  const data = await request.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_VIDEO_BYTES)
    return reply(413, { error: 'too big' });
  const bytes = new Uint8Array(data);
  const kind = sniffVideo(bytes);
  if (!kind) return reply(415, { error: 'wrong kind of file' });
  if (kind === 'video/mp4' && videoHasLocation(bytes))
    return reply(422, { error: 'video has a location' });
  const hash = await sha256(data);
  const ticket = await rpc<string>(
    env,
    deps,
    'begin_video_upload',
    {
      p_submission: clip.submission,
      p_position: clip.position,
      p_content_type: kind,
      p_bytes: data.byteLength,
      p_sha256: hash,
      p_duration: clip.duration_s,
      p_has_audio: clip.has_audio,
      p_face_check: clip.face_check,
      p_source: clip.source,
      p_captured_at: clip.captured_at
    },
    token
  );
  if (!ticket.ok) {
    const quota = /quota/.test(ticket.message);
    // MOD-g4bi: the school or club's storage, not the learner's own, says so.
    const full = /school/.test(ticket.message) ? 'school storage full' : 'storage full';
    return reply(quota ? 507 : ticket.status, { error: quota ? full : ticket.message });
  }
  const key = `sub/${clip.submission}/${ticket.body}`;
  await env.EVIDENCE.put(key, data, { httpMetadata: { contentType: kind } });
  const done = await rpc<string>(env, deps, 'finish_video_upload', {
    p_ticket: ticket.body,
    p_key: key
  });
  if (!done.ok) {
    await env.EVIDENCE.delete(key);
    return reply(400, { error: done.message });
  }
  return reply(201, { key, bytes: data.byteLength, sha256: hash });
}

interface Scan {
  allocation: string;
  learner: string;
  page: number;
}

/** A scan's description, checked: the name area must have been covered. Null if anything is wrong. */
export function checkScan(raw: string | null): Scan | null {
  if (!raw || raw.length > 500) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const { allocation, learner, page, covered } = v as Record<string, unknown>;
  if (typeof allocation !== 'string' || !UUID.test(allocation)) return null;
  if (typeof learner !== 'string' || !UUID.test(learner)) return null;
  if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 20) return null;
  if (covered !== true) return null;
  return { allocation, learner, page };
}

async function scanUpload(request: Request, env: Env, deps: Deps, token: string) {
  const scan = checkScan(request.headers.get('x-rfa-scan'));
  if (!scan) return reply(400, { error: 'bad scan' });
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BYTES) return reply(413, { error: 'too big' });
  const data = await request.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_BYTES) return reply(413, { error: 'too big' });
  const bytes = new Uint8Array(data);
  const kind = sniff(bytes);
  if (!kind?.startsWith('image/')) return reply(415, { error: 'wrong kind of file' });
  if (hasMetadata(bytes, kind)) return reply(422, { error: 'photo has metadata' });
  const hash = await sha256(data);
  const ticket = await rpc<string>(
    env,
    deps,
    'begin_scan_upload',
    {
      p_allocation: scan.allocation,
      p_learner: scan.learner,
      p_page: scan.page,
      p_content_type: kind,
      p_bytes: data.byteLength,
      p_sha256: hash,
      p_name_covered: true
    },
    token
  );
  if (!ticket.ok) return reply(ticket.status, { error: ticket.message });
  const key = `scan/${scan.allocation.replaceAll('-', '')}/${ticket.body}`;
  await env.EVIDENCE.put(key, data, { httpMetadata: { contentType: kind } });
  const done = await rpc<string>(env, deps, 'finish_scan_upload', {
    p_ticket: ticket.body,
    p_key: key
  });
  if (!done.ok) {
    await env.EVIDENCE.delete(key);
    return reply(400, { error: done.message });
  }
  return reply(201, { key, bytes: data.byteLength, sha256: hash });
}

/**
 * Signed links for the files the database allows: the signed-in person's own (token), or, for a
 * moderator outside the school (assessment ASM-6c2), the files their moderation link opens.
 */
async function links(request: Request, env: Env, deps: Deps, token: string | null) {
  let keys: unknown;
  let link: unknown;
  try {
    ({ keys, link } = (await request.json()) as { keys?: unknown; link?: unknown });
  } catch {
    return reply(400, { error: 'bad request' });
  }
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > 50) return reply(400);
  const scanKeys = token === null ? [] : keys.filter((k) => SCAN_KEY.test(String(k)));
  const subKeys = keys.filter((k) => !scanKeys.includes(k));
  if (!subKeys.every((k) => typeof k === 'string' && KEY.test(k))) return reply(400);
  if (token === null && (typeof link !== 'string' || !/^[\w-]{20,200}$/.test(link))) {
    return reply(400);
  }
  const ask = async (fn: string, args: Record<string, unknown>) => {
    const res = await rpc<(string | Record<string, string>)[]>(
      env,
      deps,
      fn,
      args,
      token ?? undefined
    );
    if (!res.ok) return res;
    return {
      ok: true as const,
      keys: (res.body ?? []).map((r) => (typeof r === 'string' ? r : (r[fn] ?? '')))
    };
  };
  const allowed: string[] = [];
  if (subKeys.length) {
    const fn = token === null ? 'moderation_link_files' : 'files_i_may_see';
    const res = await ask(
      fn,
      token === null ? { p_token: link, p_keys: subKeys } : { p_keys: subKeys }
    );
    if (!res.ok) return reply(res.status, { error: res.message });
    allowed.push(...res.keys.filter((k) => KEY.test(k)));
  }
  if (scanKeys.length) {
    const res = await ask('scan_files_i_may_see', { p_keys: scanKeys });
    if (!res.ok) return reply(res.status, { error: res.message });
    allowed.push(...res.keys.filter((k) => SCAN_KEY.test(k)));
  }
  const now = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  const expires = now + LINK_SECONDS;
  const out: Record<string, string> = {};
  for (const key of allowed) out[key] = await signedLink(env, key, expires);
  return reply(200, { links: out, expires });
}

async function download(url: URL, env: Env, deps: Deps) {
  const key = decodeURIComponent(url.pathname.slice('/files/get/'.length));
  const e = Number(url.searchParams.get('e'));
  const s = url.searchParams.get('s') ?? '';
  if (!(KEY.test(key) || SCAN_KEY.test(key)) || !Number.isInteger(e) || !/^[0-9a-f]{64}$/.test(s))
    return reply(404);
  const now = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  if (e < now || e > now + LINK_SECONDS) return reply(410, { error: 'link expired' });
  if (!sameHex(await hmac(env.LINK_KEY, `${key}|${e}`), s)) return reply(404);
  const object = await env.EVIDENCE.get(key);
  if (!object?.body) return reply(404);
  return new Response(object.body, {
    status: 200,
    headers: {
      ...headers,
      'cache-control': 'private, max-age=600',
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-security-policy': "default-src 'none'; sandbox",
      'cross-origin-resource-policy': 'same-origin'
    }
  });
}

const RUN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function base64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

async function bodyBytes(body: ReadableStream | ArrayBuffer): Promise<ArrayBuffer> {
  return body instanceof ArrayBuffer ? body : new Response(body).arrayBuffer();
}

/** The files of one run of the AI judge (project library PL-19) or of one AI check of a hand-in
 *  (submissions SUB-4a), for the helper service; the database lists them for a fresh run only. */
async function judgeFiles(
  request: Request,
  env: Env,
  deps: Deps,
  list: 'library_run_keys' | 'ai_check_run_keys' | 'ai_marking_run_keys'
) {
  const given = request.headers.get('x-rfa-judge') ?? '';
  if (!env.JUDGE_KEY || env.JUDGE_KEY.length < 32 || !sameHex(given, env.JUDGE_KEY)) {
    return reply(404);
  }
  let run: unknown;
  try {
    ({ run } = (await request.json()) as { run?: unknown });
  } catch {
    return reply(400);
  }
  if (typeof run !== 'string' || !RUN.test(run)) return reply(400);
  const keys = await rpc<(string | Record<string, string>)[]>(env, deps, list, { p_run: run });
  if (!keys.ok) return reply(keys.status, { error: keys.message });
  const files: { key: string; type: string; data: string }[] = [];
  for (const row of keys.body ?? []) {
    const key = typeof row === 'string' ? row : (row[list] ?? '');
    // Scanned script pages go only to AI first moderation of marking (ASM-9c).
    if (!(KEY.test(key) || (list === 'ai_marking_run_keys' && SCAN_KEY.test(key)))) continue;
    const object = await env.EVIDENCE.get(key);
    if (!object?.body) continue;
    files.push({
      key,
      type: object.httpMetadata?.contentType ?? 'application/octet-stream',
      data: base64(await bodyBytes(object.body))
    });
  }
  return reply(200, { files });
}

const ITEM = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const LIBRARY = new RegExp(`^/files/library/([0-9a-f]{32})/${ITEM}$`);
const GALLERY = new RegExp(`^/files/gallery/([0-9a-f]{32})/${ITEM}$`);

/**
 * A file anyone may see, as the database says: a published project's photo or program (project
 * library PL-4) or a photo of a remote build gallery entry a person reviewed (SUB-4d4).
 */
async function publicFile(
  url: URL,
  env: Env,
  deps: Deps,
  pattern: RegExp,
  fn: 'library_public_file' | 'gallery_public_file',
  arg: 'p_project' | 'p_entry'
) {
  const [, owner, item] = pattern.exec(url.pathname) ?? [];
  if (!owner || !item) return reply(404);
  const found = await rpc<string | null>(env, deps, fn, { [arg]: owner, p_item: item });
  const key = found.ok ? found.body : null;
  if (typeof key !== 'string' || !KEY.test(key)) return reply(404);
  const object = await env.EVIDENCE.get(key);
  if (!object?.body) return reply(404);
  return new Response(object.body, {
    status: 200,
    headers: {
      ...headers,
      // Short, so a withdrawn, hidden or taken-down file leaves the edge within minutes.
      'cache-control': 'public, max-age=300',
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-security-policy': "default-src 'none'; sandbox",
      'cross-origin-resource-policy': 'same-origin'
    }
  });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname.startsWith('/files/get/'))
    return download(url, env, deps);
  if (request.method === 'GET' && url.pathname.startsWith('/files/library/'))
    return publicFile(url, env, deps, LIBRARY, 'library_public_file', 'p_project');
  if (request.method === 'GET' && url.pathname.startsWith('/files/gallery/'))
    return publicFile(url, env, deps, GALLERY, 'gallery_public_file', 'p_entry');
  if (request.method !== 'POST') return reply(405);
  if (url.pathname === '/files/judge') return judgeFiles(request, env, deps, 'library_run_keys');
  if (url.pathname === '/files/check') return judgeFiles(request, env, deps, 'ai_check_run_keys');
  if (url.pathname === '/files/moderate')
    return judgeFiles(request, env, deps, 'ai_marking_run_keys');
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: address })).success)
    return reply(429, { error: 'too many requests' });
  // A moderator outside the school has no account: the link's secret is the permission.
  if (url.pathname === '/files/moderation-links') return links(request, env, deps, null);
  const token = /^Bearer ([\w.-]+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return reply(401);
  if (url.pathname === '/files/upload') return upload(request, env, deps, token);
  if (url.pathname === '/files/scan') return scanUpload(request, env, deps, token);
  if (url.pathname === '/files/video') return videoUpload(request, env, deps, token);
  if (url.pathname === '/files/links') return links(request, env, deps, token);
  return reply(404);
}

/** Removes the files of deleted work from the bucket (scheduled). */
/** The community project library's featured shelf (PL-c4a, migration 0151): chosen once a
 * month, so the hourly run picks a new month's shelf within the hour and otherwise does nothing.
 * Returns how many projects were chosen. */
export async function featureShelf(env: Env, deps: Deps): Promise<number> {
  const res = await rpc<number>(env, deps, 'library_feature_month', {});
  return res.ok && typeof res.body === 'number' ? res.body : 0;
}

/** Maker badges newly reached in the community project library (PL-e3a, migration 0155):
 * recorded once, as news for the maker, a learner's certificate and a note to their parents.
 * Run after the shelf so a new Featured Maker is picked up in the same hour. */
export async function makerSweep(env: Env, deps: Deps): Promise<number> {
  const res = await rpc<number>(env, deps, 'library_maker_sweep', {});
  return res.ok && typeof res.body === 'number' ? res.body : 0;
}

export async function cleanUp(env: Env, deps: Deps): Promise<number> {
  // Scans of schools that turned opt-in C off (ASM-9a) join the queue first.
  await rpc(env, deps, 'script_scans_sweep', {});
  const due = await rpc<(string | { files_to_remove: string })[]>(env, deps, 'files_to_remove', {
    p_limit: 500
  });
  if (!due.ok || !due.body?.length) return 0;
  const keys = due.body.map((r) => (typeof r === 'string' ? r : r.files_to_remove));
  await env.EVIDENCE.delete(keys);
  await rpc(env, deps, 'files_removed', { p_keys: keys });
  return keys.length;
}
