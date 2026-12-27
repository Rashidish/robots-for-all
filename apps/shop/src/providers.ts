// Payment providers (ADR-0027). Each adapter starts a hosted checkout and reads the provider's
// signed webhook. Card details never reach Robots For All: the adult pays on the provider's page.
// The test adapter is here; PayFast (payfast.ts) and Paystack (paystack.ts) are built for a
// host's own account (event builder EV-PAY-f, EV-76, EV-77).

export interface CheckoutOrder {
  reference: string;
  amountCents: number;
  /** Where the provider sends the adult back to (our own order page). */
  returnUrl: string;
  /**
   * An outside organiser's event (event builder EV-42, EV-72): the whole payment goes to the host's
   * own account at the provider. We never split a payment or take a fee from it (EV-46): our fees
   * go on the host's invoice.
   */
  payee?: { account: string };
  /** The buyer's email, when given: Paystack needs one, PayFast sends its receipt to it. */
  email?: string;
  /** What is paid for, shown on the provider's page (no personal data). */
  itemName?: string;
}

export interface Checkout {
  /** The provider's payment page. */
  url: string;
  /** The provider's id for this checkout; the webhook names it. */
  sessionId: string;
}

export interface WebhookResult {
  sessionId: string;
  succeeded: boolean;
  amountCents: number;
  /** The provider's own id for the payment, when it differs from sessionId (PayFast refunds). */
  paymentRef?: string;
  /** A genuine notification with nothing to record (a pending payment, another kind of event). */
  ignore?: boolean;
}

/** A refund of (part of) a payment the provider took (event builder EV-45). */
export interface RefundRequest {
  /** The provider's id for the payment being refunded. */
  paymentRef: string;
  amountCents: number;
  /** Our refund's id: the provider is asked to treat a repeat with it as the same refund. */
  refundId: string;
}

export interface RefundResult {
  ok: boolean;
  /** The provider's id for the refund (or for the refusal). */
  ref: string;
}

export interface Provider {
  name: string;
  createCheckout(order: CheckoutOrder): Promise<Checkout>;
  /** Gives money back on a payment; card details are never needed. */
  refund(request: RefundRequest): Promise<RefundResult>;
  /** The webhook's result if its signature checks out; null otherwise. */
  readWebhook(request: Request): Promise<WebhookResult | null>;
}

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

/** Constant-time comparison of two hex strings. */
export function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const TEST_SIGNATURE = 'x-rfa-test-signature';

/**
 * The test adapter (PAY_PROVIDER=test): its "payment page" is /shop/test-pay on this Worker, with
 * Pay and Fail buttons that send a webhook signed with TEST_WEBHOOK_SECRET. No money moves. The
 * deploy checks the live site has no test page.
 */
export function testProvider(secret: string, newId: () => string): Provider {
  return {
    name: 'test',
    async createCheckout(order) {
      const sessionId = `test_${newId()}`;
      const fields = `${sessionId}|${order.reference}|${order.amountCents}`;
      const sig = await hmac(secret, `page|${fields}`);
      const q = new URLSearchParams({
        s: sessionId,
        r: order.reference,
        a: String(order.amountCents),
        sig
      });
      return { url: `/shop/test-pay?${q}`, sessionId };
    },
    // No money moves. A payment whose id ends in "fail" is refused, so the failure path can be
    // tried end to end.
    async refund(r) {
      const ok = !r.paymentRef.endsWith('fail');
      return { ok, ref: `test_refund_${r.refundId.slice(0, 8)}` };
    },
    async readWebhook(request) {
      const body = await request.text();
      const sig = request.headers.get(TEST_SIGNATURE) ?? '';
      if (!same(sig, await hmac(secret, `hook|${body}`))) return null;
      try {
        const v = JSON.parse(body) as Record<string, unknown>;
        if (
          typeof v.session !== 'string' ||
          typeof v.succeeded !== 'boolean' ||
          typeof v.amount_cents !== 'number' ||
          !Number.isInteger(v.amount_cents)
        )
          return null;
        return { sessionId: v.session, succeeded: v.succeeded, amountCents: v.amount_cents };
      } catch {
        return null;
      }
    }
  };
}
