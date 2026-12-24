// A parent's email (EMAIL-b, parent engagement PE-10, migration 0450): the message and its link, the
// weekly question's three buttons as links, and an unsubscribe link (also the one-click
// List-Unsubscribe header). Each link is signed with EMAIL_LINK_SECRET over the message id and the
// action, so it can't be changed into another parent's answer. Opening a link shows a page with
// one button: mail apps and scanners open links on their own, so nothing is recorded until the
// parent taps it (a POST). The page names nothing about the parent or the child.
import type { Email } from './email';
import { REPLIES } from './whatsapp';

export type EmailAction = (typeof REPLIES)[number] | 'stop';
const ACTIONS: readonly EmailAction[] = [...REPLIES, 'stop'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const enc = new TextEncoder();

async function mac(secret: string, messageId: string, action: EmailAction): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, enc.encode(`parent-email:${messageId}:${action}`))
  );
  // 128 bits is plenty for a link; base64url keeps it short.
  let s = '';
  for (const b of sig.slice(0, 16)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The link for one action on one message. */
export async function actionLink(
  site: string,
  secret: string,
  messageId: string,
  action: EmailAction,
  language: string
): Promise<string> {
  const lang = /^[a-z]{2,3}$/.test(language) && language !== 'en' ? `?l=${language}` : '';
  return `${site.replace(/\/$/, '')}/notify/email/${action}/${messageId}.${await mac(secret, messageId, action)}${lang}`;
}

/** Reads and checks a link's path; null for anything not signed by us. */
export async function readActionLink(
  secret: string,
  pathname: string
): Promise<{ action: EmailAction; messageId: string } | null> {
  const m = /^\/notify\/email\/([a-z_]+)\/([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(pathname);
  if (!secret || !m) return null;
  const [, action, messageId, got] = m as unknown as [string, EmailAction, string, string];
  if (!ACTIONS.includes(action) || !UUID.test(messageId)) return null;
  const want = await mac(secret, messageId, action);
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0 ? { action, messageId } : null;
}

export interface ParentEmailInput {
  messageId: string;
  kind: string;
  to: string;
  body: string;
  link: string;
  language: string;
}

/** The email: subject, the message, its link, the buttons (a question only) and the footer. */
export async function parentEmail(
  d: ParentEmailInput,
  site: string,
  secret: string,
  words: (language: string, key: string) => string
): Promise<Email> {
  const w = (k: string) => words(d.language, k);
  const link = (a: EmailAction) => actionLink(site, secret, d.messageId, a, d.language);
  const stop = await link('stop');
  const parts = [d.body, d.link];
  if (d.kind === 'question') {
    const buttons = await Promise.all(
      REPLIES.map(async (r) => `${w(`parent_reply_${r}`)}: ${await link(r)}`)
    );
    parts.push(`${w('notify_email_answer')}\n${buttons.join('\n')}`);
  }
  parts.push(`--\n${w('notify_email_footer')}\n${w('notify_email_stop')}: ${stop}`);
  return {
    to: d.to,
    subject: w(d.kind === 'question' ? 'notify_email_subject_question' : 'notify_email_subject'),
    text: parts.join('\n\n'),
    headers: {
      'List-Unsubscribe': `<${stop}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    }
  };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c
  );

/**
 * The small page a link opens: a heading, a line and, before the tap, one button that posts the
 * answer. Our own colours (docs/brand.md: white, ink, petrol), no scripts, nothing from elsewhere.
 */
export function actionPage(
  language: string,
  title: string,
  line: string,
  button: string | null
): string {
  const form = button
    ? `<form method="post"><button type="submit">${esc(button)}</button></form>`
    : '';
  return `<!doctype html>
<html lang="${esc(language)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>
body{margin:0;background:#fff;color:#1e2a2c;font:18px/1.5 system-ui,sans-serif}
main{max-width:32rem;margin:0 auto;padding:2rem 1rem}
h1{font-size:1.5rem;margin:0 0 .75rem}
button{min-height:48px;padding:.75rem 1.5rem;border:0;border-radius:.5rem;background:#087e8b;color:#fff;font:inherit;font-weight:600}
button:focus-visible{outline:3px solid #06606a;outline-offset:2px}
</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(line)}</p>${form}</main></body></html>`;
}
