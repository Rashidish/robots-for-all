// Hosts' own payment accounts at work (event builder EV-PAY-f2, EV-76, EV-77): a host's sealed
// keys are opened here only for that host's own checkout, webhook or refund, and become the
// PayFast or Paystack adapter for its one account. On the drafts preview only test accounts work
// (PayFast's sandbox, Paystack's test keys): it never takes real money.
import { hostKey, KEY_VERSION, openKeys } from './host-keys';
import { payfastProvider } from './payfast';
import { paystackProvider } from './paystack';
import type { Provider } from './providers';

/** The providers hosts link their own accounts at. */
export const HOST_PROVIDERS = new Set(['payfast', 'paystack']);

/** A host's account with its sealed keys, as the database gives it to this service only. */
export interface HostSealed {
  organisation: string;
  provider: string;
  account: string;
  ciphertext: string;
  iv: string;
  key_version: number;
}

export interface HostEnv {
  HOST_KEYS_KEY?: string;
  DRAFTS_SITE_KEY?: string;
  /** "true" on a staging copy only: PayFast's sandbox for test merchants. Never on the live site. */
  PAYFAST_SANDBOX?: string;
}

/** Where PayFast and Paystack send this host's notifications. */
export const hostWebhookPath = (provider: string, org: string) =>
  `/shop/webhook/${provider}/${org}`;

/**
 * The adapter for one host's own account, from its sealed keys; null when keys can't be opened
 * (no HOST_KEYS_KEY, another key version, a copy bound to another host or provider), or when the
 * drafts preview is given a live account.
 */
export async function hostProvider(
  env: HostEnv,
  sealed: HostSealed,
  options: { origin: string; fetch: typeof fetch; newId: () => string }
): Promise<Provider | null> {
  if (!HOST_PROVIDERS.has(sealed.provider) || sealed.key_version !== KEY_VERSION) return null;
  const key = await hostKey(env.HOST_KEYS_KEY);
  if (!key) return null;
  const secrets = await openKeys(key, sealed.organisation, sealed.provider, sealed);
  if (!secrets) return null;
  const drafts = Boolean(env.DRAFTS_SITE_KEY);
  if (sealed.provider === 'payfast') {
    if (!secrets.merchant_key) return null;
    if (drafts && env.PAYFAST_SANDBOX !== 'true') return null;
    return payfastProvider(
      {
        merchantId: sealed.account,
        merchantKey: secrets.merchant_key,
        ...(secrets.passphrase ? { passphrase: secrets.passphrase } : {}),
        sandbox: env.PAYFAST_SANDBOX === 'true'
      },
      { ...options, notifyPath: hostWebhookPath('payfast', sealed.organisation) }
    );
  }
  if (!secrets.secret_key) return null;
  if (drafts && !secrets.secret_key.startsWith('sk_test_')) return null;
  return paystackProvider({ secretKey: secrets.secret_key }, options);
}
