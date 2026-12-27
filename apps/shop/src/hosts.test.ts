// Hosts' checkouts, webhooks and refunds through their own keys (event builder EV-PAY-f2, EV-76,
// EV-77): a host's sealed keys are opened only for its own order, its webhook is checked with its
// own keys and recorded only for its own orders, and its refunds go back through its own account.
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Env, handle, refundTickets } from './handler';
import { sealKeys } from './host-keys';
import { pfEncode, pfSignature } from './payfast';

const TOKEN = 'aaa.bbb.ccc';
const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const TICKET = 'T-2026-ABC234';
const SALE = 'M-2026-ABC234';
const HOST_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const SK = `sk_test_${'a'.repeat(30)}`;
const PK = `pk_test_${'b'.repeat(30)}`;
const PF = { merchant_key: '46f0cd694581a', passphrase: 'jt7NOE43FZPn' };

// Live settings: no test provider, only hosts' keys.
const env = (over: Partial<Env> = {}): Env => ({
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  HOST_KEYS_KEY: HOST_KEY,
  ...over
});

async function sealed(provider: string, account: string, secrets: Record<string, string>) {
  const raw = Uint8Array.from(atob(HOST_KEY), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt']);
  return {
    organisation: ORG,
    provider,
    account,
    key_version: 1,
    ...(await sealKeys(key, ORG, provider, secrets))
  };
}

type Answer = { status?: number; body: unknown };

/** The database and the providers: records every call, answers the database by function name. */
function world(answers: Record<string, Answer>, outside: (url: string) => Response) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const outsideCalls: { url: string; init: RequestInit | undefined }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'adult-1' });
    if (url.startsWith('https://db.example/rest/v1/rpc/')) {
      const fn = url.split('/rpc/')[1] ?? '';
      calls.push({ fn, args: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
      const a = answers[fn] ?? { body: null };
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
    }
    outsideCalls.push({ url, init });
    return outside(url);
  }) as typeof fetch;
  return { calls, outsideCalls, deps: { fetch: f, newId: () => ID } };
}

const post = (path: string, body: string | object, headers: Record<string, string> = {}) =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });

const ticketOrder = (payee: { provider: string; account: string } | null) => ({
  reference: TICKET,
  token: 'f'.repeat(32),
  status: 'awaiting_payment',
  pay_method: 'card',
  total_cents: 15000,
  fee_cents: 0,
  fee_by: 'none',
  payee
});

