// Access and profile AP-b4a (docs/specs/access-and-profile.md AP-6): an adult's one-time code by
// WhatsApp. Supabase Auth makes the code and calls this service through its Send SMS hook
// (POST /notify/auth/code), signed the Standard Webhooks way with a secret shared with Supabase
// (AUTH_HOOK_SECRET, "v1,whsec_<base64>"). The code goes out as Meta's approved authentication
// template (WHATSAPP_AUTH_TEMPLATE: the code in the body and the copy-code button), never as free
// text. The code and the number are never stored or logged here.
import { postTemplate, type SendResult, type WhatsAppEnv } from './whatsapp';

export interface AuthCodeEnv extends WhatsAppEnv {
  AUTH_HOOK_SECRET?: string;
  /** Meta's approved authentication template's name; empty until it is approved. */
  WHATSAPP_AUTH_TEMPLATE?: string;
  /** The languages Meta approved it in, comma-separated (English when unset). */
  WHATSAPP_AUTH_LANGUAGES?: string;
}

/** How old a hook call may be (Standard Webhooks' own tolerance). */
const TOLERANCE_SECONDS = 5 * 60;

function base64Bytes(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const bytesToBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/**
 * Checks a Standard Webhooks signature: HMAC-SHA256 over "<id>.<timestamp>.<body>" with the
 * base64 secret after "whsec_"; the header lists one or more "v1,<base64>" signatures.
 */
export async function hookSignatureOk(
  secret: string | undefined,
  headers: Headers,
  raw: string,
  now = Date.now()
): Promise<boolean> {
  const key = base64Bytes((secret ?? '').replace(/^v1,/, '').replace(/^whsec_/, ''));
  const id = headers.get('webhook-id');
  const timestamp = headers.get('webhook-timestamp');
  const signatures = headers.get('webhook-signature');
  if (!key || key.length === 0 || !id || !timestamp || !signatures) return false;
  const seconds = Number(timestamp);
  if (!Number.isInteger(seconds) || Math.abs(now / 1000 - seconds) > TOLERANCE_SECONDS)
    return false;
  const hmac = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign'
  ]);
  const want = bytesToBase64(
    new Uint8Array(
      await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`${id}.${timestamp}.${raw}`))
    )
  );
  return signatures.split(' ').some((entry) => {
    const [version, got] = entry.split(',');
    if (version !== 'v1' || !got || got.length !== want.length) return false;
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
    return diff === 0;
  });
}

/** What the hook sends: the user's phone (digits, no +) and the code. */
export function readHook(raw: string): { phone: string; code: string } | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const d = data as { user?: { phone?: unknown }; sms?: { otp?: unknown } } | null;
  const phone = typeof d?.user?.phone === 'string' ? d.user.phone.replace(/[^0-9]/g, '') : '';
  const code = typeof d?.sms?.otp === 'string' ? d.sms.otp : '';
  if (phone.length < 8 || phone.length > 15 || !/^[0-9]{4,10}$/.test(code)) return null;
  return { phone, code };
}

/** Meta's authentication template: the code in the body and on the copy-code button. */
export function authCodeBody(phone: string, code: string, template: string, language: string) {
  return {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: language },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
      ]
    }
  };
}

/** The answer Supabase expects from a hook: 200 with {} or an error with its HTTP code. */
const hookReply = (status: number, message?: string) =>
  new Response(JSON.stringify(message ? { error: { http_code: status, message } } : {}), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });

/**
 * The Send SMS hook. `maySend` asks the database (whatsapp_code_may_send): false while the
 * accounts.whatsapp_code switch is off or the number has had too many codes.
 */
export async function receiveAuthCode(
  request: Request,
  env: AuthCodeEnv,
  fetcher: typeof fetch,
  maySend: (phone: string) => Promise<boolean>,
  now = Date.now()
): Promise<Response> {
  if (request.method !== 'POST') return hookReply(405, 'POST only');
  const raw = await request.text();
  if (!(await hookSignatureOk(env.AUTH_HOOK_SECRET, request.headers, raw, now)))
    return hookReply(401, 'not signed');
  const hook = readHook(raw);
  if (!hook) return hookReply(400, 'no phone or code');
  const template = env.WHATSAPP_AUTH_TEMPLATE ?? '';
  if (!template) return hookReply(503, 'WhatsApp codes are not set up');
  let allowed: boolean;
  try {
    allowed = await maySend(hook.phone);
  } catch {
    return hookReply(503, 'please try again');
  }
  if (!allowed) return hookReply(429, 'WhatsApp codes are off or this number had too many');
  const languages = (env.WHATSAPP_AUTH_LANGUAGES ?? '')
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);
  const sent: SendResult = await postTemplate(
    env,
    fetcher,
    `+${hook.phone}`,
    authCodeBody(hook.phone, hook.code, template, languages[0] ?? 'en')
  );
  if (sent.ok) return hookReply(200);
  return hookReply(sent.final ? 400 : 503, 'the code could not be sent');
}
