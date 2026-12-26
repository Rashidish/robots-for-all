// The shop service (kit store KS-b1, ADR-0027): checkouts only for the adult's own card order,
// webhooks only with a good signature, the test page only in test mode.
import { describe, expect, it } from 'vitest';
import { clearAddresses, type Env, handle, provider, refundTickets } from './handler';
import { hmac, TEST_SIGNATURE } from './providers';

const SECRET = 's'.repeat(40);
const REF = 'O-2026-ABC234';
const TOKEN = 'aaa.bbb.ccc';
const ID = '11111111-1111-4111-8111-111111111111';

const env = (over: Partial<Env> = {}): Env => ({
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  PAY_PROVIDER: 'test',
  TEST_WEBHOOK_SECRET: SECRET,
  ...over
});

type Answer = { status?: number; body: unknown };

/** A database stand-in: records the calls, answers by function name. */
function db(answers: Record<string, Answer>) {
  const calls: {
    fn: string;
    args: Record<string, unknown>;
    auth: string;
    drafts: string | null;
  }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    if (url.endsWith('/auth/v1/user'))
      return auth === `Bearer ${TOKEN}`
        ? Response.json({ id: 'adult-1' })
        : new Response('{}', { status: 401 });
    const fn = url.split('/rpc/')[1] ?? '';
    const args = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ fn, args, auth, drafts: new Headers(init?.headers).get('x-rfa-drafts') });
    const a = answers[fn] ?? { body: null };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as typeof fetch;
  return { calls, deps: { fetch: f, newId: () => ID } };
}

const order = {
  reference: REF,
  status: 'awaiting_payment',
  pay_method: 'card',
  total_cents: 45000
};

const post = (path: string, body: unknown, auth = true) =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: auth ? { authorization: `Bearer ${TOKEN}` } : {},
    body: JSON.stringify(body)
  });

describe('checkout', () => {
  it('starts a test checkout for the adult’s own card order and records it pending', async () => {
    const { calls, deps } = db({
      order_view: { body: order },
      shop_payment_start: { body: 45000 }
    });
    const res = await handle(post('/shop/checkout', { reference: REF }), env(), deps);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^\/shop\/test-pay\?/);
    expect(calls[0]).toMatchObject({ fn: 'order_view', auth: `Bearer ${TOKEN}` });
    expect(calls[1]).toMatchObject({
      fn: 'shop_payment_start',
      auth: 'Bearer service',
      args: {
        p_reference: REF,
        p_adult: 'adult-1',
        p_provider: 'test',
        p_provider_ref: `test_${ID}`
      }
    });
  });

  it('refuses without a sign-in, a bad reference, or someone else’s or a paid order', async () => {
    const { deps } = db({ order_view: { body: null } });
    expect(
      (await handle(post('/shop/checkout', { reference: REF }, false), env(), deps)).status
    ).toBe(401);
    expect((await handle(post('/shop/checkout', { reference: 'nope' }), env(), deps)).status).toBe(
      400
    );
    expect((await handle(post('/shop/checkout', { reference: REF }), env(), deps)).status).toBe(
      404
    );
    const paid = db({ order_view: { body: { ...order, status: 'paid' } } });
    expect(
      (await handle(post('/shop/checkout', { reference: REF }), env(), paid.deps)).status
    ).toBe(409);
    const eft = db({ order_view: { body: { ...order, pay_method: 'eft' } } });
    expect((await handle(post('/shop/checkout', { reference: REF }), env(), eft.deps)).status).toBe(
      409
    );
  });

  it('says card payments are not set up without a provider', async () => {
    const { deps } = db({});
    const res = await handle(
      post('/shop/checkout', { reference: REF }),
      env({ PAY_PROVIDER: '' }),
      deps
    );
    expect(res.status).toBe(503);
    expect(provider(env({ TEST_WEBHOOK_SECRET: 'short' }), deps)).toBeNull();
  });
});

