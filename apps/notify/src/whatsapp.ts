// WhatsApp through Meta's WhatsApp Business Platform (Cloud API) only (spec PE-8, PE-8a): never an
// unofficial client. The weekly question goes as an approved template with three quick-reply
// buttons whose payloads say which message and which answer (`r:<reply>:<message id>`).
// While on Meta's test number (PE-8b) only the listed test recipients are sent to.

export const GRAPH = 'https://graph.facebook.com/v21.0';
export const REPLIES = ['did_it', 'not_yet', 'help'] as const;
export type Reply = (typeof REPLIES)[number];

export interface WhatsAppEnv {
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_ID?: string;
  WHATSAPP_TEST_RECIPIENTS?: string;
  /**
   * "true" once every approved weekly question template has a fourth quick-reply button, *Listen*
   * (voice VO-d2c): the button's payload is then sent with the question. Unset, three buttons.
   */
  WHATSAPP_QUESTION_LISTEN?: string;
}

export interface Outgoing {
  id: string;
  message_id: string;
  kind:
    'question' | 'badge' | 'notice' | 'plan' | 'report' | 'live' | 'event_names' | 'library_share';
  phone: string | null;
  body: string;
  language: string;
  link: string;
  nickname: string | null;
  /** The reviewed template Meta approved for this kind, in this language or else English. */
  template: { name: string; language: string } | null;
}

/** What a provider said: sent (with its id), or failed, for good or worth one more try. */
export type SendResult =
  { ok: true; providerId: string | null } | { ok: false; final: boolean; error: string };

export const replyPayload = (reply: Reply, messageId: string) => `r:${reply}:${messageId}`;

const PAYLOAD =
  /^r:(did_it|not_yet|help):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export function readPayload(payload: string): { reply: Reply; messageId: string } | null {
  const [, reply, messageId] = PAYLOAD.exec(payload) ?? [];
  return reply && messageId ? { reply: reply as Reply, messageId } : null;
}

/** A child's project share waiting for a parent (PL-a3b): *Yes, share it* or *Not yet*. */
export const LIBRARY_REPLIES = ['yes', 'no'] as const;
export const libraryPayload = (yes: boolean, messageId: string) =>
  `l:${yes ? 'yes' : 'no'}:${messageId}`;
const LIBRARY = /^l:(yes|no):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export function readLibraryPayload(payload: string): { yes: boolean; messageId: string } | null {
  const [, answer, messageId] = LIBRARY.exec(payload) ?? [];
  return answer && messageId ? { yes: answer === 'yes', messageId } : null;
}

/** *Listen* on the weekly question (VO-d2c): `v:<message id>` asks for its voice note. */
export const listenPayload = (messageId: string) => `v:${messageId}`;
const LISTEN = /^v:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export const readListenPayload = (payload: string): string | null =>
  LISTEN.exec(payload)?.[1] ?? null;

const list = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** The Cloud API request body for one message (exported for tests). */
export function whatsappBody(m: Outgoing, listen = false) {
  const components: unknown[] = [
    {
      type: 'body',
      parameters: [
        { type: 'text', text: m.body },
        { type: 'text', text: m.link }
      ]
    }
  ];
  if (m.kind === 'question') {
    REPLIES.forEach((reply, index) =>
      components.push({
        type: 'button',
        sub_type: 'quick_reply',
        index: String(index),
        parameters: [{ type: 'payload', payload: replyPayload(reply, m.message_id) }]
      })
    );
    if (listen)
      components.push({
        type: 'button',
        sub_type: 'quick_reply',
        index: String(REPLIES.length),
        parameters: [{ type: 'payload', payload: listenPayload(m.message_id) }]
      });
  }
  if (m.kind === 'library_share') {
    LIBRARY_REPLIES.forEach((answer, index) =>
      components.push({
        type: 'button',
        sub_type: 'quick_reply',
        index: String(index),
        parameters: [{ type: 'payload', payload: libraryPayload(answer === 'yes', m.message_id) }]
      })
    );
  }
  return {
    messaging_product: 'whatsapp',
    to: (m.phone ?? '').replace(/^\+/, ''),
    type: 'template',
    template: {
      name: m.template?.name ?? '',
      language: { code: m.template?.language ?? m.language },
      components
    }
  };
}

export async function sendWhatsApp(
  env: WhatsAppEnv,
  fetcher: typeof fetch,
  m: Outgoing
): Promise<SendResult> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID)
    return { ok: false, final: true, error: 'not set up' };
  if (!m.template) return { ok: false, final: true, error: 'no template' };
  if (!m.phone) return { ok: false, final: true, error: 'no number' };
  return postTemplate(
    env,
    fetcher,
    m.phone,
    whatsappBody(m, env.WHATSAPP_QUESTION_LISTEN === 'true')
  );
}