describe('checkout through the host’s own account', () => {
  it('Paystack: the host’s keys open for its order, with the buyer’s email and the event’s name', async () => {
    const host = {
      ...(await sealed('paystack', PK, { secret_key: SK })),
      email: 'buyer@example.org',
      item: 'League Day'
    };
    const w = world(
      {
        ticket_order_pay_view: { body: ticketOrder({ provider: 'paystack', account: PK }) },
        shop_order_host: { body: host },
        ticket_payment_start: { body: 15000 }
      },
      () =>
        Response.json({
          status: true,
          data: { authorization_url: 'https://checkout.paystack.com/abc' }
        })
    );
    const res = await handle(
      post('/shop/tickets/checkout', { reference: TICKET, token: 'f'.repeat(32) }),
      env(),
      w.deps
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://checkout.paystack.com/abc' });
    expect(w.calls.find((c) => c.fn === 'shop_order_host')?.args).toEqual({
      p_reference: TICKET
    });
    expect(w.calls.find((c) => c.fn === 'ticket_payment_start')?.args).toMatchObject({
      p_provider: 'paystack',
      p_provider_ref: `ps_${ID}`
    });
    // Paystack is called with the host's own secret key, the amount and the buyer's email only.
    const call = w.outsideCalls[0];
    expect(call?.url).toBe('https://api.paystack.co/transaction/initialize');
    expect(new Headers(call?.init?.headers).get('authorization')).toBe(`Bearer ${SK}`);
    expect(JSON.parse(String(call?.init?.body))).toMatchObject({
      email: 'buyer@example.org',
      amount: 15000,
      currency: 'ZAR',
      metadata: { order: TICKET }
    });
    // The drafts preview takes a Paystack test account (never a live one, below).
    const drafts = await handle(
      post('/shop/tickets/checkout', { reference: TICKET, token: 'f'.repeat(32) }),
      env({ DRAFTS_SITE_KEY: 'd'.repeat(32) }),
      w.deps
    );
    expect(drafts.status).toBe(200);
  });

  it('PayFast: a signed link that notifies the host’s own webhook', async () => {
    const host = {
      ...(await sealed('payfast', '10000100', PF)),
      email: 'buyer@example.org',
      item: 'League Day'
    };
    const w = world(
      {
        sale_pay_view: {
          body: {
            reference: SALE,
            status: 'awaiting_payment',
            total_cents: 15000,
            expired: false,
            payee: { provider: 'payfast', account: '10000100' }
          }
        },
        shop_order_host: { body: host },
        sale_payment_start: { body: 15000 }
      },
      () => new Response('')
    );
    const res = await handle(post('/shop/sales/checkout', { reference: SALE }), env(), w.deps);
    expect(res.status).toBe(200);
    const url = new URL(((await res.json()) as { url: string }).url);
    expect(url.origin).toBe('https://www.payfast.co.za');
    expect(url.searchParams.get('merchant_id')).toBe('10000100');
    expect(url.searchParams.get('notify_url')).toBe(
      `https://robotsforall.org.za/shop/webhook/payfast/${ORG}`
    );
    expect(url.searchParams.get('item_name')).toBe('League Day');
    // The sandbox only where a staging copy asks for it.
    const sandbox = await handle(
      post('/shop/sales/checkout', { reference: SALE }),
      env({ PAYFAST_SANDBOX: 'true' }),
      w.deps
    );
    expect(new URL(((await sandbox.json()) as { url: string }).url).origin).toBe(
      'https://sandbox.payfast.co.za'
    );
  });

  it('refuses keys that don’t open, another account, the drafts preview, and a page that won’t start', async () => {
    const good = await sealed('paystack', PK, { secret_key: SK });
    const payee = { provider: 'paystack', account: PK };
    const run = async (host: unknown, over: Partial<Env> = {}, outside = 200) => {
      const w = world(
        {
          ticket_order_pay_view: { body: ticketOrder(payee) },
          shop_order_host: { body: host },
          ticket_payment_start: { body: 15000 }
        },
        () => new Response('{"status":false}', { status: outside })
      );
      const res = await handle(
        post('/shop/tickets/checkout', { reference: TICKET, token: 'f'.repeat(32) }),
        env(over),
        w.deps
      );
      expect(w.calls.some((c) => c.fn === 'ticket_payment_start')).toBe(false);
      return res.status;
    };
    // No keys, keys bound to another host, an account changed since the order, another key.
    expect(await run(null)).toBe(503);
    expect(await run({ ...good, organisation: OTHER })).toBe(503);
    expect(await run({ ...good, account: `pk_test_${'c'.repeat(30)}` })).toBe(503);
    expect(
      await run(good, { HOST_KEYS_KEY: btoa(String.fromCharCode(...new Uint8Array(32))) })
    ).toBe(503);
    // The drafts preview never takes real money: live keys refused there (test keys work), and
    // without HOST_KEYS_KEY nothing starts.
    const live = await sealed('paystack', PK.replace('test', 'live'), {
      secret_key: SK.replace('test', 'live')
    });
    expect(await run(live, { DRAFTS_SITE_KEY: 'd'.repeat(32) })).toBe(503);
    expect(await run(good, { HOST_KEYS_KEY: '' })).toBe(503);
    // Paystack refused to start: no pending payment recorded.
    expect(await run({ ...good, email: 'buyer@example.org' }, {}, 400)).toBe(502);
  });
});

describe('the host’s own webhook', () => {
  it('Paystack: checked with the host’s own key, verified, and recorded for its own order', async () => {
    const keys = await sealed('paystack', PK, { secret_key: SK });
    const w = world(
      { shop_host_keys: { body: keys }, shop_host_payment_result: { body: 'paid' } },
      () =>
        Response.json({
          status: true,
          data: { reference: `ps_${ID}`, currency: 'ZAR', amount: 15000, status: 'success' }
        })
    );
    const body = JSON.stringify({ event: 'charge.success', data: { reference: `ps_${ID}` } });
    const sig = createHmac('sha512', SK).update(body).digest('hex');
    const res = await handle(
      post(`/shop/webhook/paystack/${ORG}`, body, { 'x-paystack-signature': sig }),
      env(),
      w.deps
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'paid' });
    expect(w.calls.map((c) => c.fn)).toEqual(['shop_host_keys', 'shop_host_payment_result']);
    expect(w.calls[1]?.args).toEqual({
      p_org: ORG,
      p_provider: 'paystack',
      p_provider_ref: `ps_${ID}`,
      p_succeeded: true,
      p_amount_cents: 15000,
      p_payment_ref: null
    });
    // Signed with another key: nothing recorded.
    const bad = world({ shop_host_keys: { body: keys } }, () => new Response(''));
    const forged = createHmac('sha512', `sk_test_${'z'.repeat(30)}`)
      .update(body)
      .digest('hex');
    const r2 = await handle(
      post(`/shop/webhook/paystack/${ORG}`, body, { 'x-paystack-signature': forged }),
      env(),
      bad.deps
    );
    expect(r2.status).toBe(400);
    expect(bad.calls.map((c) => c.fn)).toEqual(['shop_host_keys']);
  });

  it('PayFast: the merchant’s own notification, confirmed by PayFast, keeps its payment id', async () => {
    const keys = await sealed('payfast', '10000100', PF);
    const w = world(
      { shop_host_keys: { body: keys }, shop_host_payment_result: { body: 'paid' } },
      () => new Response('VALID')
    );
    const pairs: [string, string][] = [
      ['m_payment_id', `pf_${ID}`],
      ['pf_payment_id', '1089250'],
      ['payment_status', 'COMPLETE'],
      ['amount_gross', '150.00'],
      ['merchant_id', '10000100']
    ];
    const signature = pfSignature(pairs, PF.passphrase, { skipEmpty: false });
    const body = [...pairs, ['signature', signature]]
      .map(([k, v]) => `${k}=${pfEncode(v ?? '')}`)
      .join('&');
    const res = await handle(post(`/shop/webhook/payfast/${ORG}`, body), env(), w.deps);
    expect(res.status).toBe(200);
    expect(w.calls[1]?.args).toMatchObject({
      p_org: ORG,
      p_provider: 'payfast',
      p_amount_cents: 15000,
      p_payment_ref: '1089250'
    });
    expect(w.outsideCalls[0]?.url).toBe('https://www.payfast.co.za/eng/query/validate');
  });

  it('a host with no keys, another provider, or the database saying it’s another host’s order', async () => {
    const keys = await sealed('paystack', PK, { secret_key: SK });
    const none = world({ shop_host_keys: { body: null } }, () => new Response(''));
    expect(
      (await handle(post(`/shop/webhook/paystack/${ORG}`, '{}'), env(), none.deps)).status
    ).toBe(404);
    const other = world({ shop_host_keys: { body: keys } }, () => new Response(''));
    expect(
      (await handle(post(`/shop/webhook/payfast/${ORG}`, 'a=b'), env(), other.deps)).status
    ).toBe(404);
    const refused = world(
      {
        shop_host_keys: { body: keys },
        shop_host_payment_result: {
          status: 403,
          body: { message: 'this payment is not for this account' }
        }
      },
      () =>
        Response.json({
          status: true,
          data: { reference: `ps_${ID}`, currency: 'ZAR', amount: 15000, status: 'success' }
        })
    );
    const body = JSON.stringify({ event: 'charge.success', data: { reference: `ps_${ID}` } });
    const sig = createHmac('sha512', SK).update(body).digest('hex');
    expect(
      (
        await handle(
          post(`/shop/webhook/paystack/${ORG}`, body, { 'x-paystack-signature': sig }),
          env(),
          refused.deps
        )
      ).status
    ).toBe(400);
    // Not an organisation id: no route.
    expect(
      (await handle(post('/shop/webhook/paystack/not-an-org', '{}'), env(), none.deps)).status
    ).toBe(404);
  });
});

