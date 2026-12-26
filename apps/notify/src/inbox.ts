// Mail inboxes (funders register FR-b2b, FR-13; migration 0372): newsletters subscribed with an
// address such as funding@alerts.robotsforall.org.za reach this Worker through Cloudflare Email
// Routing. A mail is untrusted data: it is refused unread when it is too big or its DKIM and SPF
// didn't pass for its sender's domain; otherwise its text (the HTML part if there is one, else the
// plain text; never attachments) is handed to the database, which keeps it only for a listed
// sender. Links are never followed here, and nothing in the mail is ever sent on.

import { authenticated, cleanSubject, domainOf } from './intake';

/** The mailboxes this handler keeps mail for (the local part of the address). */
export const MAILBOXES = ['funding'] as const;
export type Mailbox = (typeof MAILBOXES)[number];

/** Bigger than any newsletter worth reading: refused unread. */
export const MAX_MAIL_BYTES = 1024 * 1024;
/** The most text kept from one mail. */
export const MAX_BODY_CHARS = 300_000;

export interface InboxEmail {
  readonly from: string;
  readonly to?: string;
  readonly headers: Headers;
  readonly rawSize: number;
  readonly raw?: ReadableStream<Uint8Array>;
  setReject(reason: string): void;
}

/** Which of our mailboxes an address is for, or null. */
export function mailboxOf(to: string | undefined): Mailbox | null {
  const local = (to ?? '')
    .trim()
    .toLowerCase()
    .match(/^<?([a-z0-9._+-]+)@/)?.[1];
  const base = local?.split('+')[0];
  return (MAILBOXES as readonly string[]).includes(base ?? '') ? (base as Mailbox) : null;
}

// --- MIME ------------------------------------------------------------------------------------

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000)
    s += String.fromCharCode(...b.subarray(i, Math.min(i + 0x8000, b.length)));
  return s;
};
const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

interface Part {
  headers: Map<string, string>;
  body: string; // latin1: one character per byte
}

function splitPart(raw: string): Part {
  const at = raw.search(/\r?\n\r?\n/);
  const head = at < 0 ? raw : raw.slice(0, at);
  const body = at < 0 ? '' : raw.slice(at).replace(/^\r?\n\r?\n/, '');
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9-]+)\s*:\s*(.*)$/);
    if (m) headers.set((m[1] ?? '').toLowerCase(), m[2] ?? '');
  }
  return { headers, body };
}

const param = (value: string, name: string) =>
  value
    .match(new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i'))
    ?.slice(1)
    .find(Boolean) ?? '';

function decodeBody(part: Part): string {
  const enc = (part.headers.get('content-transfer-encoding') ?? '').trim().toLowerCase();
  let bytes: Uint8Array;
  if (enc === 'base64') {
    try {
      bytes = bytesOf(atob(part.body.replace(/[^A-Za-z0-9+/=]/g, '')));
    } catch {
      bytes = new Uint8Array();
    }
  } else if (enc === 'quoted-printable') {
    bytes = bytesOf(
      part.body
        .replace(/=\r?\n/g, '')
        .replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    );
  } else bytes = bytesOf(part.body);
  const charset = param(part.headers.get('content-type') ?? '', 'charset').toLowerCase() || 'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/**
 * The mail's readable body: its first HTML part, else its first plain-text part (or the other way
 * round with `prefer: 'text'`, as the Outbox reads replies); never attachments.
 */
export function mailBody(
  raw: string,
  prefer: 'html' | 'text' = 'html'
): { type: 'html' | 'text'; body: string } | null {
  const found: { html?: string; text?: string } = {};
  const walk = (part: Part, depth: number) => {
    const type = (part.headers.get('content-type') ?? 'text/plain').toLowerCase();
    if (/^\s*attachment/.test(part.headers.get('content-disposition') ?? '')) return;
    if (type.startsWith('multipart/') && depth < 5) {
      const boundary = param(part.headers.get('content-type') ?? '', 'boundary');
      if (!boundary) return;
      const pieces = part.body.split(
        new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
      );
      for (const piece of pieces.slice(1)) {
        if (piece.startsWith('--')) break;
        walk(splitPart(piece.replace(/^[ \t]*\r?\n/, '')), depth + 1);
      }
      return;
    }
    if (type.startsWith('text/html') && found.html === undefined) found.html = decodeBody(part);
    else if (type.startsWith('text/plain') && found.text === undefined)
      found.text = decodeBody(part);
  };
  walk(splitPart(raw), 0);
  if (prefer === 'text' && found.text?.trim())
    return { type: 'text', body: found.text.slice(0, MAX_BODY_CHARS) };
  if (found.html?.trim()) return { type: 'html', body: found.html.slice(0, MAX_BODY_CHARS) };
  if (found.text?.trim()) return { type: 'text', body: found.text.slice(0, MAX_BODY_CHARS) };
  return null;
}

export async function readRaw(
  stream: ReadableStream<Uint8Array>,
  cap: number
): Promise<string | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return latin1(all);
}

export type Keep = (
  mailbox: Mailbox,
  senderDomain: string,
  subject: string,
  bodyType: 'html' | 'text',
  body: string
) => Promise<unknown>;

/**
 * Handles one mail for one of our mailboxes. Refuses it unread when it is too big or DKIM and SPF
 * didn't pass for its sender's domain, and refuses it when it has no readable text or the
 * database doesn't keep it (a sender not listed). Returns what happened.
 */
export async function receiveInboxEmail(
  message: InboxEmail,
  mailbox: Mailbox,
  keep: Keep
): Promise<'refused' | 'kept' | 'not listed' | 'not kept'> {
  const domain = domainOf(message.from);
  if (message.rawSize > MAX_MAIL_BYTES || !message.raw || !authenticated(message.headers, domain)) {
    message.setReject('Not accepted');
    return 'refused';
  }
  const raw = await readRaw(message.raw, MAX_MAIL_BYTES);
  const body = raw ? mailBody(raw) : null;
  if (!body) {
    message.setReject('Not accepted');
    return 'refused';
  }
  try {
    const r = await keep(
      mailbox,
      domain,
      cleanSubject(message.headers.get('subject')),
      body.type,
      body.body
    );
    if (r === 'not listed') {
      message.setReject('Not accepted');
      return 'not listed';
    }
    return 'kept';
  } catch {
    // Not kept (the database didn't answer): refused, so the sender's server may try again.
    message.setReject('Try again later');
    return 'not kept';
  }
}