/** Sends one template message body to a number (only to test recipients while on the test number). */
export async function postTemplate(
  env: WhatsAppEnv,
  fetcher: typeof fetch,
  phone: string,
  body: unknown
): Promise<SendResult> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID)
    return { ok: false, final: true, error: 'not set up' };
  const testers = list(env.WHATSAPP_TEST_RECIPIENTS);
  if (testers.length > 0 && !testers.includes(phone))
    return { ok: false, final: true, error: 'not a test recipient' };
  let res: Response;
  try {
    res = await fetcher(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(body)
    });
  } catch {
    return { ok: false, final: false, error: 'network' };
  }
  const data = (await res.json().catch(() => null)) as {
    messages?: { id?: string }[];
    error?: { code?: number };
  } | null;
  if (res.ok) return { ok: true, providerId: data?.messages?.[0]?.id ?? null };
  // Busy or down: one more try. Anything else (a bad number, a template problem) won't get better.
  const final = !(res.status === 429 || res.status >= 500);
  return {
    ok: false,
    final,
    error: `http ${res.status}${data?.error?.code ? ` ${data.error.code}` : ''}`
  };
}

/** Meta signs each webhook with the app secret (X-Hub-Signature-256: sha256=<hex>). */
export async function signatureOk(secret: string, raw: string, header: string | null) {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const want = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  const got = header.slice('sha256='.length).toLowerCase();
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export type Incoming =
  | { kind: 'status'; providerId: string; status: string; error: string | null }
  | { kind: 'reply'; phone: string; reply: Reply; messageId: string }
  | { kind: 'library'; phone: string; yes: boolean; messageId: string }
  | { kind: 'listen'; phone: string; messageId: string }
  | { kind: 'newsletter'; phone: string; token: string }
  | { kind: 'stop'; phone: string }
  | { kind: 'other'; phone: string };

/** The newsletter's "Yes, subscribe" button (NL-a2b): `n:yes:<confirmation token>`. */
export const newsletterYes = (token: string) => `n:yes:${token}`;
const NEWSLETTER_YES = /^n:yes:([0-9a-f]{32})$/;

/** Words that stop messages (spec §6), in the languages we write in. */
export const STOP_WORDS = new Set(['stop', 'unsubscribe', 'yima', 'misa']);

/** The events in one webhook delivery. Message words are read only to spot STOP, never kept. */
export function readWebhook(body: unknown): Incoming[] {
  const out: Incoming[] = [];
  const entries = (body as { entry?: unknown[] } | null)?.entry ?? [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    for (const change of (entry as { changes?: unknown[] }).changes ?? []) {
      const value = (change as { value?: Record<string, unknown> }).value ?? {};
      for (const s of (value['statuses'] as Record<string, unknown>[] | undefined) ?? []) {
        const errors = s['errors'] as { code?: number }[] | undefined;
        if (typeof s['id'] === 'string' && typeof s['status'] === 'string')
          out.push({
            kind: 'status',
            providerId: s['id'],
            status: s['status'],
            error: errors?.[0]?.code !== undefined ? `code ${errors[0].code}` : null
          });
      }
      for (const m of (value['messages'] as Record<string, unknown>[] | undefined) ?? []) {
        if (typeof m['from'] !== 'string' || !/^[1-9][0-9]{7,14}$/.test(m['from'])) continue;
        const phone = `+${m['from']}`;
        const payload =
          (m['button'] as { payload?: string } | undefined)?.payload ??
          (m['interactive'] as { button_reply?: { id?: string } } | undefined)?.button_reply?.id;
        const read = typeof payload === 'string' ? readPayload(payload) : null;
        const library = typeof payload === 'string' ? readLibraryPayload(payload) : null;
        const yes = typeof payload === 'string' ? NEWSLETTER_YES.exec(payload)?.[1] : undefined;
        const listen = typeof payload === 'string' ? readListenPayload(payload) : null;
        const text = (m['text'] as { body?: string } | undefined)?.body;
        if (read) out.push({ kind: 'reply', phone, ...read });
        else if (library) out.push({ kind: 'library', phone, ...library });
        else if (yes) out.push({ kind: 'newsletter', phone, token: yes });
        else if (listen) out.push({ kind: 'listen', phone, messageId: listen });
        else if (typeof text === 'string' && STOP_WORDS.has(text.trim().toLowerCase()))
          out.push({ kind: 'stop', phone });
        else out.push({ kind: 'other', phone });
      }
    }
  }
  return out;
}

/** A plain text reply, allowed because the parent has just written to us. */
export async function sendWhatsAppText(
  env: WhatsAppEnv,
  fetcher: typeof fetch,
  phone: string,
  text: string
): Promise<boolean> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return false;
  const res = await fetcher(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: phone.replace(/^\+/, ''),
      type: 'text',
      text: { body: text }
    })
  }).catch(() => null);
  return res?.ok ?? false;
}

/**
 * A voice note (VO-d2c), allowed because the parent has just tapped *Listen*: the audio file on
 * our own domain, which Meta fetches (Ogg Opus, MP3 or M4A).
 */
export async function sendWhatsAppAudio(
  env: WhatsAppEnv,
  fetcher: typeof fetch,
  phone: string,
  link: string
): Promise<boolean> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return false;
  const res = await fetcher(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: phone.replace(/^\+/, ''),
      type: 'audio',
      audio: { link }
    })
  }).catch(() => null);
  return res?.ok ?? false;
}
