// Cloudflare Worker entry for the parent messaging service (route robotsforall.org.za/notify/*).
import {
  type Env,
  handle,
  recordDatabaseFigures,
  sendDistrictMail,
  sendDue,
  sendFoundationReportMail,
  sendNewsletterConfirmations,
  sendNewsletterIssues,
  sendNewsletterIssuesWhatsApp,
  sendNewsletterWhatsApp,
  sendSponsorMail,
  sendTelemetryAlerts,
  writeWeek
} from './handler';

/** The daily weekly-question job (wrangler.jsonc): 15:00 UTC is 17:00 in South Africa. */
export const WEEKLY_CRON = '0 15 * * *';

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch }),
  scheduled: (event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    const deps = { fetch };
    ctx.waitUntil(
      Promise.allSettled([
        event.cron === WEEKLY_CRON
          ? writeWeek(env, deps).then(() => sendDue(env, deps))
          : sendDue(env, deps),
        sendDistrictMail(env, deps),
        sendSponsorMail(env, deps),
        recordDatabaseFigures(env, deps)
          .catch(() => 0)
          .then(() => sendTelemetryAlerts(env, deps)),
        sendFoundationReportMail(env, deps),
        sendNewsletterConfirmations(env, deps),
        sendNewsletterWhatsApp(env, deps),
        sendNewsletterIssues(env, deps),
        sendNewsletterIssuesWhatsApp(env, deps)
      ])
    );
  }
};
