// The shop service (kit store spec §6, §9; ADR-0027). Served on our own hostname at /shop/, the
// only holder of the payment provider's keys. The database decides what an order costs and who may
// pay it; this service only starts the hosted checkout and records the provider's verified result.
//   POST /shop/checkout   {"reference"} with the adult's session: a checkout link for their own
//        card order that waits for payment.
//   POST /shop/webhook/<provider>: the provider's signed result; the order is paid only if the
//        amount matches.
//   POST /shop/webhook/<provider>/<organisation>: a host's own PayFast or Paystack account
//        (event builder EV-PAY-f2): checked with that host's keys, recorded only for its own orders.
//   POST /shop/tickets   event tickets (event builder EV-41, EV-42): a ticket order for an adult,
//        signed in or with a name and email address only; a checkout link when it is paid by card.
//   POST /shop/tickets/checkout {"reference","token"}: pay a ticket order still waiting by card.
//   POST /shop/tickets/waitlist: join a sold-out ticket type's waiting list.
//   POST /shop/services/checkout {"reference"} with the organiser's session: pay an event's
//        services by card (event builder EV-47).
//   POST /shop/accounts/link {"organisation","provider",…keys} with an admin's session: the host
//        links its own payment account (event builder EV-PAY-b); the keys are kept encrypted.
//   GET/POST /shop/test-pay: the test adapter's payment page (PAY_PROVIDER=test only; never live).
// Daily (scheduled): delivery addresses whose keep time is up are cleared.
// Hourly (scheduled): card refunds of event tickets waiting in the database go to the provider
//   (event builder EV-45); each answer is recorded, done or failed.
import { hostKey, KEY_VERSION, readHostKeys, sealKeys } from './host-keys';
import { HOST_PROVIDERS, hostProvider, type HostSealed } from './hosts';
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
  /**
   * Encrypts hosts' own provider keys (event builder EV-PAY-b): 32 random bytes in base64. Without
   * it, hosts can't link their accounts here.
   */
  HOST_KEYS_KEY?: string;
  /**
   * Set only on the drafts preview's copy (robots-for-all-shop-drafts, docs/deploy.md §14a): sent
   * to the database as the drafts marker (migrations 0292, 0293), so it sells sample events'
   * tickets, and it takes only the test provider.
   */
  DRAFTS_SITE_KEY?: string;
  /** "true" on a staging copy only: hosts' PayFast accounts use PayFast's sandbox (EV-PAY-f2). */
  PAYFAST_SANDBOX?: string;
  /** Our own address for links made without a request (refunds); robotsforall.org.za by default. */
  SITE_ORIGIN?: string;
}

export interface Deps {
  fetch: typeof fetch;
  newId?: () => string;
}

const REFERENCE = /^O-\d{4}-[A-Z0-9]{6}$/;
const TICKET_REFERENCE = /^T-\d{4}-[A-Z0-9]{6}$/;
const SERVICES_REFERENCE = /^S-\d{4}-[A-Z0-9]{6}$/;
const SALE_REFERENCE = /^M-\d{4}-[A-Z0-9]{6}$/;
const ORDER_TOKEN = /^[0-9a-f]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/;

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
  // The drafts preview's shop never takes real money, whatever else is set.
  if (env.DRAFTS_SITE_KEY && env.PAY_PROVIDER !== 'test') return null;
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
      'content-type': 'application/json',
      ...(env.DRAFTS_SITE_KEY ? { 'x-rfa-drafts': env.DRAFTS_SITE_KEY } : {})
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
  const ticket = await rpc<string | null>(env, deps, 'ticket_payment_result', {
    p_provider: pay.name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents
  });
  if (!ticket.ok) return reply(400, { error: ticket.message });
  if (ticket.body !== null) return reply(200, { status: ticket.body });
  const services = await rpc<string | null>(env, deps, 'event_services_payment_result', {
    p_provider: pay.name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents
  });
  if (!services.ok) return reply(400, { error: services.message });
  if (services.body !== null) return reply(200, { status: services.body });
  const sale = await rpc<string | null>(env, deps, 'sale_payment_result', {
    p_provider: pay.name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents
  });
  if (!sale.ok) return reply(400, { error: sale.message });
  if (sale.body !== null) return reply(200, { status: sale.body });
  const saved = await rpc<string>(env, deps, 'shop_payment_result', {
    p_provider: pay.name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents
  });
  if (!saved.ok) return reply(400, { error: saved.message });
  return reply(200, { status: saved.body });
}

