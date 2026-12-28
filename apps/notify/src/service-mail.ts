// EMAIL-CERT (owner, 2026-12-27): the certificate service's emails (parents' enrolment
// confirmations and reminders, dormancy and deletion warnings, badge notices, the weekly privacy
// notice) arrive sealed in the database's service mail queue (migration 0535). They are sealed with
// MAIL_QUEUE_KEY (AES-256-GCM, a secret only the two services hold), so the database never reads an
// address or a link. This service opens each one and sends it through the same mailbox and hourly
// limit as every other email; one that can't be opened (another key) is deleted unsent.
import type { Email } from './email';

/** Bound into every sealed email; the same words as apps/cert/src/mail.ts. */
export const MAIL_QUEUE_AD = 'robots-for-all service mail v1';
const ADDRESS = /^[^\s@<>()",;:\\[\]]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export interface ServiceMailDue {
  id: string;
  /** PostgREST's bytea: "\x" and hex. */
  sealed: string;
}

/** The key, or null when it isn't 32 bytes of base64. */
export async function mailQueueKey(b64: string | undefined): Promise<CryptoKey | null> {
  if (!b64) return null;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = Uint8Array.from(atob(b64.trim()), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  if (bytes.length !== 32) return null;
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
}

const fromBytea = (s: string): Uint8Array | null => {
  const hex = s.startsWith('\\x') ? s.slice(2) : s;
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
};

/** The email inside, or null when it can't be opened or isn't a plain-text email to one address. */
export async function openServiceMail(key: CryptoKey, sealed: string): Promise<Email | null> {
  const data = fromBytea(sealed);
  if (!data || data.length < 29) return null;
  let plain: string;
  try {
    plain = new TextDecoder().decode(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: data.slice(0, 12),
          additionalData: new TextEncoder().encode(MAIL_QUEUE_AD)
        },
        key,
        data.slice(12)
      )
    );
  } catch {
    return null;
  }
  let m: unknown;
  try {
    m = JSON.parse(plain);
  } catch {
    return null;
  }
  const { to, subject, text } = (m ?? {}) as Record<string, unknown>;
  if (typeof to !== 'string' || !ADDRESS.test(to)) return null;
  if (typeof subject !== 'string' || typeof text !== 'string' || !subject.trim()) return null;
  // No headers and no other sender: the certificate service can't add any.
  return { to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 200), text };
}
