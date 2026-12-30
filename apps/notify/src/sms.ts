// SMS through BulkSMS (owner, 2026-12-30; ADR-0021): critical alerts and their phone codes for
// owners without WhatsApp (RS-g3b2). The keys are this service's secrets only; nothing is kept
// about a message but whether it went.
//   POST https://api.bulksms.com/v1/messages, HTTP Basic with the API token's id and secret.
// Unset keys (or SMS_PROVIDER not "bulksms") mean "not set up", so nothing is sent and the
// alert stays due until the next run, as with WhatsApp before its templates are approved.

import type { SendResult } from './whatsapp';

export interface SmsEnv {
  /** "bulksms" once the owner has chosen it (ADR-0021); anything else leaves SMS off. */
  SMS_PROVIDER?: string;
  /** Secrets: the BulkSMS API token's id and secret (`wrangler secret put`). */
  BULKSMS_TOKEN_ID?: string;
  BULKSMS_TOKEN_SECRET?: string;
}

const BULKSMS = 'https://api.bulksms.com/v1/messages';

export function smsReady(env: SmsEnv): boolean {
  return env.SMS_PROVIDER === 'bulksms' && !!env.BULKSMS_TOKEN_ID && !!env.BULKSMS_TOKEN_SECRET;
}

/** A critical alert's SMS: fixed back-office words around the one line, no link, no person. */
export function alertSms(line: string): string {
  return `Robots For All critical alert: ${line}. Acknowledge it in the back office.`;
}

/** The six-digit code that checks an owner's phone for SMS alerts. */
export function codeSms(code: string): string {
  return `Your Robots For All alert phone code is ${code}. It expires in 15 minutes.`;
}

/** Sends one SMS. Busy or down: try again next run; anything else won't get better. */
export async function sendSms(
  env: SmsEnv,
  fetcher: typeof fetch,
  phone: string,
  body: string
): Promise<SendResult> {
  if (!smsReady(env)) return { ok: false, final: true, error: 'not set up' };
  let res: Response;
  try {
    res = await fetcher(BULKSMS, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${env.BULKSMS_TOKEN_ID}:${env.BULKSMS_TOKEN_SECRET}`)}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ to: phone, body, encoding: 'TEXT' })
    });
  } catch {
    return { ok: false, final: false, error: 'network' };
  }
  const data = (await res.json().catch(() => null)) as { id?: string }[] | null;
  if (res.ok) return { ok: true, providerId: data?.[0]?.id ?? null };
  return {
    ok: false,
    final: !(res.status === 429 || res.status >= 500),
    error: `http ${res.status}`
  };
}