// --- Hosts' own accounts (event builder EV-PAY-f2, EV-76, EV-77) -----------------------------

interface HostOrder extends HostSealed {
  email: string | null;
  item: string | null;
}

/** Card payments can start: our own provider, or hosts' keys can be opened. */
async function cardsOn(env: Env, deps: Deps) {
  return provider(env, deps) !== null || (await hostKey(env.HOST_KEYS_KEY)) !== null;
}

const origin = (env: Env, request?: Request) =>
  request ? new URL(request.url).origin : (env.SITE_ORIGIN ?? 'https://robotsforall.org.za');

/**
 * Who takes an order's payment: our configured provider for our own orders (and the test
 * provider's accounts), or the host's own PayFast or Paystack account, opened from its sealed
 * keys for this order only. A refusal as a reply.
 */
async function payerFor(
  env: Env,
  deps: Deps,
  site: string,
  reference: string,
  payee: { provider: string; account: string } | null
): Promise<{ pay: Provider; email?: string; itemName?: string } | Response> {
  if (!payee || !HOST_PROVIDERS.has(payee.provider)) {
    const pay = provider(env, deps);
    if (!pay) return reply(503, { error: 'card payments are not set up' });
    if (payee && payee.provider !== pay.name)
      return reply(409, { error: "the organiser's payment account is with another provider" });
    return { pay };
  }
  const host = await rpc<HostOrder | null>(env, deps, 'shop_order_host', {
    p_reference: reference
  });
  if (!host.ok) return reply(host.status, { error: host.message });
  const h = host.body;
  if (!h || h.provider !== payee.provider || h.account !== payee.account)
    return reply(503, { error: "the organiser's payment account is not ready" });
  const pay = await hostProvider(env, h, {
    origin: site,
    fetch: deps.fetch,
    newId: deps.newId ?? (() => crypto.randomUUID())
  });
  if (!pay) return reply(503, { error: "the organiser's payment account is not ready" });
  return { pay, ...(h.email ? { email: h.email } : {}), ...(h.item ? { itemName: h.item } : {}) };
}

/** Starts the provider's page; a refusal (too small, the provider not answering) as a reply. */
async function startPage(
  payer: { pay: Provider; email?: string; itemName?: string },
  order: { reference: string; amountCents: number; returnUrl: string; payee?: { account: string } }
) {
  try {
    return await payer.pay.createCheckout({
      ...order,
      ...(payer.email ? { email: payer.email } : {}),
      ...(payer.itemName ? { itemName: payer.itemName } : {})
    });
  } catch {
    return reply(502, { error: 'the payment page could not be started: try again' });
  }
}

/** A host's own provider tells us about a payment: believed only with that host's keys. */
async function hostWebhook(request: Request, env: Env, deps: Deps, name: string, org: string) {
  const keys = await rpc<HostSealed | null>(env, deps, 'shop_host_keys', { p_org: org });
  if (!keys.ok) return reply(400, { error: keys.message });
  if (!keys.body || keys.body.provider !== name) return reply(404);
  const pay = await hostProvider(env, keys.body, {
    origin: origin(env, request),
    fetch: deps.fetch,
    newId: deps.newId ?? (() => crypto.randomUUID())
  });
  if (!pay) return reply(404);
  let result;
  try {
    result = await pay.readWebhook(request);
  } catch {
    // The provider's own check didn't answer: it sends the notification again.
    return reply(502);
  }
  if (!result) return reply(400, { error: 'bad signature' });
  if (result.ignore) return reply(200, { status: 'ignored' });
  const saved = await rpc<string | null>(env, deps, 'shop_host_payment_result', {
    p_org: org,
    p_provider: name,
    p_provider_ref: result.sessionId,
    p_succeeded: result.succeeded,
    p_amount_cents: result.amountCents,
    p_payment_ref: result.paymentRef ?? null
  });
  if (!saved.ok) return reply(400, { error: saved.message });
  if (saved.body === null) return reply(404);
  return reply(200, { status: saved.body });
}