describe('webhook', () => {
  const hook = async (body: string, sig?: string) =>
    new Request('https://robotsforall.org.za/shop/webhook/test', {
      method: 'POST',
      headers: { [TEST_SIGNATURE]: sig ?? (await hmac(SECRET, `hook|${body}`)) },
      body
    });
  const body = JSON.stringify({ session: `test_${ID}`, succeeded: true, amount_cents: 45000 });

  it('records a signed result', async () => {
    const { calls, deps } = db({ shop_payment_result: { body: 'paid' } });
    const res = await handle(await hook(body), env(), deps);
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.fn)).toEqual([
      'ticket_payment_result',
      'event_services_payment_result',
      'sale_payment_result',
      'shop_payment_result'
    ]);
    expect(calls[3]).toMatchObject({
      fn: 'shop_payment_result',
      auth: 'Bearer service',
      args: {
        p_provider: 'test',
        p_provider_ref: `test_${ID}`,
        p_succeeded: true,
        p_amount_cents: 45000
      }
    });
  });

  it('refuses a bad signature and an unknown provider', async () => {
    const { calls, deps } = db({});
    expect((await handle(await hook(body, 'f'.repeat(64)), env(), deps)).status).toBe(400);
    const other = new Request('https://robotsforall.org.za/shop/webhook/other', {
      method: 'POST',
      body
    });
    expect((await handle(other, env(), deps)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});

describe('test payment page', () => {
  const page = async (deps: ReturnType<typeof db>['deps']) => {
    const start = db({ order_view: { body: order }, shop_payment_start: { body: 45000 } });
    const res = await handle(post('/shop/checkout', { reference: REF }), env(), start.deps);
    const { url } = (await res.json()) as { url: string };
    return { url, deps };
  };

  it('shows Pay and Fail, and Pay records a signed success then returns to the order', async () => {
    const { calls, deps } = db({ shop_payment_result: { body: 'paid' } });
    const { url } = await page(deps);
    const get = await handle(new Request(`https://robotsforall.org.za${url}`), env(), deps);
    expect(get.status).toBe(200);
    const html = await get.text();
    expect(html).toContain('value="pay"');
    expect(html).not.toContain('<script');
    const form = new URLSearchParams(new URL(`https://x${url}`).searchParams);
    form.set('result', 'pay');
    const res = await handle(
      new Request('https://robotsforall.org.za/shop/test-pay', {
        method: 'POST',
        body: form.toString()
      }),
      env(),
      deps
    );
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`/store/order/#${REF}`);
    expect(calls[3]).toMatchObject({
      fn: 'shop_payment_result',
      args: { p_succeeded: true, p_amount_cents: 45000 }
    });
  });

  it('refuses a changed amount and is gone outside test mode', async () => {
    const { deps } = db({});
    const { url } = await page(deps);
    const changed = url.replace('a=45000', 'a=1');
    expect(
      (await handle(new Request(`https://robotsforall.org.za${changed}`), env(), deps)).status
    ).toBe(400);
    const live = env({ PAY_PROVIDER: 'payfast' });
    expect(
      (await handle(new Request(`https://robotsforall.org.za${url}`), live, deps)).status
    ).toBe(404);
  });
});

describe('event tickets', () => {
  const TYPE = '22222222-2222-4222-8222-222222222222';
  const TREF = 'T-2026-ABC234';
  const TTOKEN = 'a'.repeat(32);
  const ticketOrder = {
    reference: TREF,
    token: TTOKEN,
    status: 'awaiting_payment',
    pay_method: 'card',
    total_cents: 17000,
    fee_cents: 1000,
    fee_by: 'ours',
    payee: null
  };
  const buy = { type: TYPE, seats: 2, name: 'Sam Buyer', email: 'Sam@Example.org', adult: true };

  it('a free order signed out: name and email only, no checkout', async () => {
    const { calls, deps } = db({
      ticket_order_create: { body: { ...ticketOrder, status: 'paid', total_cents: 0 } }
    });
    const res = await handle(post('/shop/tickets', { ...buy, method: 'free' }, false), env(), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      reference: TREF,
      token: TTOKEN,
      status: 'paid',
      total_cents: 0
    });
    expect(calls[0]).toMatchObject({
      fn: 'ticket_order_create',
      auth: 'Bearer service',
      args: { p: { email: 'sam@example.org', user: null, method: 'free', adult: true } }
    });
  });

  it('the drafts copy sends the drafts marker and takes only the test provider', async () => {
    const KEY = 'k'.repeat(40);
    const { calls, deps } = db({
      ticket_order_create: { body: ticketOrder },
      ticket_payment_start: { body: 17000 }
    });
    const res = await handle(
      post('/shop/tickets', { ...buy, method: 'card' }),
      env({ DRAFTS_SITE_KEY: KEY }),
      deps
    );
    expect(res.status).toBe(200);
    expect(calls.map((c) => [c.fn, c.drafts])).toEqual([
      ['ticket_order_create', KEY],
      ['ticket_payment_start', KEY]
    ]);
    // The live shop sends no marker.
    const live = db({ ticket_order_create: { body: ticketOrder } });
    await handle(post('/shop/tickets', { ...buy, method: 'free' }), env(), live.deps);
    expect(live.calls[0]?.drafts).toBeNull();
    // Any provider but the test one is refused on the drafts copy.
    expect(provider(env({ DRAFTS_SITE_KEY: KEY, PAY_PROVIDER: 'realpay' }), deps)).toBeNull();
    expect(provider(env({ DRAFTS_SITE_KEY: KEY }), deps)?.name).toBe('test');
  });

  it('a card order gets the provider page, recorded pending against the order’s link', async () => {
    const { calls, deps } = db({
      ticket_order_create: { body: ticketOrder },
      ticket_payment_start: { body: 17000 }
    });
    const res = await handle(post('/shop/tickets', { ...buy, method: 'card' }), env(), deps);
    expect(res.status).toBe(200);
    const out = (await res.json()) as { url: string };
    expect(out.url).toMatch(/^\/shop\/test-pay\?/);
    expect(calls[0]).toMatchObject({ fn: 'ticket_order_create', args: { p: { user: 'adult-1' } } });
    expect(calls[1]).toMatchObject({
      fn: 'ticket_payment_start',
      args: { p_reference: TREF, p_token: TTOKEN, p_provider: 'test' }
    });
  });

  it('refuses children, missing details, a bad sign-in and a payee at another provider', async () => {
    const { calls, deps } = db({});
    const bad = [
      { ...buy, adult: false, method: 'free' },
      { ...buy, email: '', method: 'free' },
      { ...buy, seats: 0, method: 'free' },
      { ...buy, method: 'cash' }
    ];
    for (const b of bad)
      expect((await handle(post('/shop/tickets', b, false), env(), deps)).status).toBe(400);
    const wrong = new Request('https://robotsforall.org.za/shop/tickets', {
      method: 'POST',
      headers: { authorization: 'Bearer x.y.z' },
      body: JSON.stringify({ ...buy, method: 'free' })
    });
    expect((await handle(wrong, env(), deps)).status).toBe(401);
    expect(calls).toHaveLength(0);
    const other = db({
      ticket_order_create: {
        body: { ...ticketOrder, payee: { provider: 'other', account: 'acct_1' } }
      }
    });
    expect(
      (await handle(post('/shop/tickets', { ...buy, method: 'card' }), env(), other.deps)).status
    ).toBe(409);
  });

  it('pays again from the link; the test page returns to the ticket page; webhooks try tickets first', async () => {
    const { deps } = db({
      ticket_order_pay_view: { body: ticketOrder },
      ticket_payment_start: { body: 17000 },
      ticket_payment_result: { body: 'paid' }
    });
    const res = await handle(
      post('/shop/tickets/checkout', { reference: TREF, token: TTOKEN }, false),
      env(),
      deps
    );
    const { url } = (await res.json()) as { url: string };
    const form = new URLSearchParams(new URL(`https://x${url}`).searchParams);
    form.set('result', 'pay');
    const back = await handle(
      new Request('https://robotsforall.org.za/shop/test-pay', {
        method: 'POST',
        body: form.toString()
      }),
      env(),
      deps
    );
    expect(back.status).toBe(303);
    expect(back.headers.get('location')).toBe(`/competitions/ticket/#${TREF}`);
    expect(
      (await handle(post('/shop/tickets/checkout', { reference: TREF, token: 'x' }), env(), deps))
        .status
    ).toBe(400);
  });

  it('joins the waiting list', async () => {
    const { calls, deps } = db({ ticket_waitlist_join: { body: { id: ID, token: TTOKEN } } });
    const res = await handle(post('/shop/tickets/waitlist', buy, false), env(), deps);
    expect(res.status).toBe(200);
    expect(calls[0]).toMatchObject({ fn: 'ticket_waitlist_join', args: { p: { seats: 2 } } });
  });
});

