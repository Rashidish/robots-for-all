// The PayFast adapter (event builder EV-PAY-f, EV-76, EV-77; ADR-0027): one host's own PayFast
// account. Checkout by redirect to PayFast's own page (card, instant EFT, QR wallets), so card
// details never reach us (PCI DSS SAQ A, EV-75). Its notification (ITN) is believed only when its
// signature matches the host's passphrase, it names the host's own merchant, and PayFast's server
// confirms it. Refunds go through PayFast's API, signed the same way. No split payments: the whole
// payment goes to this one merchant.
import { md5 } from './md5';
import type { Provider } from './providers';
import { same } from './providers';

export interface PayFastAccount {
  merchantId: string;
  merchantKey: string;
  passphrase?: string;
  /** PayFast's sandbox (test merchants); never on the live site. */
  sandbox?: boolean;
}

export interface PayFastOptions {
  /** Our own address, for the return, cancel and notify links (https://robotsforall.org.za). */
  origin: string;
  /** Where PayFast sends its notification: our webhook for this host's account. */
  notifyPath: string;
  fetch: typeof fetch;
  newId: () => string;
  /** The time for the refund API's timestamp (tests). */
  now?: () => Date;
}

/** PHP's urlencode, which PayFast's signatures use: spaces as +, upper-case escapes. */
export function pfEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
}

/** The signed string: key=value pairs in the order given, then the passphrase if there is one. */
export function pfSignature(
  pairs: [string, string][],
  passphrase: string | undefined,
  { skipEmpty }: { skipEmpty: boolean }
): string {
  const parts = pairs
    .filter(([, v]) => !skipEmpty || v.trim() !== '')
    .map(([k, v]) => `${k}=${pfEncode(skipEmpty ? v.trim() : v)}`);
  if (passphrase) parts.push(`passphrase=${pfEncode(passphrase.trim())}`);
  return md5(parts.join('&'));
}

const MERCHANT_ID = /^\d{8,12}$/;
const SESSION = /^pf_[\w-]{8,64}$/;
const rands = (cents: number) => (cents / 100).toFixed(2);

export function payfastProvider(account: PayFastAccount, options: PayFastOptions): Provider {
  const site = account.sandbox ? 'https://sandbox.payfast.co.za' : 'https://www.payfast.co.za';
  const abs = (path: string) => new URL(path, options.origin).toString();
  return {
    name: 'payfast',
    async createCheckout(order) {
      if (!Number.isInteger(order.amountCents) || order.amountCents < 500)
        throw new Error('PayFast takes R5.00 or more');
      const sessionId = `pf_${options.newId()}`;
      // PayFast's documented order; empty fields are left out of both the link and the signature.
      const fields: [string, string][] = [
        ['merchant_id', account.merchantId],
        ['merchant_key', account.merchantKey],
        ['return_url', abs(order.returnUrl)],
        ['cancel_url', abs(order.returnUrl)],
        ['notify_url', abs(options.notifyPath)],
        ['email_address', order.email ?? ''],
        ['m_payment_id', sessionId],
        ['amount', rands(order.amountCents)],
        ['item_name', (order.itemName ?? order.reference).slice(0, 100)],
        ['custom_str1', order.reference]
      ];
      const kept = fields.filter(([, v]) => v.trim() !== '');
      const signature = pfSignature(kept, account.passphrase, { skipEmpty: true });
      const query = kept.map(([k, v]) => `${k}=${pfEncode(v.trim())}`).join('&');
      return { url: `${site}/eng/process?${query}&signature=${signature}`, sessionId };
    },
    async readWebhook(request) {
      const body = await request.text();
      if (body.length > 10_000) return null;
      const pairs = [...new URLSearchParams(body)];
      const field = (k: string) => pairs.find(([n]) => n === k)?.[1] ?? '';
      const signed = pairs.filter(([k]) => k !== 'signature');
      const expected = pfSignature(signed, account.passphrase, { skipEmpty: false });
      if (!same(field('signature').toLowerCase(), expected)) return null;
      // Only this host's own merchant, and only a checkout we started.
      if (field('merchant_id') !== account.merchantId) return null;
      const sessionId = field('m_payment_id');
      if (!SESSION.test(sessionId)) return null;
      const gross = /^\d{1,7}\.\d{2}$/.exec(field('amount_gross'))?.[0];
      if (!gross) return null;
      // PayFast's own server confirms the notification is one it sent.
      const query = signed.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
      const check = await options.fetch(`${site}/eng/query/validate`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: query
      });
      if (!check.ok || (await check.text()).trim() !== 'VALID') return null;
      const status = field('payment_status');
      const amountCents = Math.round(Number(gross) * 100);
      const paymentRef = field('pf_payment_id');
      return {
        sessionId,
        succeeded: status === 'COMPLETE',
        amountCents,
        ...(/^\d{1,20}$/.test(paymentRef) ? { paymentRef } : {}),
        // A pending payment is told again once it is complete or has failed.
        ...(status === 'COMPLETE' || status === 'CANCELLED' || status === 'FAILED'
          ? {}
          : { ignore: true })
      };
    },
    async refund(r) {
      // paymentRef is PayFast's pf_payment_id, kept from its notification.
      if (!/^\d{1,20}$/.test(r.paymentRef) || !MERCHANT_ID.test(account.merchantId))
        return { ok: false, ref: 'payfast_bad_payment' };
      const timestamp = (options.now?.() ?? new Date())
        .toISOString()
        .replace(/\.\d{3}Z$/, '+00:00');
      const body: Record<string, string> = {
        amount: String(r.amountCents),
        reason: 'Ticket refund'
      };
      const headers: Record<string, string> = {
        'merchant-id': account.merchantId,
        timestamp,
        version: 'v1'
      };
      // The API signs every header and body field, sorted by name, then the passphrase.
      const all = Object.entries({ ...headers, ...body }).sort(([a], [b]) => (a < b ? -1 : 1));
      const signature = pfSignature(all, account.passphrase, { skipEmpty: false });
      const url = `https://api.payfast.co.za/refunds/${r.paymentRef}${account.sandbox ? '?testing=true' : ''}`;
      const res = await options.fetch(url, {
        method: 'POST',
        headers: { ...headers, signature, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      const answer = (await res.json().catch(() => null)) as {
        status?: unknown;
        data?: { response?: unknown };
      } | null;
      const ok = res.ok && answer?.status === 'success' && answer.data?.response !== false;
      return { ok, ref: `payfast_refund_${r.refundId.slice(0, 8)}` };
    }
  };
}