// --- Event tickets (event builder EV-39, EV-41, EV-42) ---------------------------------------

interface TicketOrder {
  reference: string;
  token: string;
  status: string;
  pay_method: string;
  total_cents: number;
  fee_cents: number;
  fee_by: string;
  payee: { provider: string; account: string } | null;
}

/** The buyer's details from the request, checked; null when something is missing or wrong. */
function ticketBuyer(v: Record<string, unknown> | null) {
  if (!v) return null;
  const type = typeof v.type === 'string' ? v.type : '';
  const seats = typeof v.seats === 'number' && Number.isInteger(v.seats) ? v.seats : 0;
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
  if (!UUID.test(type) || seats < 1 || seats > 500 || name.length < 2 || name.length > 80)
    return null;
  if (email && !EMAIL.test(email)) return null;
  // EV-41: adults only. A buyer without an account says they are 18 or older.
  if (v.adult !== true) return null;
  return { type, seats, name, email };
}

/** Starts the provider's checkout for a ticket order and records it pending: its page, or a refusal. */
async function ticketCheckout(
  env: Env,
  deps: Deps,
  site: string,
  o: TicketOrder
): Promise<{ url: string } | Response> {
  const payer = await payerFor(env, deps, site, o.reference, o.payee);
  if (payer instanceof Response) return payer;
  const page = await startPage(payer, {
    reference: o.reference,
    amountCents: o.total_cents,
    returnUrl: `/competitions/ticket/#${o.reference}`,
    // EV-72, EV-46: the whole payment lands in the host's own account; we never split it.
    ...(o.payee ? { payee: { account: o.payee.account } } : {})
  });
  if (page instanceof Response) return page;
  const started = await rpc<number>(env, deps, 'ticket_payment_start', {
    p_reference: o.reference,
    p_token: o.token,
    p_provider: payer.pay.name,
    p_provider_ref: page.sessionId
  });
  if (!started.ok) return reply(started.status, { error: started.message });
  if (started.body !== o.total_cents) return reply(409, { error: 'the order changed' });
  return { url: page.url };
}

/** A ticket order: free tickets at once; card orders get the provider's page; invoices wait. */
async function tickets(request: Request, env: Env, deps: Deps) {
  const v = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const buyer = ticketBuyer(v);
  const method = v?.method;
  if (!buyer || (method !== 'free' && method !== 'card' && method !== 'invoice'))
    return reply(400, { error: 'check the details' });
  const signedIn = request.headers.has('authorization');
  const who = signedIn ? await adult(request, env, deps) : null;
  if (signedIn && !who) return reply(401, { error: 'sign in again' });
  if (!who && !buyer.email) return reply(400, { error: 'give an email address' });
  if (method === 'card' && !(await cardsOn(env, deps)))
    return reply(503, { error: 'card payments are not set up' });
  const waitlist =
    typeof v?.waitlist === 'string' && UUID.test(v.waitlist) && typeof v.waitlist_token === 'string'
      ? { waitlist: v.waitlist, waitlist_token: v.waitlist_token }
      : {};
  const made = await rpc<TicketOrder>(env, deps, 'ticket_order_create', {
    p: {
      ...buyer,
      method,
      adult: true,
      sponsor: v?.sponsor === true,
      user: who?.id ?? null,
      ...waitlist
    }
  });
  if (!made.ok) return reply(made.status === 401 ? 400 : made.status, { error: made.message });
  const o = made.body;
  const out = {
    reference: o.reference,
    token: o.token,
    status: o.status,
    total_cents: o.total_cents
  };
  if (method === 'card' && o.status === 'awaiting_payment') {
    const page = await ticketCheckout(env, deps, origin(env, request), o);
    if (page instanceof Response) return page;
    return reply(200, { ...out, url: page.url });
  }
  return reply(200, out);
}

