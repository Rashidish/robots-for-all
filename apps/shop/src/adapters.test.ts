// The PayFast and Paystack adapters (event builder EV-PAY-f, EV-76, EV-77): checkout by redirect
// only, notifications believed only with a good signature and the provider's own confirmation,
// refunds signed, and nothing of the buyer's beyond the email the provider needs.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { md5 } from './md5';
import { payfastProvider, pfEncode, pfSignature } from './payfast';
import { paystackProvider } from './paystack';

const ID = '11111111-1111-4111-8111-111111111111';
const ORIGIN = 'https://robotsforall.org.za';

/** A stand-in for the provider: records each call, answers by URL. */
function provider(answer: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer(String(input), init);
  }) as typeof fetch;
  return { calls, fetch: f };
}

// MD5 is the signature PayFast's protocol requires (its notifications are also confirmed by
// PayFast's validate call). Our md5 is checked against Node's here, on text with nothing secret;
// the signature tests below then use it.
describe('md5', () => {
  it('matches the known answers and Node for long and non-ASCII text', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('The quick brown fox jumps over the lazy dog')).toBe(
      '9e107d9d372bb6826bd81d3542a419d6'
    );
    for (const text of [
      'x'.repeat(55),
      'y'.repeat(56),
      'z'.repeat(64),
      'Ndiyabulela ✓ '.repeat(40)
    ])
      expect(md5(text)).toBe(createHash('md5').update(text, 'utf8').digest('hex'));
  });
});