describe('daily clean-up', () => {
  it('asks the database to clear old addresses', async () => {
    const { calls, deps } = db({ shop_clear_old_addresses: { body: 3 } });
    const out = await clearAddresses(env(), deps);
    expect(out).toEqual({ ok: true, body: 3 });
    expect(calls[0]?.fn).toBe('shop_clear_old_addresses');
  });
});

describe('ticket refunds', () => {
  const due = (over: Record<string, unknown> = {}) => ({
    id: ID,
    reference: 'T-2026-ABC234',
    amount_cents: 1000,
    provider: 'test',
    payment_ref: 'test_pay00001',
    ...over
  });

  it('sends each waiting card refund to the provider and records its answer', async () => {
    const { calls, deps } = db({
      ticket_refunds_due: { body: [due(), due({ payment_ref: 'test_pay_fail' })] }
    });
    const out = await refundTickets(env(), deps);
    expect(out).toEqual({ ok: true, done: 1, failed: 1, waiting: 0 });
    const results = calls.filter((c) => c.fn === 'ticket_refund_result');
    expect(results.map((c) => c.args)).toEqual([
      { p_refund: ID, p_ok: true, p_provider_ref: 'test_refund_11111111' },
      { p_refund: ID, p_ok: false, p_provider_ref: 'test_refund_11111111' }
    ]);
    // Only with the service key.
    expect(calls.every((c) => c.auth === 'Bearer service')).toBe(true);
  });

  it('leaves refunds waiting for another provider, or with none set up', async () => {
    const { calls, deps } = db({
      ticket_refunds_due: { body: [due({ provider: 'other' }), due()] }
    });
    expect(await refundTickets(env(), deps)).toEqual({ ok: true, done: 1, failed: 0, waiting: 1 });
    const none = db({ ticket_refunds_due: { body: [due()] } });
    expect(await refundTickets(env({ PAY_PROVIDER: 'none' }), none.deps)).toEqual({
      ok: true,
      done: 0,
      failed: 0,
      waiting: 1
    });
    expect(none.calls.map((c) => c.fn)).toEqual(['ticket_refunds_due']);
    expect(calls.filter((c) => c.fn === 'ticket_refund_result')).toHaveLength(1);
  });

  it('stops when the database refuses', async () => {
    const { deps } = db({ ticket_refunds_due: { status: 403, body: { message: 'denied' } } });
    expect(await refundTickets(env(), deps)).toEqual({ ok: false, message: 'denied' });
  });
});

