// The Paystack adapter (event builder EV-PAY-f, EV-76, EV-77; ADR-0027): one host's own Paystack
// account. Checkout by redirect to Paystack's own page (card, instant EFT, QR wallets), so card
// details never reach us (PCI DSS SAQ A, EV-75). A webhook is believed only when its HMAC-SHA512
// signature matches the host's secret key and Paystack's API confirms the transaction. Refunds
// through the same API. No split payments or subaccounts: the whole payment stays in this account.
import type { Provider } from './providers';
import { same } from './providers';

export interface PaystackAccount {
  secretKey: string;
}

export interface PaystackOptions {
  /** Our own address, for the callback link (https://robotsforall.org.za). */
  origin: string;
  fetch: typeof fetch;
  newId: () => string;
}

const API = 'https://api.paystack.co';
const SESSION = /^ps_[\w-]{8,64}$/;
const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** Paystack's webhook signature: HMAC-SHA512 of the raw body under the secret key, in hex. */
export async function paystackSignature(secretKey: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
}

interface Answer {
  status?: unknown;
  data?: Record<string, unknown>;
}

export function paystackProvider(account: PaystackAccount, options: PaystackOptions): Provider {
  const call = async (path: string, init?: { method: string; body: unknown }) => {
    const res = await options.fetch(`${API}${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        authorization: `Bearer ${account.secretKey}`,
        ...(init ? { 'content-type': 'application/json' } : {})
      },
      ...(init ? { body: JSON.stringify(init.body) } : {})
    });
    const answer = (await res.json().catch(() => null)) as Answer | null;
    return { ok: res.ok && answer?.status === true, data: answer?.data ?? {} };
  };
  return {
    name: 'paystack',
    async createCheckout(order) {
      // Paystack asks for the payer's email; the page asks for one when the buyer gave none.
      if (!order.email) throw new Error('Paystack needs the buyer’s email address');
      if (!Number.isInteger(order.amountCents) || order.amountCents < 100)
        throw new Error('Paystack takes R1.00 or more');
      const sessionId = `ps_${options.newId()}`;
      const started = await call('/transaction/initialize', {
        method: 'POST',
        body: {
          email: order.email,
          amount: order.amountCents,
          currency: 'ZAR',
          reference: sessionId,
          callback_url: new URL(order.returnUrl, options.origin).toString(),
          // Our order's reference only: no names, no personal data.
          metadata: { order: order.reference }
        }
      });
      const url = started.data.authorization_url;
      if (
        !started.ok ||
        typeof url !== 'string' ||
        !url.startsWith('https://checkout.paystack.com/')
      )
        throw new Error('Paystack did not start the checkout');
      return { url, sessionId };
    },
    async readWebhook(request) {
      const body = await request.text();
      if (body.length > 100_000) return null;
      const sig = (request.headers.get('x-paystack-signature') ?? '').toLowerCase();
      if (!same(sig, await paystackSignature(account.secretKey, body))) return null;
      let event: { event?: unknown; data?: Record<string, unknown> };
      try {
        event = JSON.parse(body) as typeof event;
      } catch {
        return null;
      }
      const reference = event.data?.reference;
      if (typeof reference !== 'string' || !SESSION.test(reference)) return null;
      // Only a successful charge is recorded; other events are acknowledged and left.
      if (event.event !== 'charge.success')
        return { sessionId: reference, succeeded: false, amountCents: 0, ignore: true };
      // Paystack's API confirms the transaction before it is believed.
      const checked = await call(`/transaction/verify/${encodeURIComponent(reference)}`);
      const amount = checked.data.amount;
      if (
        !checked.ok ||
        checked.data.reference !== reference ||
        checked.data.currency !== 'ZAR' ||
        typeof amount !== 'number' ||
        !Number.isInteger(amount)
      )
        return null;
      return {
        sessionId: reference,
        succeeded: checked.data.status === 'success',
        amountCents: amount
      };
    },
    async refund(r) {
      // paymentRef is the transaction's reference (our session id).
      if (!SESSION.test(r.paymentRef)) return { ok: false, ref: 'paystack_bad_payment' };
      const done = await call('/refund', {
        method: 'POST',
        body: { transaction: r.paymentRef, amount: r.amountCents, merchant_note: r.refundId }
      });
      const id = done.data.id;
      return {
        ok: done.ok,
        ref:
          typeof id === 'number' || typeof id === 'string' ? `paystack_${id}` : 'paystack_refused'
      };
    }
  };
}