describe('PayFast', () => {
  const account = {
    merchantId: '10000100',
    merchantKey: '46f0cd694581a',
    passphrase: 'jt7NOE43FZPn'
  };
  const options = (f: typeof fetch) => ({
    origin: ORIGIN,
    notifyPath: '/shop/webhook/payfast',
    fetch: f,
    newId: () => ID,
    now: () => new Date('2026-12-27T10:00:00Z')
  });

  it('encodes like PHP urlencode', () => {
    expect(pfEncode("a b!'()*~/")).toBe('a+b%21%27%28%29%2A%7E%2F');
  });

  it('sends the buyer to PayFast with a signed link, and no names', async () => {
    const p = provider(() => new Response(''));
    const pf = payfastProvider(account, options(p.fetch));
    const page = await pf.createCheckout({
      reference: 'T-2026-ABC234',
      amountCents: 12550,
      returnUrl: '/competitions/ticket/#T-2026-ABC234',
      email: 'buyer@example.org',
      itemName: 'Tickets T-2026-ABC234'
    });
    expect(page.sessionId).toBe(`pf_${ID}`);
    const url = new URL(page.url);
    expect(url.origin).toBe('https://www.payfast.co.za');
    expect(url.pathname).toBe('/eng/process');
    expect(url.searchParams.get('amount')).toBe('125.50');
    expect(url.searchParams.get('notify_url')).toBe(`${ORIGIN}/shop/webhook/payfast`);
    expect(url.searchParams.has('name_first')).toBe(false);
    // The signature is MD5 of the fields before it, then the passphrase.
    const signed = (page.url.split('?')[1] ?? '').replace(/&signature=[0-9a-f]+$/, '');
    expect(url.searchParams.get('signature')).toBe(md5(`${signed}&passphrase=jt7NOE43FZPn`));
    expect(p.calls).toHaveLength(0);
  });

  it('uses the sandbox only for a sandbox account, and refuses less than R5', async () => {
    const pf = payfastProvider(
      { ...account, sandbox: true },
      options(provider(() => new Response('')).fetch)
    );
    const page = await pf.createCheckout({
      reference: 'T-2026-ABC234',
      amountCents: 500,
      returnUrl: '/'
    });
    expect(page.url.startsWith('https://sandbox.payfast.co.za/eng/process?')).toBe(true);
    await expect(
      pf.createCheckout({ reference: 'T-2026-ABC234', amountCents: 499, returnUrl: '/' })
    ).rejects.toThrow();
  });

  const itn = (over: Record<string, string> = {}, passphrase = account.passphrase) => {
    const fields: [string, string][] = Object.entries({
      m_payment_id: `pf_${ID}`,
      pf_payment_id: '1089250',
      payment_status: 'COMPLETE',
      item_name: 'Tickets T-2026-ABC234',
      amount_gross: '125.50',
      amount_fee: '-2.85',
      amount_net: '122.65',
      custom_str1: 'T-2026-ABC234',
      name_first: '',
      merchant_id: account.merchantId,
      ...over
    });
    const signature = pfSignature(fields, passphrase, { skipEmpty: false });
    return new Request(`${ORIGIN}/shop/webhook/payfast`, {
      method: 'POST',
      body: new URLSearchParams([...fields, ['signature', signature]]).toString()
    });
  };

  it('believes a notification only when signed, for this merchant, and confirmed by PayFast', async () => {
    const p = provider(() => new Response('VALID'));
    const pf = payfastProvider(account, options(p.fetch));
    expect(await pf.readWebhook(itn())).toEqual({
      sessionId: `pf_${ID}`,
      succeeded: true,
      amountCents: 12550,
      paymentRef: '1089250'
    });
    expect(p.calls[0]?.url).toBe('https://www.payfast.co.za/eng/query/validate');
    expect(String(p.calls[0]?.init?.body)).not.toContain('passphrase');
    // Another passphrase, another merchant, or PayFast saying no.
    expect(await pf.readWebhook(itn({}, 'wrong-passphrase'))).toBeNull();
    expect(await pf.readWebhook(itn({ merchant_id: '10000999' }))).toBeNull();
    const no = payfastProvider(account, options(provider(() => new Response('INVALID')).fetch));
    expect(await no.readWebhook(itn())).toBeNull();
  });

  it('a changed amount breaks the signature; failed and pending payments', async () => {
    const pf = payfastProvider(account, options(provider(() => new Response('VALID')).fetch));
    const req = itn();
    const tampered = new Request(req.url, {
      method: 'POST',
      body: (await req.text()).replace('amount_gross=125.50', 'amount_gross=1.50')
    });
    expect(await pf.readWebhook(tampered)).toBeNull();
    expect(await pf.readWebhook(itn({ payment_status: 'FAILED' }))).toMatchObject({
      succeeded: false
    });
    expect(await pf.readWebhook(itn({ payment_status: 'PENDING' }))).toMatchObject({
      ignore: true
    });
  });

  it('refunds through the API with signed headers', async () => {
    const p = provider(() =>
      Response.json({ code: 200, status: 'success', data: { response: true } })
    );
    const pf = payfastProvider({ ...account, sandbox: true }, options(p.fetch));
    const done = await pf.refund({ paymentRef: '1089250', amountCents: 5000, refundId: ID });
    expect(done.ok).toBe(true);
    const call = p.calls[0];
    if (!call) throw new Error('no call');
    expect(call.url).toBe('https://api.payfast.co.za/refunds/1089250?testing=true');
    const h = new Headers(call.init?.headers);
    expect(h.get('merchant-id')).toBe(account.merchantId);
    expect(h.get('timestamp')).toBe('2026-12-27T10:00:00+00:00');
    const expected = md5(
      `amount=5000&merchant-id=10000100&reason=Ticket+refund&timestamp=${pfEncode('2026-12-27T10:00:00+00:00')}&version=v1&passphrase=jt7NOE43FZPn`
    );
    expect(h.get('signature')).toBe(expected);
    const refused = payfastProvider(
      account,
      options(provider(() => Response.json({ status: 'failed' }, { status: 400 })).fetch)
    );
    expect(
      (await refused.refund({ paymentRef: '1089250', amountCents: 5000, refundId: ID })).ok
    ).toBe(false);
    expect((await pf.refund({ paymentRef: 'pf_x', amountCents: 5000, refundId: ID })).ok).toBe(
      false
    );
  });
});