describe('event services (EV-47)', () => {
  const SREF = 'S-2026-ABC234';
  const view = {
    reference: SREF,
    competition: ID,
    status: 'awaiting_payment',
    method: 'card',
    total_cents: 8100
  };

  it('starts a checkout for the organiser and comes back to the services page', async () => {
    const { calls, deps } = db({
      event_services_pay_view: { body: view },
      event_services_payment_start: { body: 8100 },
      event_services_payment_result: { body: 'paid' }
    });
    const res = await handle(post('/shop/services/checkout', { reference: SREF }), env(), deps);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(calls[0]).toMatchObject({
      fn: 'event_services_pay_view',
      auth: 'Bearer service',
      args: { p_reference: SREF, p_adult: 'adult-1' }
    });
    expect(calls[1]).toMatchObject({
      fn: 'event_services_payment_start',
      args: { p_reference: SREF, p_adult: 'adult-1', p_provider: 'test' }
    });
    const form = new URLSearchParams(new URL(`https://x${url}`).searchParams);
    form.set('result', 'pay');
    const back = await handle(
      new Request('https://robotsforall.org.za/shop/test-pay', {
        method: 'POST',
        body: form.toString()
      }),
      env(),
      deps
    );
    expect(back.status).toBe(303);
    expect(back.headers.get('location')).toBe(`/competitions/services/#${SREF}`);
    expect(calls.map((c) => c.fn)).not.toContain('shop_payment_result');
  });

  it('pays an open invoice by card through our payment link (EV-PAY-d3)', async () => {
    const inv = { ...view, method: 'invoice', invoice: 'INV-2026-ABC234', card_ok: true };
    const { calls, deps } = db({
      event_services_pay_view: { body: inv },
      event_services_payment_start: { body: 8100 }
    });
    const res = await handle(post('/shop/services/checkout', { reference: SREF }), env(), deps);
    expect(res.status).toBe(200);
    expect(calls[1]).toMatchObject({ fn: 'event_services_payment_start' });
  });

  it('refuses without a sign-in, a bad reference, someone else’s or a closed invoice', async () => {
    const none = db({ event_services_pay_view: { body: null } });
    const call = (body: unknown, deps = none.deps, auth = true) =>
      handle(post('/shop/services/checkout', body, auth), env(), deps);
    expect((await call({ reference: SREF }, none.deps, false)).status).toBe(401);
    expect((await call({ reference: 'T-2026-ABC234' })).status).toBe(400);
    expect((await call({ reference: SREF })).status).toBe(404);
    const invoice = db({ event_services_pay_view: { body: { ...view, method: 'invoice' } } });
    expect((await call({ reference: SREF }, invoice.deps)).status).toBe(409);
    const closed = db({
      event_services_pay_view: { body: { ...view, method: 'invoice', card_ok: false } }
    });
    expect((await call({ reference: SREF }, closed.deps)).status).toBe(409);
    const changed = db({
      event_services_pay_view: { body: view },
      event_services_payment_start: { body: 9000 }
    });
    expect((await call({ reference: SREF }, changed.deps)).status).toBe(409);
  });
});

