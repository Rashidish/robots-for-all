// The shop service (kit store spec §6, §9; ADR-0027). Served on our own hostname at /shop/, the
// only holder of the payment provider's keys. The database decides what an order costs and who may
// pay it; this service only starts the hosted checkout and records the provider's verified result.
//   POST /shop/checkout   {"reference"} with the adult's session: a checkout link for their own
//        card order that waits for payment.
//   POST /shop/webhook/<provider>: the provider's signed result; the order is paid only if the
//        amount matches.
//   GET/POST /shop/test-pay: the test adapter's payment page (PAY_PROVIDER=test only; never live).
// Daily (scheduled): delivery addresses whose keep time is up are cleared.
import { hmac, type Provider, same, TEST_SIGNATURE, testProvider } from './providers';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  /** Which provider takes card payments: "test" or, later, a real provider's name. */
  PAY_PROVIDER?: string;
  /** Signs the test adapter's pages and webhooks (test only). */
  TEST_WEBHOOK_SECRET?: string;
  BY_ADDRESS?: RateLimiter;
}

export interface Deps {
  fetch: typeof fetch;
  newId?: () => string;
}

const REFERENCE = /^O-\d{4}-[A-Z0-9]{6}$/;

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer'
};
const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });

/** The configured provider, or null when card payments are not set up. */
export function provider(env: Env, deps: Deps): Provider | null {
  if (
    env.PAY_PROVIDER === 'test' &&
    env.TEST_WEBHOOK_SECRET &&
    env.TEST_WEBHOOK_SECRET.length >= 32
  )
    return testProvider(env.TEST_WEBHOOK_SECRET, deps.newId ?? (() => crypto.randomUUID()));
  return null;
}

async function rpc<T>(
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>,
  asUser?: string
) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: asUser ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${asUser ?? env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    const status = res.status === 401 ? 401 : res.status === 403 ? 403 : 400;
    return { ok: false as const, status, message };
  }
  return { ok: true as const, body: body as T };
}

/** The signed-in adult (Supabase accepts the token); null for anyone else, learners included. */
async function adult(request: Request, env: Env, deps: Deps) {
  const auth = request.headers.get('authorization') ?? '';
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(auth)?.[1];
  if (!token) return null;
  const res = await deps.fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string };
  if (!user.id) return null;
  return { id: user.id, token };
}

interface OrderView {
  reference: string;
  status: string;
  pay_method: string;
  total_cents: number;
}

async function checkout(request: Request, env: Env, deps: Deps) {
  const pay = provider(env, deps);
  if (!pay) return reply(503, { error: 'card payments are not set up' });
  const who = await adult(request, env, deps);
  if (!who) return reply(401, { error: 'sign in' });
  const v = (await request.json().catch(() => null)) as { reference?: unknown } | null;
  const reference = typeof v?.reference === 'string' ? v.reference.trim().toUpperCase() : '';
  if (!REFERENCE.test(reference)) return reply(400, { error: 'bad reference' });
  // As the adult: the database shows the order only to the adult who placed it.
  const view = await rpc<OrderView | null>(
    env,
    deps,
    'order_view',
    { p_reference: reference },
    who.token
  );
  if (!view.ok) return reply(view.status, { error: view.message });
  const order = view.body;
  if (!order) return reply(404, { error: 'order not found' });
  if (order.status !== 'awaiting_payment' || order.pay_method !== 'card')
    return reply(409, { error: 'this order is not waiting for a card payment' });
  const page = await pay.createCheckout({
    reference,
    amountCents: order.total_cents,
    returnUrl: `/store/order/#${reference}`
  });
  // As the service: record the pending payment; the database checks owner, status and switch again.
  const started = await rpc<number>(env, deps, 'shop_payment_start', {
    p_reference: reference,
    p_adult: who.id,
    p_provider: pay.name,
    p_provider_ref: page.sessionId
  });
  if (!started.ok) return reply(started.status, { error: started.message });
  if (started.body !== order.total_cents) return reply(409, { error: 'the order changed' });
  return reply(200, { url: page.url });
}

/** Records a verified webhook. Exported for the test page, which signs its own webhook. */
export async function webhook(request: Request, env: Env, deps: Deps, name: string) {
  const pay = provider(env, deps);
  if (!pay || pay.name !== name) return reply(404);
  const result = await pay.readWebhook(request);
  if (!result) return reply(400, { error: 'bad signature' });
  const saved = await rpc<string>(env, deps, 'shop_payment_result', {
    p_provider: pay.name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents
  });
  if (!saved.ok) return reply(400, { error: saved.message });
  return reply(200, { status: saved.body });
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The test adapter's payment page: plain HTML, no scripts, two buttons. */
async function testPay(request: Request, env: Env, deps: Deps) {
  const pay = provider(env, deps);
  const secret = env.TEST_WEBHOOK_SECRET;
  if (!pay || pay.name !== 'test' || !secret) return reply(404);
  const url = new URL(request.url);
  const form =
    request.method === 'POST' ? new URLSearchParams(await request.text()) : url.searchParams;
  const s = form.get('s') ?? '';
  const r = form.get('r') ?? '';
  const a = form.get('a') ?? '';
  const sig = form.get('sig') ?? '';
  if (!REFERENCE.test(r) || !/^\d{1,9}$/.test(a) || !/^test_[\w-]{8,64}$/.test(s))
    return reply(400, { error: 'bad page' });
  if (!same(sig, await hmac(secret, `page|${s}|${r}|${a}`)))
    return reply(400, { error: 'bad page' });
  if (request.method === 'POST') {
    const result = form.get('result');
    if (result !== 'pay' && result !== 'fail') return reply(400, { error: 'bad page' });
    const body = JSON.stringify({
      session: s,
      succeeded: result === 'pay',
      amount_cents: Number(a)
    });
    const hook = new Request(`${url.origin}/shop/webhook/test`, {
      method: 'POST',
      headers: { [TEST_SIGNATURE]: await hmac(secret, `hook|${body}`) },
      body
    });
    const done = await webhook(hook, env, deps, 'test');
    if (!done.ok) return done;
    return new Response(null, {
      status: 303,
      headers: { location: `/store/order/#${r}`, ...headers }
    });
  }
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escape(value)}">`;
  const fields = hidden('s', s) + hidden('r', r) + hidden('a', a) + hidden('sig', sig);
  const rand = (Number(a) / 100).toFixed(2);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test payment</title></head><body><main><h1>Test payment</h1><p>Order ${escape(r)}: R ${rand}. No money moves.</p><form method="post" action="/shop/test-pay">${fields}<button name="result" value="pay">Pay</button> <button name="result" value="fail">Fail</button></form></main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; form-action 'self'",
      ...headers
    }
  });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: address })).success)
    return reply(429, { error: 'slow down' });
  if (path === '/shop/checkout' && request.method === 'POST') return checkout(request, env, deps);
  const hook = /^\/shop\/webhook\/([a-z]{2,20})$/.exec(path);
  if (hook && request.method === 'POST') return webhook(request, env, deps, hook[1] ?? '');
  if (path === '/shop/test-pay' && (request.method === 'GET' || request.method === 'POST'))
    return testPay(request, env, deps);
  return reply(404);
}

/** Daily: clears delivery addresses whose keep time is up. */
export async function clearAddresses(env: Env, deps: Deps) {
  return rpc<number>(env, deps, 'shop_clear_old_addresses', {});
}