/** Pay a ticket order still waiting for a card payment (the buyer's link: reference and token). */
async function ticketRetry(request: Request, env: Env, deps: Deps) {
  if (!(await cardsOn(env, deps))) return reply(503, { error: 'card payments are not set up' });
  const v = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const reference = typeof v?.reference === 'string' ? v.reference.trim().toUpperCase() : '';
  const token = typeof v?.token === 'string' ? v.token : '';
  if (!TICKET_REFERENCE.test(reference) || !ORDER_TOKEN.test(token))
    return reply(400, { error: 'bad reference' });
  const found = await rpc<TicketOrder | null>(env, deps, 'ticket_order_pay_view', {
    p_reference: reference,
    p_token: token
  });
  if (!found.ok) return reply(found.status, { error: found.message });
  const o = found.body;
  if (!o) return reply(404, { error: 'order not found' });
  if (o.status !== 'awaiting_payment' || o.pay_method !== 'card')
    return reply(409, { error: 'this order is not waiting for a card payment' });
  const page = await ticketCheckout(env, deps, origin(env, request), o);
  if (page instanceof Response) return page;
  return reply(200, { url: page.url });
}

/** Join a sold-out ticket type's waiting list. */
async function waitlist(request: Request, env: Env, deps: Deps) {
  const v = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const buyer = ticketBuyer(v);
  if (!buyer) return reply(400, { error: 'check the details' });
  const signedIn = request.headers.has('authorization');
  const who = signedIn ? await adult(request, env, deps) : null;
  if (signedIn && !who) return reply(401, { error: 'sign in again' });
  if (!who && !buyer.email) return reply(400, { error: 'give an email address' });
  const joined = await rpc<{ id: string; token: string }>(env, deps, 'ticket_waitlist_join', {
    p: { ...buyer, adult: true, user: who?.id ?? null }
  });
  if (!joined.ok)
    return reply(joined.status === 401 ? 400 : joined.status, { error: joined.message });
  return reply(200, joined.body);
}

// --- Event services (event builder EV-47) ------------------------------------------------------

interface ServicesView {
  reference: string;
  competition: string;
  status: string;
  method: string;
  total_cents: number;
  /** Our invoice for an order by invoice (EV-79, migration 0489), if any. */
  invoice?: string | null;
  /** May it be paid by card now: an order by card, or one by invoice whose invoice is open. */
  card_ok?: boolean;
}

/** The organiser pays an event's services by card: the provider's page for an order waiting. */
async function servicesCheckout(request: Request, env: Env, deps: Deps) {
  const pay = provider(env, deps);
  if (!pay) return reply(503, { error: 'card payments are not set up' });
  const who = await adult(request, env, deps);
  if (!who) return reply(401, { error: 'sign in' });
  const v = (await request.json().catch(() => null)) as { reference?: unknown } | null;
  const reference = typeof v?.reference === 'string' ? v.reference.trim().toUpperCase() : '';
  if (!SERVICES_REFERENCE.test(reference)) return reply(400, { error: 'bad reference' });
  // The database shows the order only to the adult who placed it or an admin of its organisation.
  const view = await rpc<ServicesView | null>(env, deps, 'event_services_pay_view', {
    p_reference: reference,
    p_adult: who.id
  });
  if (!view.ok) return reply(view.status, { error: view.message });
  const o = view.body;
  if (!o) return reply(404, { error: 'order not found' });
  // An order by card, or (EV-PAY-d3) one by invoice paid through our payment link while its
  // invoice is open; the database checks again when the checkout starts.
  const payable =
    o.status === 'awaiting_payment' &&
    (o.method === 'card' || (o.method === 'invoice' && o.card_ok === true));
  if (!payable) return reply(409, { error: 'this order is not waiting for a card payment' });
  const page = await pay.createCheckout({
    reference,
    amountCents: o.total_cents,
    returnUrl: backTo(reference)
  });
  const started = await rpc<number>(env, deps, 'event_services_payment_start', {
    p_reference: reference,
    p_adult: who.id,
    p_provider: pay.name,
    p_provider_ref: page.sessionId
  });
  if (!started.ok) return reply(started.status, { error: started.message });
  if (started.body !== o.total_cents) return reply(409, { error: 'the order changed' });
  return reply(200, { url: page.url });
}

