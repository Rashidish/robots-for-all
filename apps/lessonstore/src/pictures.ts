// Foundation lesson pictures (foundations FO-c4a; FO-11 to FO-13; migration 0166). Kept in a
// private bucket only this service holds, under <foundation>/<lesson>/<name>. Phones send pictures
// already made safe (shrunk, faces blurred, saved again so location and other details are gone,
// as for submissions); this service checks the file really is the picture it says and keeps no
// JPEG that still carries camera details. Pictures are read through short-lived signed links,
// handed only to those the database lets see the lesson.

export interface Bucket {
  put(
    key: string,
    value: ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | ArrayBuffer | null } | null>;
  delete(keys: string | string[]): Promise<void>;
}

/** About 200 KB: a phone photo after it is made safe is about 150 KB. */
export const MAX_PICTURE = 204_800;
export const PICTURE_NAME = /^[a-z0-9][a-z0-9-]{0,38}\.(webp|jpg)$/;
/** Signed links last an hour: long enough to read a lesson, and the phone keeps its own copy. */
export const LINK_SECONDS = 3600;

const TYPES = { webp: 'image/webp', jpg: 'image/jpeg' } as const;
export const pictureType = (name: string) => (name.endsWith('.webp') ? TYPES.webp : TYPES.jpg);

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

function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A link to one picture, good until `expires` (seconds since 1970). */
export async function signedLink(secret: string, key: string, expires: number): Promise<string> {
  return `/lesson-store/picture/${key}?e=${expires}&s=${await hmac(secret, `${key}|${expires}`)}`;
}

/** Is a signed link still good? */
export async function linkGood(
  secret: string,
  key: string,
  e: string | null,
  s: string | null,
  nowSeconds: number
): Promise<boolean> {
  if (!e || !s || !/^\d{1,12}$/.test(e) || Number(e) < nowSeconds) return false;
  return sameHex(await hmac(secret, `${key}|${e}`), s);
}

/**
 * Is this the picture its name says, made safe on the phone? WebP: a RIFF WEBP file. JPEG: starts
 * FF D8 FF and has no Exif segment (a photo saved again on a canvas has none; a camera's does).
 */
export function pictureProblem(name: string, bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.length > MAX_PICTURE) return 'a picture is at most 200 KB';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (name.endsWith('.webp')) {
    return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' ? null : 'not a WebP picture';
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return 'not a JPEG picture';
  // Walk the segments before the picture data: APP1 (FF E1) starting "Exif" holds camera details.
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1] ?? 0;
    if (marker === 0xda || marker === 0xd9) break;
    const length = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (marker === 0xe1 && ascii(i + 4, i + 8) === 'Exif') {
      return 'the picture still has camera details: add it again from the console';
    }
    i += 2 + length;
  }
  return null;
}