describe('Paystack', () => {
  const secretKey = `sk_test_${'a'.repeat(40)}`;
  const options = (f: typeof fetch) => ({ origin: ORIGIN, fetch: f, newId: () => ID });

  it('starts a checkout and sends the buyer to Paystack’s page, with our order only', async () => {
    const p = provider(() =>
      Response.json({
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/abc' }
      })
    );
    const ps = paystackProvider({ secretKey }, options(p.fetch));
    const page = await ps.createCheckout({
      reference: 'T-2026-ABC234',
      amountCents: 12550,
      returnUrl: '/competitions/ticket/#T-2026-ABC234',
      email: 'buyer@example.org'
    });
    expect(page).toEqual({ url: 'https://checkout.paystack.com/abc', sessionId: `ps_${ID}` });
    const call = p.calls[0];
    if (!call) throw new Error('no call');
    expect(call.url).toBe('https://api.paystack.co/transaction/initialize');
    expect(new Headers(call.init?.headers).get('authorization')).toBe(`Bearer ${secretKey}`);
    expect(JSON.parse(String(call.init?.body))).toEqual({
      email: 'buyer@example.org',
      amount: 12550,
      currency: 'ZAR',
      reference: `ps_${ID}`,
      callback_url: `${ORIGIN}/competitions/ticket/#T-2026-ABC234`,
      metadata: { order: 'T-2026-ABC234' }
    });
  });

  it('refuses without an email or when Paystack sends somewhere else', async () => {
    const odd = paystackProvider(
      { secretKey },
      options(
        provider(() =>
          Response.json({ status: true, data: { authorization_url: 'https://evil.example/' } })
        ).fetch
      )
    );
    const order = {
      reference: 'T-2026-ABC234',
      amountCents: 1000,
      returnUrl: '/',
      email: 'a@b.co'
    };
    await expect(odd.createCheckout(order)).rejects.toThrow();
    await expect(
      odd.createCheckout({ reference: order.reference, amountCents: 1000, returnUrl: '/' })
    ).rejects.toThrow();
  });

  const hook = (body: unknown, key = secretKey) => {
    const text = JSON.stringify(body);
    return new Request(`${ORIGIN}/shop/webhook/paystack`, {
      method: 'POST',
      headers: { 'x-paystack-signature': createHmac('sha512', key).update(text).digest('hex') },
      body: text
    });
  };
  const charge = {
    event: 'charge.success',
    data: { reference: `ps_${ID}`, amount: 1, status: 'success' }
  };

  it('believes a webhook only when signed and confirmed by the API, with the API’s amount', async () => {
    const p = provider(() =>
      Response.json({
        status: true,
        data: { reference: `ps_${ID}`, amount: 12550, currency: 'ZAR', status: 'success' }
      })
    );
    const ps = paystackProvider({ secretKey }, options(p.fetch));
    expect(await ps.readWebhook(hook(charge))).toEqual({
      sessionId: `ps_${ID}`,
      succeeded: true,
      amountCents: 12550
    });
    expect(p.calls[0]?.url).toBe(`https://api.paystack.co/transaction/verify/ps_${ID}`);
    expect(await ps.readWebhook(hook(charge, `sk_test_${'b'.repeat(40)}`))).toBeNull();
    expect(
      await ps.readWebhook(hook({ event: 'transfer.success', data: { reference: `ps_${ID}` } }))
    ).toMatchObject({ ignore: true });
    const usd = paystackProvider(
      { secretKey },
      options(
        provider(() =>
          Response.json({
            status: true,
            data: { reference: `ps_${ID}`, amount: 1, currency: 'USD', status: 'success' }
          })
        ).fetch
      )
    );
    expect(await usd.readWebhook(hook(charge))).toBeNull();
  });

  it('refunds by the transaction’s reference', async () => {
    const p = provider(() => Response.json({ status: true, data: { id: 4321 } }));
    const ps = paystackProvider({ secretKey }, options(p.fetch));
    expect(await ps.refund({ paymentRef: `ps_${ID}`, amountCents: 5000, refundId: ID })).toEqual({
      ok: true,
      ref: 'paystack_4321'
    });
    expect(JSON.parse(String(p.calls[0]?.init?.body))).toEqual({
      transaction: `ps_${ID}`,
      amount: 5000,
      merchant_note: ID
    });
    expect(
      (await ps.refund({ paymentRef: 'T-2026-ABC234', amountCents: 5000, refundId: ID })).ok
    ).toBe(false);
  });
});
