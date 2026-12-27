// Cloudflare Worker entry for the parent messaging service (route robotsforall.org.za/notify/*).
import { connect } from 'cloudflare:sockets';
import { createMailer } from './email';
import type { AlertEmail } from './intake';
import {
  type Env,
  handle,
  receiveAlert,
  recordCloudflareFigures,
  recordDatabaseFigures,
  sendDistrictMail,
  sendServiceMail,
  queueLiveReminders,
  queueTeamNotes,
  sendDormancyWhatsApp,
  queueSlotNotes,
  sendSlotMail,
  sendTicketMail,
  sendFoundationExitWhatsApp,
  sendDue,
  sendEnquiryMail,
  sendRoomReportMail,
  sendFoundationReportMail,
  sendFundersDigest,
  sendNewsletterAlertsWhatsApp,
  sendNewsletterConfirmations,
  sendNewsletterInvites,
  sendNewsletterRegister,
  sendNewsletterAlerts,
  sendNewsletterIssues,
  sendNewsletterIssuesWhatsApp,
  sendNewsletterWhatsApp,
  sendSponsorMail,
  sendStaffMail,
  sendOutboxMail,
  sendAlertTexts,
  sendTelemetryAlerts,
  writeWeek
} from './handler';

/** The daily weekly-question job (wrangler.jsonc): 15:00 UTC is 17:00 in South Africa. */
export const WEEKLY_CRON = '0 15 * * *';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  /** Cloudflare's alert emails, routed here by Email Routing on robotsforall.co.za. */
  email: (message: AlertEmail, env: Env) => receiveAlert(message, env, { fetch }),
  scheduled: (event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    // One SMTP session for the run's emails (email.ts). The daily run starts in the same minute as
    // a five-minute one, so it sends no email itself: its emails go five minutes later, which keeps
    // the hour within the mailbox host's limit.
    const mailer = createMailer(env, connect, event.cron === WEEKLY_CRON ? { budget: 0 } : {});
    const deps = { fetch, email: mailer.send };
    ctx.waitUntil(
      Promise.allSettled([
        event.cron === WEEKLY_CRON
          ? writeWeek(env, deps).then(() => sendDue(env, deps))
          : queueLiveReminders(env, deps)
              .catch(() => 0)
              .then(() => sendDue(env, deps)),
        queueTeamNotes(env, deps).catch(() => 0),
        queueSlotNotes(env, deps)
          .catch(() => 0)
          .then(() => sendSlotMail(env, deps)),
        sendTicketMail(env, deps),
        sendDistrictMail(env, deps),
        sendServiceMail(env, deps),
        sendSponsorMail(env, deps),
        sendEnquiryMail(env, deps),
        sendStaffMail(env, deps),
        sendOutboxMail(env, deps),
        sendRoomReportMail(env, deps),
        Promise.allSettled([recordDatabaseFigures(env, deps), recordCloudflareFigures(env, deps)])
          .then(() => sendTelemetryAlerts(env, deps).catch(() => 0))
          .then(() => sendAlertTexts(env, deps)),
        sendFoundationReportMail(env, deps),
        sendFundersDigest(env, deps),
        sendDormancyWhatsApp(env, deps),
        sendFoundationExitWhatsApp(env, deps),
        sendNewsletterConfirmations(env, deps),
        sendNewsletterWhatsApp(env, deps),
        sendNewsletterIssues(env, deps).then(() => sendNewsletterRegister(env, deps)),
        sendNewsletterInvites(env, deps),
        sendNewsletterAlerts(env, deps),
        sendNewsletterIssuesWhatsApp(env, deps).then(() => sendNewsletterAlertsWhatsApp(env, deps))
      ]).then(() => mailer.close())
    );
  }
};