// --- Event merchandise and donations (event builder EV-58, EV-42; migration 0302) ------------

interface SaleView {
  reference: string;
  status: string;
  total_cents: number;
  expired: boolean;
  payee: { provider: string; account: string } | null;
}

/** A signed-in adult pays an event order (merchandise, a donation) by card. */
async function salesCheckout(request: Request, env: Env, deps: Deps) {
  if (!(await cardsOn(env, deps))) return reply(503, { error: 'card payments are not set up' });
  const who = await adult(request, env, deps);
  if (!who) return reply(401, { error: 'sign in' });
  const v = (await request.json().catch(() => null)) as { reference?: unknown } | null;
  const reference = typeof v?.reference === 'string' ? v.reference.trim().toUpperCase() : '';
  if (!SALE_REFERENCE.test(reference)) return reply(400, { error: 'bad reference' });
  // The database shows the order only to the adult who placed it.
  const view = await rpc<SaleView | null>(env, deps, 'sale_pay_view', {
    p_reference: reference,
    p_adult: who.id
  });
  if (!view.ok) return reply(view.status, { error: view.message });
  const o = view.body;
  if (!o) return reply(404, { error: 'order not found' });
  if (o.status !== 'awaiting_payment' || o.expired)
    return reply(409, { error: 'this order is not waiting for payment' });
  const payer = await payerFor(env, deps, origin(env, request), reference, o.payee);
  if (payer instanceof Response) return payer;
  const page = await startPage(payer, {
    reference,
    amountCents: o.total_cents,
    returnUrl: backTo(reference),
    ...(o.payee ? { payee: { account: o.payee.account } } : {})
  });
  if (page instanceof Response) return page;
  const started = await rpc<number>(env, deps, 'sale_payment_start', {
    p_reference: reference,
    p_adult: who.id,
    p_provider: payer.pay.name,
    p_provider_ref: page.sessionId
  });
  if (!started.ok) return reply(started.status, { error: started.message });
  if (started.body !== o.total_cents) return reply(409, { error: 'the order changed' });
  return reply(200, { url: page.url });
}

/** Our own page an order's buyer comes back to (the ticket page keeps the order's link itself). */
const backTo = (reference: string) =>
  TICKET_REFERENCE.test(reference)
    ? `/competitions/ticket/#${reference}`
    : SERVICES_REFERENCE.test(reference)
      ? `/competitions/services/#${reference}`
      : SALE_REFERENCE.test(reference)
        ? `/competitions/sales/#${reference}`
        : `/store/order/#${reference}`;

/**
 * A host links its own payment account (event builder EV-PAY-b, EV-72, EV-77): an admin of a
 * verified event organiser or foundation sends the provider's keys here, never to the database.
 * They are checked, encrypted and stored; the database checks who may link and which provider.
 */
