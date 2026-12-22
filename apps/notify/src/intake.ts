// Alert intake (resilience and security RS-g4a; RS-27, RS-28): Cloudflare's notification emails
// arrive at alerts@alerts.robotsforall.org.za through Cloudflare Email Routing, which hands them
// to this Worker's email handler; no mailbox in between. An email is untrusted data: it is
// accepted only from a listed sender domain whose DKIM and SPF passed, its body is never read,
// links are never followed, and only a cleaned subject line is kept. An email we can't classify
// is still recorded (unrecognised), never dropped, and a copy goes to the owners' mailbox when
// one is set, so a failure here still leaves a trace.

export type IntakeKind = 'critical' | 'warning' | 'unrecognised';

/** The parts of Cloudflare's ForwardableEmailMessage this handler uses. */
export interface AlertEmail {
  readonly from: string;
  /** The address it was sent to (Cloudflare's `to`); absent in older callers. */
  readonly to?: string;
  readonly headers: Headers;
  readonly rawSize: number;
  /** The whole mail, read only for our mailboxes (inbox.ts), never for alerts. */
  readonly raw?: ReadableStream<Uint8Array>;
  setReject(reason: string): void;
  forward(rcptTo: string): Promise<unknown>;
}

/** Cloudflare's notification emails come from this domain; others may be listed. */
export const DEFAULT_SENDERS = ['notify.cloudflare.com'];

/** Bigger than any notification: refused unread. */
export const MAX_EMAIL_BYTES = 512 * 1024;

export const domainOf = (address: string) =>
  (address
    .trim()
    .toLowerCase()
    .match(/@([a-z0-9.-]+)>?$/) ?? [])[1] ?? '';

/**
 * Did DKIM and SPF pass for this sender? Read from the Authentication-Results header that
 * Cloudflare's own mail servers add (RFC 8601). DKIM must pass for the sender's domain or a
 * parent of it, and SPF must pass; anything missing is a fail.
 */
export function authenticated(headers: Headers, senderDomain: string): boolean {
  const results = headers.get('authentication-results') ?? '';
  if (!results || !senderDomain) return false;
  const lower = results.toLowerCase();
  const dkimDomains = [...lower.matchAll(/dkim=pass[^;]*?header\.d=([a-z0-9.-]+)/g)].map(
    (m) => m[1] ?? ''
  );
  const dkim = dkimDomains.some((d) => senderDomain === d || senderDomain.endsWith(`.${d}`));
  const spf = /(?:^|[;\s])spf=pass\b/.test(lower);
  return dkim && spf;
}

/** The subject as data: no links, no control characters, one line, at most 200 characters. */
export function cleanSubject(subject: string | null): string {
  const text = (subject ?? '')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim();
  return (text || '(no subject)').slice(0, 200);
}

const CRITICAL =
  /\b(?:ddos|attacks?|attacked|outages?|down|unreachable|failing|failed|failures?|unhealthy|compromised|leaked|breach)\b/i;
const WARNING =
  /\b(?:usage|limits?|quotas?|thresholds?|billing|budget|expires|expiring|expired|certificates?|degraded|elevated|warnings?|approaching)\b/i;

/** Which kind an alert is, from its subject only. An unknown subject is unrecognised (RS-28). */
export function classify(subject: string): IntakeKind {
  if (CRITICAL.test(subject)) return 'critical';
  if (WARNING.test(subject)) return 'warning';
  return 'unrecognised';
}

export interface IntakeEnv {
  /** Comma-separated sender domains accepted (default: Cloudflare's notification domain). */
  ALERT_SENDERS?: string;
  /** The owners' mailbox (a verified Email Routing destination) that gets a copy of each one. */
  ALERTS_FORWARD_TO?: string;
}

/**
 * A security report (RS-31) forwarded from the security@ mailbox to security@ on the alerts
 * subdomain: anyone may send one, so it is not sender-checked, but nothing from it is kept (no
 * sender, no subject, never read): only a critical alert saying a report is waiting in the mailbox.
 */
export const SECURITY_SUBJECT = 'A security problem was reported: read it in the security mailbox';
export const SECURITY_SENDER = 'security-report';

const isSecurityReport = (to: string | undefined) => /^\s*<?security@/i.test(to ?? '');

/**
 * Handles one email. Refuses it (unread) when it is too big, from another sender, or failed DKIM
 * or SPF; otherwise records it through `record`, then forwards a copy. Returns what happened.
 */
export async function receiveAlertEmail(
  message: AlertEmail,
  env: IntakeEnv,
  record: (kind: IntakeKind, senderDomain: string, subject: string) => Promise<unknown>
): Promise<'refused' | 'recorded' | 'forwarded only'> {
  const senders = (env.ALERT_SENDERS ?? DEFAULT_SENDERS.join(','))
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const domain = domainOf(message.from);
  if (isSecurityReport(message.to)) {
    if (message.rawSize > MAX_EMAIL_BYTES * 20) {
      message.setReject('Too big');
      return 'refused';
    }
    // The report itself is already in the owners' security mailbox: no copy, nothing kept.
    try {
      await record('critical', SECURITY_SENDER, SECURITY_SUBJECT);
      return 'recorded';
    } catch {
      return 'forwarded only';
    }
  }
  if (
    message.rawSize > MAX_EMAIL_BYTES ||
    !senders.some((s) => domain === s || domain.endsWith(`.${s}`)) ||
    !authenticated(message.headers, domain)
  ) {
    message.setReject('Not accepted');
    return 'refused';
  }
  const subject = cleanSubject(message.headers.get('subject'));
  let recorded = true;
  try {
    await record(classify(subject), domain, subject);
  } catch {
    recorded = false;
  }
  if (env.ALERTS_FORWARD_TO) await message.forward(env.ALERTS_FORWARD_TO).catch(() => undefined);
  return recorded ? 'recorded' : 'forwarded only';
}