describe('refunds through the host’s own account', () => {
  it('opens each host’s keys once and leaves a host without keys waiting', async () => {
    const keys = await sealed('paystack', PK, { secret_key: SK });
    const due = [
      {
        id: '44444444-4444-4444-8444-444444444441',
        reference: TICKET,
        amount_cents: 5000,
        provider: 'paystack',
        payment_ref: `ps_${ID}`,
        payee: ORG
      },
      {
        id: '44444444-4444-4444-8444-444444444442',
        reference: TICKET,
        amount_cents: 5000,
        provider: 'paystack',
        payment_ref: `ps_${ID}`,
        payee: ORG
      },
      {
        id: '44444444-4444-4444-8444-444444444443',
        reference: 'T-2026-XYZ234',
        amount_cents: 5000,
        provider: 'payfast',
        payment_ref: '1089250',
        payee: OTHER
      }
    ];
    const calls: string[] = [];
    const w = world(
      {
        ticket_refunds_due: { body: due },
        shop_host_keys: { body: keys },
        ticket_refund_result: { body: null }
      },
      () => Response.json({ status: true, data: { id: 77 } })
    );
    const f = w.deps.fetch;
    const deps = {
      ...w.deps,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/rpc/shop_host_keys')) {
          const org = (JSON.parse(String(init?.body)) as { p_org: string }).p_org;
          calls.push(org);
          if (org === OTHER) return new Response('null');
        }
        return f(input, init);
      }) as typeof fetch
    };
    const out = await refundTickets(env(), deps);
    expect(out).toEqual({ ok: true, done: 2, failed: 0, waiting: 1 });
    expect(calls).toEqual([ORG, OTHER]);
    const refund = w.outsideCalls.find((c) => c.url === 'https://api.paystack.co/refund');
    expect(new Headers(refund?.init?.headers).get('authorization')).toBe(`Bearer ${SK}`);
  });
});
