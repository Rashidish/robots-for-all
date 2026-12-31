// The parent messaging service (parent engagement spec PE-8 to PE-12, ADR-0021). Served on our own
// hostname at /notify/; the only holder of the WhatsApp, SMS and email provider keys.
//   Every five minutes (cron): asks the database for queued deliveries (notify_due), sends each by
//   its channel and reports back (notify_result). The database decides retries and fallback
//   (PE-12): one more try, then the parent's next channel, then only the in-app inbox.
//   Email (alerts@robotsforall.co.za, RS-g4a): Cloudflare's alert emails, checked in
//        intake.ts and recorded as telemetry alerts for the owners (intake_alert).
//   POST /notify/auth/code  Supabase Auth's Send SMS hook (AP-b4a): an adult's one-time code by
//        WhatsApp, only while the accounts.whatsapp_code switch is on (auth-code.ts).
//   GET  /notify/whatsapp  Meta's webhook check (hub.verify_token).
//   POST /notify/whatsapp  Meta's webhook, signed with the app secret: delivery statuses, the
//        three reply buttons, the newsletter's "Yes, subscribe" button (NL-a2b), and STOP (that
//        channel and any newsletter on that number stop at once). Other words get a short
//        "please use the buttons" and are never stored.
// The SMS provider is not chosen yet (ADR-0021): that channel reports "not set up", which falls
// back at once. Service emails (district, alerts, newsletter and the rest) go through the owner's
// mailbox host by SMTP (email.ts) once its settings are in; until then they stay queued. A
// parent's email channel (PE-10, with the three buttons as links) still falls back at once.
import { type AlertEmail, receiveAlertEmail, receiveAlertWebhook } from './intake';
import { type AuthCodeEnv, receiveAuthCode } from './auth-code';
import { mailboxOf, receiveInboxEmail } from './inbox';
import en from '../../../content/i18n/en.json';
import zu from '../../../content/i18n/zu.json';
import {
  newsletterYes,
  type Outgoing,
  postTemplate,
  readWebhook,
  type SendResult,
  sendWhatsApp,
  sendWhatsAppAudio,
  sendWhatsAppText,
  signatureOk,
  type WhatsAppEnv
} from './whatsapp';
import {
  type AlertDue,
  adminAlertBody,
  adminCodeBody,
  alertEmail,
  alertLine,
  type CodeDue,
  type TextDue
} from './alerts';
import {
  type CloudflareEnv,
  FUNCTION_CALLS,
  cloudflareConfigured,
  fetchCloudflare
} from './cloudflare';
import { type DistrictDue, districtEmail } from './district';
import { type DormantDue, dormantBody } from './dormancy';
import { type Email, type EmailEnv, OVER_LIMIT, sendEmail, smtpConfig } from './email';
import { actionPage, parentEmail, readActionLink } from './parent-email';
import { type FoundationExitDue, foundationExitBody } from './foundation-exit';
import { type EnquiryDue, enquiryEmail } from './enquiry';
import { type RoomReportDue, roomReportEmail } from './room-report';
import { type ServiceMailDue, mailQueueKey, openServiceMail } from './service-mail';
import { type SlotMailDue, slotEmail } from './slot-mail';
import { type TicketMailDue, ticketEmail } from './ticket-mail';
import { type FoundationReportDue, foundationReportEmail } from './foundation';
import { type DigestDue, digestEmail } from './funders-digest';
import {
  type AlertDue as NewsletterAlertDue,
  type InviteDue,
  type IssueDue,
  type NewsletterConfirmDue,
  type NewsletterWhatsAppDue,
  type RegisterDue,
  type TestDue,
  type WhatsAppAlertDue,
  type WhatsAppIssueDue,
  confirmEmail,
  inviteEmail,
  registerEmail,
  subscriberAlertEmail,
  subscriberEmail,
  testEmail,
  whatsappAlertBody,
  whatsappConfirmBody,
  whatsappIssueBody
} from './newsletter';
import { type SponsorDue, sponsorEmail } from './sponsor';
import { type OutboxDue, outboxEmail, outboxTokenOf, receiveOutboxReply } from './outbox';
import { alertSms, codeSms, sendSms, smsReady, type SmsEnv } from './sms';
import { type StaffMailDue, staffLowEmail } from './staff';
import { type VoiceManifest, voiceNoteLink } from './voice';
import { type DueChild, type HomeWords, questionsFor, quiet } from './weekly';

export interface Env extends WhatsAppEnv, CloudflareEnv, AuthCodeEnv, EmailEnv, SmsEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  /** Secret: signs a parent email's button and unsubscribe links (EMAIL-b); unset, no parent email. */
  EMAIL_LINK_SECRET?: string;
  SITE_URL?: string;
  /** The back office, for the link in alert emails (RS-24: it needs signing in). */
  ADMIN_URL?: string;
  /** Alert intake (RS-g4a): sender domains accepted, and the owners' mailbox for a copy. */
  ALERT_SENDERS?: string;
  ALERTS_FORWARD_TO?: string;
  /** Alert webhooks (RS-g4b1): the shared secret Cloudflare sends; unset keeps them off. */
  ALERT_WEBHOOK_SECRET?: string;
  /** The newsletter's confirmation template on WhatsApp, once Meta approved it (NL-a2b). */
  WHATSAPP_NEWSLETTER_TEMPLATE?: string;
  /** The languages Meta approved that template in, comma-separated (English when unset). */
  WHATSAPP_NEWSLETTER_LANGUAGES?: string;
  /** The newsletter's issue template on WhatsApp (NL-d3); empty until Meta approves it. */
  WHATSAPP_NEWSLETTER_ISSUE_TEMPLATE?: string;
  /** "true" once the issue template has three parameters: title, headlines, link (NL-15). */
  WHATSAPP_NEWSLETTER_ISSUE_HEADLINES?: string;
  /** The single-alert template on WhatsApp (NL-15, NL-41); empty until Meta approves it. */
  WHATSAPP_NEWSLETTER_ALERT_TEMPLATE?: string;
  /** The dormancy warning's utility template for phone-only adults (AP-b4b1); empty sends nothing. */
  WHATSAPP_ACCOUNT_DORMANT_TEMPLATE?: string;
  /** Critical alerts to owners' verified phones (RS-g3b1); empty until Meta approves it. */
  WHATSAPP_ADMIN_ALERT_TEMPLATE?: string;
  /** The authentication template that sends an owner's phone code (RS-g3b1). */
  WHATSAPP_ADMIN_CODE_TEMPLATE?: string;
  /** The keep-or-delete utility template for phone-only parents (AP-b4b2a); empty sends nothing. */
  WHATSAPP_FOUNDATION_EXIT_TEMPLATE?: string;
  /** Secret: opens the certificate service's sealed emails (EMAIL-CERT); the same value as apps/cert's. */
  MAIL_QUEUE_KEY?: string;
}

