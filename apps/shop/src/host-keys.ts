// Hosts' own payment accounts (event builder EV-PAY-b, EV-72, EV-77). A host's provider keys come
// to this service only: it checks their shape, encrypts them with AES-GCM under HOST_KEYS_KEY (a
// Worker secret, 32 random bytes in base64) and stores only the encrypted copy in the database.
// The organisation and the provider are bound into the encryption, so a copy can't be moved to
// another host. The keys are decrypted only here, when a checkout or refund needs them (EV-PAY-f).

export const KEY_VERSION = 1;

/** What a host gives for each provider; `account` is the public reference kept in the clear. */
export interface HostKeys {
  provider: string;
  account: string;
  secrets: Record<string, string>;
}

const PRINTABLE = /^[\x20-\x7e]+$/;

/**
 * The host's form, checked: the provider's public reference and its secret keys. Null when
 * something is missing or the wrong shape (the reason in `error`).
 */
export function readHostKeys(
  v: Record<string, unknown>,
  allowTest: boolean
): HostKeys | { error: string } {
  const s = (k: string) => (typeof v[k] === 'string' ? (v[k] as string).trim() : '');
  const provider = s('provider');
  if (provider === 'payfast') {
    const merchantId = s('merchant_id');
    const merchantKey = s('merchant_key');
    const passphrase = s('passphrase');
    if (!/^\d{8,12}$/.test(merchantId)) return { error: 'the merchant ID' };
    if (!/^[a-z0-9]{10,20}$/i.test(merchantKey)) return { error: 'the merchant key' };
    if (
      passphrase &&
      !(passphrase.length >= 8 && passphrase.length <= 100 && PRINTABLE.test(passphrase))
    )
      return { error: 'the passphrase' };
    return {
      provider,
      account: merchantId,
      secrets: { merchant_key: merchantKey, ...(passphrase ? { passphrase } : {}) }
    };
  }
  if (provider === 'paystack') {
    const publicKey = s('public_key');
    const secretKey = s('secret_key');
    if (!/^pk_(live|test)_[A-Za-z0-9]{20,80}$/.test(publicKey)) return { error: 'the public key' };
    if (!/^sk_(live|test)_[A-Za-z0-9]{20,80}$/.test(secretKey)) return { error: 'the secret key' };
    // A live public key with a test secret key (or the other way round) is a mistake.
    if (publicKey.slice(3, 7) !== secretKey.slice(3, 7)) return { error: 'the keys do not match' };
    return { provider, account: publicKey, secrets: { secret_key: secretKey } };
  }
  if (provider === 'test' && allowTest) {
    const account = s('account');
    if (!/^[\w-]{4,60}$/.test(account)) return { error: 'the account' };
    return { provider, account, secrets: {} };
  }
  return { error: 'choose PayFast or Paystack' };
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The AES key from HOST_KEYS_KEY; null unless it is exactly 32 bytes. */
export async function hostKey(secret: string | undefined): Promise<CryptoKey | null> {
  if (!secret) return null;
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = unb64(secret.trim());
  } catch {
    return null;
  }
  if (raw.length !== 32) return null;
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

const bound = (org: string, provider: string) =>
  new TextEncoder().encode(`rfa-host-keys|v${KEY_VERSION}|${org}|${provider}`);

/** The secrets encrypted for one organisation and provider. */
export async function sealKeys(
  key: CryptoKey,
  org: string,
  provider: string,
  secrets: Record<string, string>
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(secrets));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bound(org, provider) },
    key,
    data
  );
  return { ciphertext: b64(new Uint8Array(sealed)), iv: b64(iv) };
}

/** The secrets back; null if the copy was changed or belongs to another host or provider. */
export async function openKeys(
  key: CryptoKey,
  org: string,
  provider: string,
  sealed: { ciphertext: string; iv: string }
): Promise<Record<string, string> | null> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(sealed.iv), additionalData: bound(org, provider) },
      key,
      unb64(sealed.ciphertext)
    );
    return JSON.parse(new TextDecoder().decode(plain)) as Record<string, string>;
  } catch {
    return null;
  }
}