describe('event merchandise and donations (EV-58)', () => {
  const MREF = 'M-2026-ABC234';
  const view = {
    reference: MREF,
    status: 'awaiting_payment',
    total_cents: 29000,
    expired: false,
    payee: null
  };

  it('starts a checkout for the buyer, records the webhook and comes back to the sales page', async () => {
    const { calls, deps } = db({
      sale_pay_view: { body: view },
      sale_payment_start: { body: 29000 },
      sale_payment_result: { body: 'paid' }
    });
    const res = await handle(post('/shop/sales/checkout', { reference: MREF }), env(), deps);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(calls[0]).toMatchObject({
      fn: 'sale_pay_view',
      auth: 'Bearer service',
      args: { p_reference: MREF, p_adult: 'adult-1' }
    });
    expect(calls[1]).toMatchObject({
      fn: 'sale_payment_start',
      args: { p_reference: MREF, p_adult: 'adult-1', p_provider: 'test' }
    });
    const form = new URLSearchParams(new URL(`https://x${url}`).searchParams);
    form.set('result', 'pay');
    const back = await handle(
      new Request('https://robotsforall.org.za/shop/test-pay', {
        method: 'POST',
        body: form.toString()
      }),
      env(),
      deps
    );
    expect(back.status).toBe(303);
    expect(back.headers.get('location')).toBe(`/competitions/sales/#${MREF}`);
    const fns = calls.map((c) => c.fn);
    expect(fns).toContain('sale_payment_result');
    expect(fns).not.toContain('shop_payment_result');
  });

  it('refuses without a sign-in, a bad reference, someone else’s, an expired or another provider’s order', async () => {
    const none = db({ sale_pay_view: { body: null } });
    const call = (body: unknown, deps = none.deps, auth = true) =>
      handle(post('/shop/sales/checkout', body, auth), env(), deps);
    expect((await call({ reference: MREF }, none.deps, false)).status).toBe(401);
    expect((await call({ reference: 'S-2026-ABC234' })).status).toBe(400);
    expect((await call({ reference: MREF })).status).toBe(404);
    const late = db({ sale_pay_view: { body: { ...view, expired: true } } });
    expect((await call({ reference: MREF }, late.deps)).status).toBe(409);
    const other = db({
      sale_pay_view: { body: { ...view, payee: { provider: 'other', account: 'acct_1' } } }
    });
    expect((await call({ reference: MREF }, other.deps)).status).toBe(409);
    const changed = db({ sale_pay_view: { body: view }, sale_payment_start: { body: 1 } });
    expect((await call({ reference: MREF }, changed.deps)).status).toBe(409);
  });
});