async function linkAccount(request: Request, env: Env, deps: Deps) {
  const key = await hostKey(env.HOST_KEYS_KEY);
  if (!key) return reply(503, { error: 'linking accounts is not set up' });
  const who = await adult(request, env, deps);
  if (!who) return reply(401, { error: 'sign in' });
  const v = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!v || typeof v !== 'object') return reply(400, { error: 'bad request' });
  const org = typeof v.organisation === 'string' ? v.organisation : '';
  if (!UUID.test(org)) return reply(400, { error: 'bad organisation' });
  // The test provider only where it is the one configured (the drafts preview, tests).
  const keys = readHostKeys(v, provider(env, deps)?.name === 'test');
  if ('error' in keys) return reply(400, { error: keys.error });
  const sealed = await sealKeys(key, org, keys.provider, keys.secrets);
  const saved = await rpc<null>(env, deps, 'shop_link_host_account', {
    p_user: who.id,
    p_org: org,
    p_provider: keys.provider,
    p_account: keys.account,
    p_ciphertext: sealed.ciphertext,
    p_iv: sealed.iv,
    p_key_version: KEY_VERSION
  });
  if (!saved.ok) return reply(saved.status, { error: saved.message });
  return reply(200, { linked: true, provider: keys.provider });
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
  if (
    !(
      REFERENCE.test(r) ||
      TICKET_REFERENCE.test(r) ||
      SERVICES_REFERENCE.test(r) ||
      SALE_REFERENCE.test(r)
    ) ||
    !/^\d{1,9}$/.test(a) ||
    !/^test_[\w-]{8,64}$/.test(s)
  )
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
      headers: { location: backTo(r), ...headers }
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
  if (path === '/shop/tickets' && request.method === 'POST') return tickets(request, env, deps);
  if (path === '/shop/tickets/checkout' && request.method === 'POST')
    return ticketRetry(request, env, deps);
  if (path === '/shop/tickets/waitlist' && request.method === 'POST')
    return waitlist(request, env, deps);
  if (path === '/shop/services/checkout' && request.method === 'POST')
    return servicesCheckout(request, env, deps);
  if (path === '/shop/sales/checkout' && request.method === 'POST')
    return salesCheckout(request, env, deps);
  if (path === '/shop/accounts/link' && request.method === 'POST')
    return linkAccount(request, env, deps);
  const hook = /^\/shop\/webhook\/([a-z]{2,20})$/.exec(path);
  if (hook && request.method === 'POST') return webhook(request, env, deps, hook[1] ?? '');
  const hostHook =
    /^\/shop\/webhook\/(payfast|paystack)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(
      path
    );
  if (hostHook && request.method === 'POST')
    return hostWebhook(request, env, deps, hostHook[1] ?? '', hostHook[2] ?? '');
  if (path === '/shop/test-pay' && (request.method === 'GET' || request.method === 'POST'))
    return testPay(request, env, deps);
  return reply(404);
}

/** Daily: clears delivery addresses whose keep time is up. */
export async function clearAddresses(env: Env, deps: Deps) {
  return rpc<number>(env, deps, 'shop_clear_old_addresses', {});
}

interface RefundDue {
  id: string;
  reference: string;
  amount_cents: number;
  provider: string;
  payment_ref: string;
  /** The host whose own account took the payment; null for Robots For All's. */
  payee: string | null;
}

/**
 * Hourly: card refunds of event tickets waiting in the database go to the provider that took the
 * payment, and each answer is recorded. A refund stays waiting while that provider isn't the one
 * configured (or none is). Returns how many were done, failed and left waiting.
 */
export async function refundTickets(env: Env, deps: Deps) {
  const out = { done: 0, failed: 0, waiting: 0 };
  const ours = provider(env, deps);
  const due = await rpc<RefundDue[]>(env, deps, 'ticket_refunds_due', {});
  if (!due.ok) return { ok: false as const, message: due.message };
  // EV-PAY-f2: a host's refund goes back through that host's own account, opened once per run.
  const hosts = new Map<string, Provider | null>();
  const hostFor = async (org: string) => {
    if (!hosts.has(org)) {
      const keys = await rpc<HostSealed | null>(env, deps, 'shop_host_keys', { p_org: org });
      hosts.set(
        org,
        keys.ok && keys.body
          ? await hostProvider(env, keys.body, {
              origin: origin(env),
              fetch: deps.fetch,
              newId: deps.newId ?? (() => crypto.randomUUID())
            })
          : null
      );
    }
    return hosts.get(org) ?? null;
  };
  for (const r of due.body) {
    const pay =
      r.payee && UUID.test(r.payee) && HOST_PROVIDERS.has(r.provider)
        ? await hostFor(r.payee)
        : ours;
    if (!pay || pay.name !== r.provider || !UUID.test(r.id) || !(r.amount_cents > 0)) {
      out.waiting++;
      continue;
    }
    let result: { ok: boolean; ref: string };
    try {
      result = await pay.refund({
        paymentRef: r.payment_ref,
        amountCents: r.amount_cents,
        refundId: r.id
      });
    } catch {
      // The provider didn't answer: try again next hour.
      out.waiting++;
      continue;
    }
    const saved = await rpc<null>(env, deps, 'ticket_refund_result', {
      p_refund: r.id,
      p_ok: result.ok,
      p_provider_ref: result.ref
    });
    if (!saved.ok) out.waiting++;
    else if (result.ok) out.done++;
    else out.failed++;
  }
  return { ok: true as const, ...out };
}
