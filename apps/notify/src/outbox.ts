// The Outbox (docs/specs/outbox.md OB-3; OB-a1, migration 0490): emails a person sent from the back
// office, each from the address the owner chose for its kind, with its own Reply-To once the owner
// sets the reply domain. Plain text exactly as the person approved it: nothing added, no tracking
// pixel, no rewritten or redirecting links. The database refuses tracked text before Send; this is
// the second check, so a tracked body is never handed to the mailbox host.
// Replies (OB-5, OB-5b; OB-a2a): mail to outbox+<token>@ the reply domain reaches the Worker's email
// handler through Email Routing, and is filed as plain text against its email, else as Unmatched.

import type { Email } from './email';
import { mailBody, MAX_MAIL_BYTES, readRaw, type InboxEmail } from './inbox';
import { authenticated, cleanSubject, domainOf } from './intake';

export interface OutboxDue {
  id: string;
  to: string;
  subject: string;
  text: string;
  from: string;
  from_name: string;
  reply_to: string | null;
}

/** HTML, an image, tracking parameters, a redirecting link or a link shortener (as ob_tracking_flags). */
export function hasTracking(text: string): boolean {
  return (
    /<\s*(img|a|html|body|div|table|iframe|link|script)\b/i.test(text) ||
    /https?:\/\/\S*[?&](utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|trk|ref_id)=/i.test(
      text
    ) ||
    /https?:\/\/\S*[?&](url|redirect|redirect_uri|redir|goto|target|dest|destination|next|link|u|q)=https?/i.test(
      text
    ) ||
    /https?:\/\/(www\.)?(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|buff\.ly|is\.gd|lnkd\.in|rebrand\.ly|cutt\.ly|shorturl\.at|tiny\.cc|rb\.gy)(\/|\b)/i.test(
      text
    ) ||
    /https?:\/\/[^\s/]*(click|track|links?)\.[^\s/]+\//i.test(text)
  );
}

// The reply domain as migration 0533 allows it: robotsforall.co.za or a subdomain (EMAIL-ROUTE), or a
// subdomain of robotsforall.org.za, never the main domain itself.
const REPLY_RE =
  /^outbox\+[0-9a-f]{32}@(([a-z0-9-]+\.)*robotsforall\.co\.za|([a-z0-9-]+\.)+robotsforall\.org\.za)$/;

/** The email as sent, or null when its text carries tracking (it then stays queued for a person). */
export function outboxEmail(d: OutboxDue): Email | null {
  if (hasTracking(d.text) || hasTracking(d.subject)) return null;
  return {
    to: d.to,
    subject: d.subject,
    text: d.text,
    from: { address: d.from, name: d.from_name },
    headers: d.reply_to && REPLY_RE.test(d.reply_to) ? { 'Reply-To': d.reply_to } : {}
  };
}

// --- Replies (OB-5, OB-5b; OB-a2a) ------------------------------------------------------------

/** The token of an Outbox reply address (outbox+<token>@…), '' for the bare outbox address, else null. */
export function outboxTokenOf(to: string | undefined): string | null {
  const local = (to ?? '')
    .trim()
    .toLowerCase()
    .match(/^<?([a-z0-9._+-]+)@/)?.[1];
  if (!local) return null;
  const [base, tag = ''] = local.split('+');
  if (base !== 'outbox') return null;
  return /^[0-9a-f]{32}$/.test(tag) ? tag : '';
}

/** The most text kept from one reply. */
export const MAX_REPLY_CHARS = 100_000;

/** HTML as plain text: tags gone, common entities read; nothing in it is ever shown as a page. */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type FileReply = (
  token: string,
  from: string,
  subject: string,
  body: string
) => Promise<unknown>;

/**
 * One mail to the outbox address. Refused unread when too big or DKIM and SPF didn't pass for its
 * sender's domain; otherwise its plain text (or its HTML made plain) is filed: against the sent
 * email whose token it carries, else as Unmatched. Links in it are never followed; nothing in it
 * is sent on.
 */
export async function receiveOutboxReply(
  message: InboxEmail,
  token: string,
  file: FileReply
): Promise<'refused' | 'filed' | 'unmatched' | 'not kept'> {
  const domain = domainOf(message.from);
  if (message.rawSize > MAX_MAIL_BYTES || !message.raw || !authenticated(message.headers, domain)) {
    message.setReject('Not accepted');
    return 'refused';
  }
  const raw = await readRaw(message.raw, MAX_MAIL_BYTES);
  const body = raw ? mailBody(raw, 'text') : null;
  if (!body) {
    message.setReject('Not accepted');
    return 'refused';
  }
  const text = (body.type === 'html' ? htmlText(body.body) : body.body).slice(0, MAX_REPLY_CHARS);
  try {
    const r = await file(
      token,
      message.from.trim().toLowerCase(),
      cleanSubject(message.headers.get('subject')),
      text
    );
    if (r === 'not kept') {
      // Over the day's cap for unmatched mail: refused for good, so a flood isn't retried.
      message.setReject('Not accepted');
      return 'not kept';
    }
    return r === 'filed' ? 'filed' : 'unmatched';
  } catch {
    message.setReject('Try again later');
    return 'not kept';
  }
}
