// Email to parents (ADR-0016 and its amendment: email only, for now). Messages carry a link,
// never a child's name. EMAIL-CERT (owner, 2026-12-27): they go through the messaging service's
// mailbox (apps/notify, cp58.domains.co.za:465 from info@robotsforall.org.za), so one place holds
// the SMTP password and the hourly limit. This service seals each email (address, subject and
// words, AES-256-GCM with MAIL_QUEUE_KEY, a secret only it and the messaging service hold) and adds
// it to the database's service mail queue (migration 0534); the messaging service sends it on its
// next run. The database never holds an address or a link it can read. Until MAIL_QUEUE_KEY is set
// there is no mailer, and the service refuses to store a school's enrolment it could not tell the
// parent about.
import en from '../../../content/i18n/en.json';
import zu from '../../../content/i18n/zu.json';
import { toBytea } from './crypto';

export interface Mailer {
  /** True once the email is queued for the messaging service (it sends it within minutes). */
  send(to: string, subject: string, text: string): Promise<boolean>;
}

export interface MailEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
  /** Secret: base64 of 32 random bytes, the same value as the messaging service's. */
  MAIL_QUEUE_KEY?: string;
}

/** Bound into every sealed email, so nothing else sealed with the key reads as one. */
export const MAIL_QUEUE_AD = 'robots-for-all service mail v1';
const enc = new TextEncoder();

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
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt']);
}

/** nonce || ciphertext+tag of {"to","subject","text"}. */
export async function sealMail(
  key: CryptoKey,
  mail: { to: string; subject: string; text: string }
): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: enc.encode(MAIL_QUEUE_AD) },
      key,
      enc.encode(JSON.stringify(mail))
    )
  );
  const out = new Uint8Array(12 + sealed.length);
  out.set(nonce);
  out.set(sealed, 12);
  return out;
}

export function mailerFrom(env: MailEnv, fetchFn: typeof fetch = fetch): Mailer | null {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: service, MAIL_QUEUE_KEY: secret } = env;
  if (!url || !service || !secret) return null;
  const key = mailQueueKey(secret);
  return {
    async send(to, subject, text) {
      const k = await key;
      if (!k) return false;
      const sealed = await sealMail(k, { to, subject, text });
      const res = await fetchFn(`${url}/rest/v1/rpc/service_mail_add`, {
        method: 'POST',
        headers: {
          apikey: service,
          authorization: `Bearer ${service}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ p_sealed: toBytea(sealed) })
      });
      await res.text();
      return res.ok;
    }
  };
}

const WORDS: Record<string, Record<string, string>> = { en, zu };

/** An interface message in the class's language (English if it has no translation yet). */
export function words(language: string, key: string, values: Record<string, string>): string {
  const template = WORDS[language]?.[key] ?? WORDS['en']?.[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');
}