export interface Deps {
  fetch: typeof fetch;
  /** Sends one email (the real adapter, or a fake in tests). */
  email?: (m: Email) => Promise<SendResult>;
}

type Channel = 'whatsapp' | 'sms' | 'email';
interface Due {
  id: string;
  message_id: string;
  channel: Channel;
  kind: Outgoing['kind'];
  phone: string | null;
  email: string | null;
  body: string;
  language: string;
  lesson_id: string | null;
  nickname: string | null;
}

const reply = (status: number, body: string | null = null, type = 'text/plain'): Response =>
  new Response(body, {
    status,
    headers: {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });

async function rpc<T>(env: Env, deps: Deps, fn: string, args: Record<string, unknown>) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(`${fn} ${res.status}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const WORDS: Record<string, Record<string, string>> = { en, zu };
/** An interface message in the parent's language (English if it has no translation yet). */
export const words = (language: string, key: string) =>
  WORDS[language]?.[key] ?? WORDS['en']?.[key] ?? key;

/** A child's maker badge from the community project library (migration 0155), not the parent's. */
export const isMakerBadge = (id: string) =>
  /^(level|title)-[a-z]+$/.test(id) || id === 'featured-maker';

/** What the message says. A badge note holds only the badge's id (migrations 0067, 0155); its
 * words come from the parent's language here. A names-at-an-event note holds only the event's
 * name (event names EN-4, EN-b3): the question itself is answered on the account page. A project
 * share note holds only the project's title (PL-a3b): answered by its buttons or on the account
 * page. */
export function messageBody(d: Pick<Due, 'kind' | 'body' | 'language'>): string {
  if (d.kind === 'event_names')
    return `${words(d.language, 'parent_event_names_channel')} ${d.body}`;
  if (d.kind === 'library_share')
    return `${words(d.language, 'parent_library_share_channel')} ${d.body}`;
  if (d.kind !== 'badge') return d.body;
  const name = words(d.language, `badge_${d.body.replace(/-/g, '_')}_name`);
  const lead = isMakerBadge(d.body) ? 'parent_child_badge_message' : 'parent_badge_message';
  return `${words(d.language, lead)} ${name}`;
}

/** The back office's channel settings (Communications → Channels, migration 0065). */
export interface NotifyConfig {
  /** Channels on and under this month's cap and budget; the rest fall back (PE-12). */
  channels: Channel[];
  quiet_from: number;
  quiet_to: number;
  per_parent_week: number;
}

/**
 * Where the message links to: the family page of the lesson, the school assessment plan (ASM-4a),
 * the child's report entries (ASM-7b), live help sessions (a reminder, LS-7c2), or the parent's
 * account.
 */
export function linkFor(env: Env, d: Pick<Due, 'kind' | 'lesson_id' | 'language'>) {
  const site = (env.SITE_URL ?? 'https://robotsforall.org.za').replace(/\/$/, '');
  const lang = d.language && d.language !== 'en' ? `/${d.language}` : '';
  return d.kind === 'question' && d.lesson_id
    ? `${site}${lang}/home/${d.lesson_id}/`
    : d.kind === 'plan'
      ? `${site}${lang}/plan/`
      : d.kind === 'report'
        ? `${site}${lang}/report/`
        : d.kind === 'live'
          ? `${site}${lang}/live/`
          : `${site}${lang}/account/`;
}

/** A published template from the back office (Communications → Templates, migration 0066). */
export interface Template {
  kind: Outgoing['kind'];
  language: string;
  body: string;
  whatsapp_name: string | null;
  whatsapp_ok: boolean;
}

/** The Meta-approved WhatsApp template for a kind, in the language or else English. */
export function whatsappTemplate(
  templates: readonly Template[],
  kind: Outgoing['kind'],
  lang: string
) {
  const ok = (l: string) =>
    templates.find((t) => t.kind === kind && t.language === l && t.whatsapp_ok && t.whatsapp_name);
  const t = ok(lang) ?? ok('en');
  return t?.whatsapp_name ? { name: t.whatsapp_name, language: t.language } : null;
}

async function sendOne(
  env: Env,
  deps: Deps,
  d: Due,
  on: ReadonlySet<Channel>,
  templates: readonly Template[]
): Promise<SendResult> {
  // Off, or over its cap or budget this month: the next channel, then the inbox.
  if (!on.has(d.channel)) return { ok: false, final: true, error: 'switched off or over cap' };
  const m: Outgoing = {
    id: d.id,
    message_id: d.message_id,
    kind: d.kind,
    phone: d.phone,
    body: messageBody(d),
    language: d.language,
    link: linkFor(env, d),
    nickname: d.nickname,
    template: whatsappTemplate(templates, d.kind, d.language)
  };
  switch (d.channel) {
    case 'whatsapp':
      return sendWhatsApp(env, deps.fetch, m);
    case 'email': {
      // PE-10 (EMAIL-b): without the mailbox host's settings or the link secret it falls back at
      // once, as before; within the run's email budget otherwise (a failure is tried once more).
      if (!d.email || !env.EMAIL_LINK_SECRET || !smtpConfig(env) || !deps.email)
        return { ok: false, final: true, error: 'not set up' };
      const site = env.SITE_URL ?? 'https://robotsforall.org.za';
      return deps.email(
        await parentEmail(
          {
            messageId: d.message_id,
            kind: d.kind,
            to: d.email,
            body: m.body,
            link: m.link,
            language: d.language
          },
          site,
          env.EMAIL_LINK_SECRET,
          words
        )
      );
    }
    // SMS (PE-9) waits for the owner's provider (ADR-0021): it falls back at once.
    default:
      return { ok: false, final: true, error: 'not set up' };
  }
}

/**
 * Live help session reminders (LS-7c2): the database writes one to each parent's inbox about an
 * hour before a class or school session, queued by WhatsApp only for parents who opted in. The
 * message holds only the start time. Returns how many were written.
 */
export async function queueLiveReminders(env: Env, deps: Deps): Promise<number> {
  return (await rpc<number>(env, deps, 'live_queue_reminders', {})) ?? 0;
}

/**
 * Followed teams (event builder EV-71, EV-FO-b2): the database writes each follower's due notes
 * (a run about to start, a scored run, the next match, a played match, confirmed results) to
 * their in-app inbox, once each. Inbox only: never sent on by WhatsApp, SMS or email. Returns how
 * many were written.
 */
export async function queueTeamNotes(env: Env, deps: Deps): Promise<number> {
  return (await rpc<number>(env, deps, 'event_team_queue_notes', {})) ?? 0;
}

/**
 * A team's slot notices to its adults (event builder EV-82, EV-ME-c1): the database writes *On
 * deck* and *You're next* for teams of events that are on, and from 16:00 the day-before notice,
 * to the team's teachers, coaches and parents' in-app inboxes, once each. Inbox only for now
 * (email with EV-ME-c2); never to a learner. Returns how many day-before notes were written.
 */
export async function queueSlotNotes(env: Env, deps: Deps): Promise<number> {
  return (await rpc<number>(env, deps, 'event_slot_queue_notes', {})) ?? 0;
}

/** The cron job: send what is due and report each result. Returns how many were sent. Nothing
 * goes out in quiet hours (PE-5); it waits for the morning. The settings are read again each
 * round, so a cap reached mid-run stops that channel. */
export async function sendDue(env: Env, deps: Deps, limit = 50, now = new Date()): Promise<number> {
  let sent = 0;
  // A fallback is queued straight away, so take a second pass for those.
  for (let round = 0; round < 3; round++) {
    const config = await rpc<NotifyConfig>(env, deps, 'notify_config', {});
    if (quiet(now, config.quiet_from, config.quiet_to)) return sent;
    const on = new Set(config.channels);
    const due = await rpc<Due[]>(env, deps, 'notify_due', { p_limit: limit });
    if (!due?.length) break;
    const templates = (await rpc<Template[]>(env, deps, 'notify_templates', {})) ?? [];
    for (const d of due) {
      const r = await sendOne(env, deps, d, on, templates);
      if (r.ok) sent++;
      // Over this run's share of the email limit: left queued as it is, not counted as a try.
      if (!r.ok && r.error === OVER_LIMIT) continue;
      await rpc(env, deps, 'notify_result', {
        p_id: d.id,
        p_ok: r.ok,
        p_provider_id: r.ok ? r.providerId : null,
        p_error: r.ok ? null : r.error,
        p_final: r.ok ? false : r.final
      });
    }
  }
  return sent;
}

/** How many emails one job sends at most in one run (RS-3): the rest wait five minutes. */
export const MAIL_PER_RUN = 25;

/**
 * One job's queued emails (RS-3): at most MAIL_PER_RUN a run, each marked only once it went. A
 * failure worth another try (the provider down, or not set up yet) ends the job's run, so an
 * outage is tried once every five minutes, never once per email; one refused for good is skipped
 * and stays queued for a person to look at. Returns how many were sent.
 */
export async function drainMail<T>(
  due: T[] | null,
  send: (row: T) => Promise<SendResult>,
  mark: (row: T) => Promise<unknown>,
  cap = MAIL_PER_RUN
): Promise<number> {
  let sent = 0;
  for (const row of (due ?? []).slice(0, cap)) {
    const r = await send(row);
    if (!r.ok) {
      if (!r.final) break;
      continue;
    }
    await mark(row);
    sent++;
  }
  return sent;
}

/**
 * The district's emails (ASM-3b): the link, then the reminders. Sent at any hour (they go to an
 * office); one not sent stays queued for the next run. Returns how many were sent.
 */
export async function sendDistrictMail(env: Env, deps: Deps, now = new Date()): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<DistrictDue[]>(env, deps, 'district_mail_due', {
    p_now: now.toISOString()
  });
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...districtEmail(d, site, en) }),
    (d) => rpc(env, deps, 'district_mail_sent', { p_id: d.id, p_kind: d.kind })
  );
}

/**
 * One email on robotsforall.co.za (Email Routing, EMAIL-ROUTE). To a mailbox (funding@, FR-b2b): checked in `inbox.ts` and
 * kept with `mail_inbox_receive`. Otherwise an alert email from Cloudflare (RS-g4a): checked and
 * cleaned in `intake.ts`, recorded with `intake_alert`, which turns it into a telemetry alert for
 * the owners.
 */
export function receiveAlert(message: AlertEmail, env: Env, deps: Deps) {
  // A reply to an Outbox email (OB-5, migration 0490), or mail to the outbox address (Unmatched).
  const token = outboxTokenOf(message.to);
  if (token !== null)
    return receiveOutboxReply(message, token, (t, from, subject, body) =>
      rpc(env, deps, 'ob_reply_receive', {
        p_token: t,
        p_from: from,
        p_subject: subject,
        p_body: body
      })
    );
  // A newsletter for one of our mailboxes (FR-b2b, migration 0372), kept for a listed sender.
  const mailbox = mailboxOf(message.to);
  if (mailbox)
    return receiveInboxEmail(message, mailbox, (box, domain, subject, type, body) =>
      rpc(env, deps, 'mail_inbox_receive', {
        p_mailbox: box,
        p_sender_domain: domain,
        p_subject: subject,
        p_body_type: type,
        p_body: body
      })
    );
  return receiveAlertEmail(message, env, (kind, domain, subject) =>
    rpc(env, deps, 'intake_alert', {
      p_kind: kind,
      p_sender_domain: domain,
      p_subject: subject
    })
  );
}

/**
 * The database's own figures and security signals (RS-b2a, migration 0198), recorded on every
 * run before the alerts are sent, with the 'database' heartbeat. Returns how many were recorded.
 */
export async function recordDatabaseFigures(env: Env, deps: Deps): Promise<number> {
  return (await rpc<number>(env, deps, 'telemetry_record_db', {})) ?? 0;
}

/**
 * The telemetry job's Cloudflare figures (RS-g2b): read with the owner's read-only token and
 * recorded, then the 'telemetry' heartbeat. Nothing while the token and ids are unset. Returns
 * how many readings were recorded.
 */
export async function recordCloudflareFigures(env: Env, deps: Deps, now = new Date()) {
  if (!cloudflareConfigured(env)) return 0;
  const all = await fetchCloudflare(env, deps.fetch, now);
  const readings = all.filter((r) => r.metric !== FUNCTION_CALLS);
  let n = readings.length
    ? ((await rpc<number>(env, deps, 'record_readings', { p_readings: readings })) ?? 0)
    : 0;
  // The day's Function calls on their own, so a database without migration 0576 yet refuses only
  // this one figure, never the others (ADR-0032, AP-a3b3).
  const calls = all.filter((r) => r.metric === FUNCTION_CALLS);
  if (calls.length) {
    n += await rpc<number>(env, deps, 'record_readings', { p_readings: calls })
      .then((v) => v ?? 0)
      .catch(() => 0);
  }
  await rpc(env, deps, 'telemetry_heartbeat', { p_job: 'telemetry' });
  return n;
}

/**
 * Telemetry alerts to the owners (RS-g3a): one email per due alert and recipient; an alert is
 * marked sent only when every recipient's email went, so a failure is tried again on the next
 * run. Records the alerts job's heartbeat (RS-25). Returns how many alerts were sent.
 */
export async function sendTelemetryAlerts(env: Env, deps: Deps): Promise<number> {
  const admin = env.ADMIN_URL ?? 'https://admin.robotsforall.org.za';
  await rpc(env, deps, 'telemetry_heartbeat', { p_job: 'alerts' });
  const due = await rpc<AlertDue[]>(env, deps, 'telemetry_alerts_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  let sent = 0;
  for (const d of due ?? []) {
    if (d.emails.length === 0) continue;
    const m = alertEmail(d, admin);
    let all = true;
    for (const to of d.emails) {
      const r = await send({ to, ...m });
      if (!r.ok) all = false;
    }
    if (!all) continue;
    await rpc(env, deps, 'telemetry_alert_sent', { p_alert: d.alert_id, p_kind: d.kind });
    sent++;
  }
  return sent;
}

/**
 * Owners' phones for critical alerts (RS-g3b1): first the codes that verify a number, then one
 * WhatsApp per critical alert and verified phone (opened, and escalated to the second contacts
 * after 30 minutes). Nothing goes until the templates and keys are set. A text is marked sent once
 * every phone got it or can never get it; a busy provider leaves it for the next run. Emails stay
 * the record (RS-g3a). Returns how many alerts were texted.
 */
export async function sendAlertTexts(env: Env, deps: Deps): Promise<number> {
  const wa = !!env.WHATSAPP_TOKEN && !!env.WHATSAPP_PHONE_ID;
  const sms = smsReady(env);
  if (!wa && !sms) return 0;
  const codeTemplate = env.WHATSAPP_ADMIN_CODE_TEMPLATE;
  const codes =
    (wa && codeTemplate) || sms
      ? await rpc<CodeDue[]>(env, deps, 'telemetry_alert_phone_codes_due', {})
      : [];
  for (const c of codes ?? []) {
    // Each code by its phone's own channel (RS-g3b2); a channel not set up leaves it queued.
    if (c.by_sms ? !sms : !wa || !codeTemplate) continue;
    const r = c.by_sms
      ? await sendSms(env, deps.fetch, c.phone, codeSms(c.code))
      : await postTemplate(
          env,
          deps.fetch,
          c.phone,
          adminCodeBody(c.phone, c.code, codeTemplate ?? '')
        );
    if (!r.ok && !r.final) break;
    if (!r.ok && r.error === 'not a test recipient') continue;
    await rpc(env, deps, 'telemetry_alert_phone_code_sent', { p_user: c.user_id });
  }
  const template = env.WHATSAPP_ADMIN_ALERT_TEMPLATE;
  const waOn = wa && !!template;
  if (!waOn && !sms) return 0;
  const due = await rpc<TextDue[]>(env, deps, 'telemetry_alert_texts_due', {});
  let sent = 0;
  for (const d of due ?? []) {
    const line = alertLine(d);
    let retry = false;
    if (waOn)
      for (const phone of d.phones) {
        const r = await postTemplate(
          env,
          deps.fetch,
          phone,
          adminAlertBody(phone, line, template ?? '')
        );
        if (!r.ok && !r.final) retry = true;
      }
    if (sms)
      for (const phone of d.sms_phones ?? []) {
        const r = await sendSms(env, deps.fetch, phone, alertSms(line));
        if (!r.ok && !r.final) retry = true;
      }
    if (retry) continue;
    await rpc(env, deps, 'telemetry_alert_texted', { p_alert: d.alert_id, p_kind: d.kind });
    sent++;
  }
  return sent;
}

/**
 * The sponsors' thank-you emails (kit store KS-d3), once a school confirms delivery. One not sent
 * stays queued for the next run. Returns how many were sent.
 */
export async function sendSponsorMail(env: Env, deps: Deps): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<SponsorDue[]>(env, deps, 'sponsor_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...sponsorEmail(d, site, en) }),
    (d) => rpc(env, deps, 'sponsor_mail_sent', { p_id: d.id })
  );
}

/**
 * New foundation page enquiries (FP-2), to the address an owner set, while emailing is on. One not
 * sent stays queued for the next run. Returns how many were sent.
 */
export async function sendEnquiryMail(env: Env, deps: Deps): Promise<number> {
  const admin = env.ADMIN_URL ?? 'https://admin.robotsforall.org.za';
  const due = await rpc<EnquiryDue[]>(env, deps, 'partner_enquiry_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...enquiryEmail(d, admin) }),
    (d) => rpc(env, deps, 'partner_enquiry_mailed', { p_id: d.id })
  );
}

/**
 * Staff notices by email (IN-a3b): running-low messages to the admins who ticked email, at most 5
 * an adult a day (the database decides). One not sent stays queued for the next run, for two
 * days. Returns how many were sent.
 */
export async function sendStaffMail(env: Env, deps: Deps): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<StaffMailDue[]>(env, deps, 'staff_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...staffLowEmail(d, site, en) }),
    (d) => rpc(env, deps, 'staff_mail_sent', { p_id: d.id })
  );
}

/**
 * The Outbox (OB-3, migration 0490): the emails a person sent from the back office, while sending
 * is switched on. Each is marked sent only once it went; one whose text carries tracking is never
 * handed over and stays queued for a person. Returns how many were sent.
 */
export async function sendOutboxMail(env: Env, deps: Deps): Promise<number> {
  const due = await rpc<OutboxDue[]>(env, deps, 'ob_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => {
      const m = outboxEmail(d);
      return m ? send(m) : Promise.resolve({ ok: false, final: true, error: 'tracking' });
    },
    (d) => rpc(env, deps, 'ob_mail_sent', { p_id: d.id, p_provider_id: null })
  );
}

/**
 * Build together voice reports (BT-27), to the safeguarding address an owner set. One not sent
 * stays queued for the next run (for a week). Returns how many were sent.
 */
export async function sendRoomReportMail(env: Env, deps: Deps): Promise<number> {
  const admin = env.ADMIN_URL ?? 'https://admin.robotsforall.org.za';
  const due = await rpc<RoomReportDue[]>(env, deps, 'room_report_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...roomReportEmail(d, admin) }),
    (d) => rpc(env, deps, 'room_report_mailed', { p_id: d.id })
  );
}

/**
 * The certificate service's emails (EMAIL-CERT, migration 0535): opened with MAIL_QUEUE_KEY and sent
 * like every other email, then deleted; one that can't be opened is deleted unsent. Without the key
 * nothing is read and the emails wait (at most 14 days). Returns how many were sent.
 */
export async function sendServiceMail(env: Env, deps: Deps): Promise<number> {
  const key = await mailQueueKey(env.MAIL_QUEUE_KEY);
  if (!key) return 0;
  const due = await rpc<ServiceMailDue[]>(env, deps, 'service_mail_due', {
    p_limit: MAIL_PER_RUN
  });
  const done = (d: { id: string }) => rpc(env, deps, 'service_mail_sent', { p_id: d.id });
  const open: { id: string; email: Email }[] = [];
  for (const d of due ?? []) {
    const email = await openServiceMail(key, d.sealed);
    if (email) open.push({ id: d.id, email });
    else await done(d);
  }
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(open, (d) => send(d.email), done);
}

/**
 * A team's slot notices by email (EV-82, EV-ME-c2): each fresh notice in an adult's inbox goes to
 * their account's own email once, in their language's words, unless they turned email off. One
 * that can't be read is marked sent and skipped. Returns how many were sent.
 */
export async function sendSlotMail(env: Env, deps: Deps): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<SlotMailDue[]>(env, deps, 'event_slot_mail_due', {
    p_limit: MAIL_PER_RUN
  });
  const send = deps.email ?? (() => sendEmail(env));
  const mark = (d: SlotMailDue) => rpc(env, deps, 'event_slot_mail_sent', { p_id: d.id });
  return drainMail(
    due,
    async (d) => {
      const mail = slotEmail(d, site, (key) => words(d.language, key));
      if (!mail) {
        await mark(d);
        return { ok: false, final: true, error: 'unreadable note' };
      }
      return send({ to: d.email, ...mail });
    },
    mark
  );
}

/**
 * Ticket emails (EV-41, migration 0484): each paid order's own link goes to the email address
 * the buyer gave, once. One that can't be read is marked sent and skipped. Returns how many were
 * sent.
 */
export async function sendTicketMail(env: Env, deps: Deps): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<TicketMailDue[]>(env, deps, 'ticket_mail_due', { p_limit: MAIL_PER_RUN });
  const send = deps.email ?? (() => sendEmail(env));
  const mark = (d: TicketMailDue) => rpc(env, deps, 'ticket_mail_sent', { p_id: d.id });
  return drainMail(
    due,
    async (d) => {
      const mail = ticketEmail(d, site, (key) => words('en', key));
      if (!mail) {
        await mark(d);
        return { ok: false, final: true, error: 'unreadable order' };
      }
      return send({ to: d.email, ...mail });
    },
    mark
  );
}

/**
 * Foundations' monthly reports (FO-33): make last month's reports (once, from the 1st), then email
 * each admin a link to the console. One not sent stays queued for the next run. Returns how many
 * were sent.
 */
export async function sendFoundationReportMail(
  env: Env,
  deps: Deps,
  now = new Date()
): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  await rpc(env, deps, 'foundation_monthly_make', { p_now: now.toISOString() });
  const due = await rpc<FoundationReportDue[]>(env, deps, 'foundation_report_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...foundationReportEmail(d, site, en) }),
    (d) => rpc(env, deps, 'foundation_report_mail_sent', { p_id: d.id })
  );
}

/**
 * The funders register's upkeep (FR-c, migration 0378): reminders, the renewal move and, on
 * Mondays, the week's digest; then the digest emails the owners chose. Returns how many were sent.
 */
export async function sendFundersDigest(env: Env, deps: Deps, now = new Date()): Promise<number> {
  const admin = env.ADMIN_URL ?? 'https://admin.robotsforall.org.za';
  await rpc(env, deps, 'fr_upkeep', { p_now: now.toISOString() });
  const due = await rpc<DigestDue[]>(env, deps, 'fr_digest_mail_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...digestEmail(d, admin) }),
    (d) => rpc(env, deps, 'fr_digest_mailed', { p_id: d.id })
  );
}

/**
 * Whether the newsletter goes out on this channel now (modules MOD-g4an, MOD-g4ao, migration 0483):
 * the email and WhatsApp sub-switches, read for the platform. Off, nothing is sent on it; the
 * subscribers and what is queued stay for when it is back on.
 */
export async function newsletterChannelOn(
  env: Env,
  deps: Deps,
  channel: 'email' | 'whatsapp'
): Promise<boolean> {
  return (await rpc<boolean>(env, deps, 'newsletter_channel_on', { p_channel: channel })) === true;
}

/**
 * The newsletter's confirmation emails (NL-a2a): one per new subscriber, sent at any hour; one not
 * sent stays queued. Returns how many were sent.
 */
export async function sendNewsletterConfirmations(env: Env, deps: Deps): Promise<number> {
  if (!(await newsletterChannelOn(env, deps, 'email'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<NewsletterConfirmDue[]>(env, deps, 'newsletter_confirm_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send({ to: d.email, ...confirmEmail(d, site, { en, zu }) }),
    (d) => rpc(env, deps, 'newsletter_confirm_mailed', { p_id: d.id })
  );
}

/**
 * STEM Brief invitations (FR-29, NL-18): one email per invited register contact, only while the
 * newsletter_invite switch is on (the database gives no rows otherwise). Returns how many went.
 */
export async function sendNewsletterInvites(env: Env, deps: Deps): Promise<number> {
  if (!(await newsletterChannelOn(env, deps, 'email'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<InviteDue[]>(env, deps, 'newsletter_invite_due', {});
  const send = deps.email ?? (() => sendEmail(env));
  return drainMail(
    due,
    (d) => send(inviteEmail(d, site, { en, zu })),
    (d) => rpc(env, deps, 'newsletter_invite_mailed', { p_id: d.id })
  );
}

/**
 * The STEM Brief to register addresses (FR-28, NL-17), only while partners_mailing_register is on,
 * within the email cap. A refusal for good is recorded; anything else ends the run.
 */
export async function sendNewsletterRegister(env: Env, deps: Deps): Promise<number> {
  if (!(await newsletterChannelOn(env, deps, 'email'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const send = deps.email ?? (() => sendEmail(env));
  let sent = 0;
  const due = await rpc<RegisterDue[]>(env, deps, 'newsletter_register_due', {
    p_limit: NEWSLETTER_BATCH
  });
  for (const d of due ?? []) {
    const r = await send(registerEmail(d, site, { en, zu }));
    if (!r.ok && !r.final) break;
    await rpc(env, deps, 'newsletter_outside_sent', {
      p_issue: d.issue,
      p_outside: d.outside,
      p_ok: r.ok
    });
    if (r.ok) sent++;
  }
  return sent;
}

/** How many newsletter emails one run sends at most (the monthly cap is the database's). */
export const NEWSLETTER_BATCH = 50;

/**
 * The newsletter by email (NL-b2): test sends first, then the next batch of an issue to its
 * subscribers. A refusal for good is recorded (a bounce); anything else ends the run, and what is
 * left goes on the next one. Returns how many were sent.
 */
export async function sendNewsletterIssues(env: Env, deps: Deps): Promise<number> {
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const send = deps.email ?? (() => sendEmail(env));
  const words = { en, zu };
  let sent = 0;
  const tests = await rpc<TestDue[]>(env, deps, 'newsletter_tests_due', {});
  for (const d of tests ?? []) {
    const r = await send(testEmail(d, site, words));
    if (!r.ok) return sent;
    await rpc(env, deps, 'newsletter_test_sent', { p_id: d.id });
    sent++;
  }
  // Test sends to staff carry on; subscribers get nothing while email is off (MOD-g4an).
  if (!(await newsletterChannelOn(env, deps, 'email'))) return sent;
  const due = await rpc<IssueDue[]>(env, deps, 'newsletter_send_due', {
    p_limit: NEWSLETTER_BATCH
  });
  for (const d of due ?? []) {
    const r = await send(subscriberEmail(d, site, words));
    if (!r.ok && !r.final) break;
    await rpc(env, deps, 'newsletter_sent', {
      p_issue: d.issue,
      p_subscriber: d.subscriber,
      p_ok: r.ok
    });
    if (r.ok) sent++;
  }
  return sent;
}

/**
 * Single alerts by email (The Build TB-k3): the next batch of approved alerts to subscribers who
 * ticked Alerts, within the email channel's cap. A refusal for good is recorded (a bounce);
 * anything else ends the run, and what is left goes on the next one. Returns how many were sent.
 */
export async function sendNewsletterAlerts(env: Env, deps: Deps): Promise<number> {
  if (!(await newsletterChannelOn(env, deps, 'email'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const send = deps.email ?? (() => sendEmail(env));
  const words = { en, zu };
  let sent = 0;
  const due = await rpc<NewsletterAlertDue[]>(env, deps, 'newsletter_alert_send_due', {
    p_limit: NEWSLETTER_BATCH
  });
  for (const d of due ?? []) {
    const r = await send(subscriberAlertEmail(d, site, words));
    if (!r.ok && !r.final) break;
    await rpc(env, deps, 'newsletter_alert_sent', {
      p_alert: d.alert,
      p_subscriber: d.subscriber,
      p_ok: r.ok
    });
    if (r.ok) sent++;
  }
  return sent;
}

/**
 * The newsletter's WhatsApp confirmations (NL-a2b): one template with a "Yes, subscribe" button
 * per new subscriber, sent only once the template is set up; one not sent stays queued (until its
 * request expires after 7 days). Returns how many were sent.
 */
export async function sendNewsletterWhatsApp(env: Env, deps: Deps): Promise<number> {
  const template = env.WHATSAPP_NEWSLETTER_TEMPLATE;
  if (!template || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 0;
  if (!(await newsletterChannelOn(env, deps, 'whatsapp'))) return 0;
  const languages = (env.WHATSAPP_NEWSLETTER_LANGUAGES ?? 'en').split(',').map((l) => l.trim());
  const due = await rpc<NewsletterWhatsAppDue[]>(env, deps, 'newsletter_whatsapp_due', {});
  return drainMail(
    due,
    (d) =>
      postTemplate(
        env,
        deps.fetch,
        d.phone,
        whatsappConfirmBody(d, template, languages, newsletterYes(d.token))
      ),
    (d) => rpc(env, deps, 'newsletter_confirm_mailed', { p_id: d.id })
  );
}

/**
 * Single alerts on WhatsApp (NL-15, NL-41): one approved template per alert to WhatsApp subscribers
 * who ticked Alerts, only once the alert template is set up; STOP as built ends it at once.
 */
export async function sendNewsletterAlertsWhatsApp(env: Env, deps: Deps): Promise<number> {
  const template = env.WHATSAPP_NEWSLETTER_ALERT_TEMPLATE;
  if (!template || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 0;
  if (!(await newsletterChannelOn(env, deps, 'whatsapp'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const languages = (env.WHATSAPP_NEWSLETTER_LANGUAGES ?? 'en').split(',').map((l) => l.trim());
  const due = await rpc<WhatsAppAlertDue[]>(env, deps, 'newsletter_alert_whatsapp_due', {
    p_limit: NEWSLETTER_BATCH
  });
  let sent = 0;
  for (const d of due ?? []) {
    const r = await postTemplate(
      env,
      deps.fetch,
      d.phone,
      whatsappAlertBody(d, template, languages, site)
    );
    if (!r.ok && (r.error === 'not set up' || r.error === 'not a test recipient')) continue;
    if (!r.ok && !r.final) break;
    await rpc(env, deps, 'newsletter_alert_sent', {
      p_alert: d.alert,
      p_subscriber: d.subscriber,
      p_ok: r.ok
    });
    if (r.ok) sent++;
  }
  return sent;
}

/**
 * Issues on WhatsApp (NL-d3): one template message per active WhatsApp subscriber for each issue,
 * within the WhatsApp channel's cap, only once the issue template is set up. A number refused for
 * good is recorded (the third time removes it); a failure worth another try stops the batch, and
 * a number outside a test list is left alone, so testing never counts against a subscriber.
 */
export async function sendNewsletterIssuesWhatsApp(env: Env, deps: Deps): Promise<number> {
  const template = env.WHATSAPP_NEWSLETTER_ISSUE_TEMPLATE;
  if (!template || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 0;
  if (!(await newsletterChannelOn(env, deps, 'whatsapp'))) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const languages = (env.WHATSAPP_NEWSLETTER_LANGUAGES ?? 'en').split(',').map((l) => l.trim());
  const due = await rpc<WhatsAppIssueDue[]>(env, deps, 'newsletter_whatsapp_send_due', {
    p_limit: NEWSLETTER_BATCH
  });
  let sent = 0;
  for (const d of due ?? []) {
    const r = await postTemplate(
      env,
      deps.fetch,
      d.phone,
      whatsappIssueBody(
        d,
        template,
        languages,
        site,
        env.WHATSAPP_NEWSLETTER_ISSUE_HEADLINES === 'true'
      )
    );
    if (!r.ok && (r.error === 'not set up' || r.error === 'not a test recipient')) continue;
    if (!r.ok && !r.final) break;
    await rpc(env, deps, 'newsletter_sent', {
      p_issue: d.issue,
      p_subscriber: d.subscriber,
      p_ok: r.ok
    });
    if (r.ok) sent++;
  }
  return sent;
}

/**
 * The daily job at 17:00 South African time (PE-2, PE-5): one weekly question for each parent
 * whose day it is, from the site's own lesson words (`/home-questions.json`, built with the site,
 * so a withdrawn lesson is never asked about). Returns how many questions were written.
 */
export async function writeWeek(env: Env, deps: Deps, now = new Date()): Promise<number> {
  const site = (env.SITE_URL ?? 'https://robotsforall.org.za').replace(/\/$/, '');
  const res = await deps.fetch(`${site}/home-questions.json`);
  if (!res.ok) throw new Error(`home-questions.json ${res.status}`);
  const words = (await res.json()) as HomeWords;
  const rows = await rpc<DueChild[]>(env, deps, 'home_due', { p_now: now.toISOString() });
  let written = 0;
  for (const q of questionsFor(rows ?? [], words)) {
    const ok = await rpc<boolean>(env, deps, 'write_home_question', {
      p_user: q.user,
      p_learner: q.learner,
      p_lesson: q.lesson,
      p_body: q.body,
      p_language: q.language,
      p_now: now.toISOString()
    });
    if (ok) written++;
  }
  return written;
}

/**
 * *Listen* on the weekly question (VO-d2c): the reviewed recording of exactly its words, sent in
 * the service window the tap opened; else a line saying there is none yet. Nothing for another
 * number or message, or while voice for parents is off for the parent (migration 0402).
 */
export async function sendVoiceNote(env: Env, deps: Deps, phone: string, messageId: string) {
  const note = await rpc<{ voice: boolean; body?: string; language?: string } | null>(
    env,
    deps,
    'notify_voice_note',
    { p_message: messageId, p_phone: phone }
  );
  if (!note) return false;
  const language = note.language ?? 'en';
  let link: string | null = null;
  if (note.voice && note.body) {
    const site = (env.SITE_URL ?? 'https://robotsforall.org.za').replace(/\/$/, '');
    const res = await deps.fetch(`${site}/home-voice.json`).catch(() => null);
    const manifest = res?.ok
      ? ((await res.json().catch(() => null)) as VoiceManifest | null)
      : null;
    if (manifest?.languages) link = voiceNoteLink(manifest, note.body, language, site);
  }
  if (link && (await sendWhatsAppAudio(env, deps.fetch, phone, link))) return true;
  await sendWhatsAppText(env, deps.fetch, phone, words(language, 'notify_voice_none'));
  return false;
}

async function whatsappWebhook(request: Request, env: Env, deps: Deps) {
  const raw = await request.text();
  if (
    !(await signatureOk(
      env.WHATSAPP_APP_SECRET ?? '',
      raw,
      request.headers.get('x-hub-signature-256')
    ))
  )
    return reply(401);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400);
  }
  for (const e of readWebhook(body)) {
    if (e.kind === 'status') {
      await rpc(env, deps, 'notify_status', {
        p_provider_id: e.providerId,
        p_status: e.status,
        p_error: e.error
      });
    } else if (e.kind === 'reply') {
      await rpc(env, deps, 'notify_reply', {
        p_message: e.messageId,
        p_phone: e.phone,
        p_reply: e.reply
      });
    } else if (e.kind === 'library') {
      // PL-a3b: the same decision as the account page, only from the parent's own number.
      const said = await rpc<string | null>(env, deps, 'notify_library_reply', {
        p_message: e.messageId,
        p_phone: e.phone,
        p_yes: e.yes
      });
      await sendWhatsAppText(
        env,
        deps.fetch,
        e.phone,
        words(
          'en',
          said === 'shared'
            ? 'notify_library_shared'
            : said === 'not_yet'
              ? 'notify_library_not_yet'
              : 'notify_library_stale'
        )
      );
    } else if (e.kind === 'listen') {
      await sendVoiceNote(env, deps, e.phone, e.messageId);
    } else if (e.kind === 'newsletter') {
      const language = await rpc<string | null>(env, deps, 'newsletter_confirm_whatsapp', {
        p_token: e.token,
        p_phone: e.phone
      });
      if (language)
        await sendWhatsAppText(
          env,
          deps.fetch,
          e.phone,
          words(language, 'newsletter_whatsapp_confirmed')
        );
    } else if (e.kind === 'stop') {
      await rpc(env, deps, 'notify_stop', { p_phone: e.phone, p_channel: 'whatsapp' });
      await rpc(env, deps, 'newsletter_stop_whatsapp', { p_phone: e.phone });
      await sendWhatsAppText(env, deps.fetch, e.phone, words('en', 'notify_stopped'));
    } else {
      await sendWhatsAppText(env, deps.fetch, e.phone, words('en', 'notify_use_buttons'));
    }
  }
  // Meta resends anything not answered with 200.
  return reply(200);
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/notify/whatsapp') {
    if (request.method === 'GET') {
      const token = env.WHATSAPP_VERIFY_TOKEN ?? '';
      const ok =
        token.length > 0 &&
        url.searchParams.get('hub.mode') === 'subscribe' &&
        url.searchParams.get('hub.verify_token') === token;
      return ok ? reply(200, url.searchParams.get('hub.challenge') ?? '') : reply(403);
    }
    if (request.method === 'POST') return whatsappWebhook(request, env, deps);
    return reply(405);
  }
  if (url.pathname.startsWith('/notify/email/')) return emailLink(request, url, env, deps);
  if (url.pathname === '/notify/auth/code')
    return receiveAuthCode(request, env, deps.fetch, (phone) =>
      rpc<boolean>(env, deps, 'whatsapp_code_may_send', { p_phone: phone })
    );
  // Cloudflare's alert webhooks (RS-g4b1), recorded like the alert emails.
  if (url.pathname === '/notify/alerts/webhook')
    return receiveAlertWebhook(request, env, (kind, sender, subject) =>
      rpc(env, deps, 'intake_alert', {
        p_kind: kind,
        p_sender_domain: sender,
        p_subject: subject
      })
    );
  return reply(404);
}

/**
 * A link from a parent's email (EMAIL-b, PE-10). GET shows one button (mail apps and scanners open
 * links on their own, so nothing is recorded yet); POST, the tap or a mail app's one-click
 * unsubscribe, records the answer (notify_reply_email) or stops email (notify_stop_email). A link
 * not signed by us gets a plain "this link doesn't work".
 */
async function emailLink(request: Request, url: URL, env: Env, deps: Deps): Promise<Response> {
  const lang = url.searchParams.get('l') ?? 'en';
  const language = /^[a-z]{2,3}$/.test(lang) ? lang : 'en';
  const w = (k: string) => words(language, k);
  const page = (status: number, title: string, line: string, button: string | null = null) =>
    new Response(actionPage(language, title, line, button), {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'x-robots-tag': 'noindex',
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
      }
    });
  if (request.method !== 'GET' && request.method !== 'POST') return reply(405);
  const link = await readActionLink(env.EMAIL_LINK_SECRET ?? '', url.pathname);
  if (!link) return page(404, w('notify_email_bad_title'), w('notify_email_bad'));
  const stop = link.action === 'stop';
  if (request.method === 'GET')
    return stop
      ? page(200, w('notify_email_stop_title'), w('notify_email_stop_ask'), w('notify_email_stop'))
      : page(
          200,
          w('notify_email_answer_title'),
          w('notify_email_answer_ask'),
          w(`parent_reply_${link.action}`)
        );
  if (stop) {
    await rpc(env, deps, 'notify_stop_email', { p_message: link.messageId });
    return page(200, w('notify_email_stop_title'), w('notify_email_stopped'));
  }
  const ok = await rpc<boolean>(env, deps, 'notify_reply_email', {
    p_message: link.messageId,
    p_reply: link.action
  });
  return ok
    ? page(200, w('notify_email_thanks_title'), w('notify_email_thanks'))
    : page(200, w('notify_email_answer_title'), w('notify_email_stale'));
}

/**
 * Dormancy warnings on WhatsApp (AP-b4b1, migration 0402): once a day, adults with no email but a
 * phone number who are due their 10- or 11-month warning get the approved utility template, and
 * each sent one is counted (dormancy_notice_sent), as the email ones are. Nothing happens until the
 * template is set. A number outside a test list is left alone; a failure worth another try stops
 * the batch until tomorrow; a number refused for good is tried again tomorrow (two warnings at
 * most, 30 days apart, so this stays small).
 */
export async function sendDormancyWhatsApp(env: Env, deps: Deps): Promise<number> {
  const template = env.WHATSAPP_ACCOUNT_DORMANT_TEMPLATE;
  if (!template || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 0;
  const today = await rpc<boolean>(env, deps, 'job_due', {
    p_name: 'dormancy_whatsapp',
    p_every: '23 hours'
  });
  if (!today) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<DormantDue[]>(env, deps, 'dormancy_whatsapp_due', { p_limit: 200 });
  let sent = 0;
  for (const d of due ?? []) {
    const r = await postTemplate(env, deps.fetch, d.phone, dormantBody(d, template, site));
    if (!r.ok && !r.final) break;
    if (!r.ok) continue;
    await rpc(env, deps, 'dormancy_notice_sent', { p_user: d.user_id });
    sent++;
  }
  return sent;
}

/**
 * Keep-or-delete on WhatsApp (AP-b4b2a, migration 0405): once a day, parents with no email but a
 * phone number whose child's foundation agreement has ended get the approved utility template, the
 * first at once and reminders at 30, 40 and 50 days, each counted once sent
 * (foundation_exit_whatsapp_sent). Nothing happens until the template is set. A failure worth
 * another try stops the batch until tomorrow; a number refused for good is tried again tomorrow.
 */
export async function sendFoundationExitWhatsApp(env: Env, deps: Deps): Promise<number> {
  const template = env.WHATSAPP_FOUNDATION_EXIT_TEMPLATE;
  if (!template || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 0;
  const today = await rpc<boolean>(env, deps, 'job_due', {
    p_name: 'foundation_exit_whatsapp',
    p_every: '23 hours'
  });
  if (!today) return 0;
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const due = await rpc<FoundationExitDue[]>(env, deps, 'foundation_exit_whatsapp_due', {
    p_limit: 200
  });
  let sent = 0;
  for (const d of due ?? []) {
    const r = await postTemplate(env, deps.fetch, d.phone, foundationExitBody(d, template, site));
    if (!r.ok && !r.final) break;
    if (!r.ok) continue;
    await rpc(env, deps, 'foundation_exit_whatsapp_sent', { p_id: d.id, p_user: d.user_id });
    sent++;
  }
  return sent;
}
