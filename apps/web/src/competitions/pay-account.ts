// A host's own payment account (event builder EV-PAY-b, EV-72, EV-77): what the organisation's
// admin sees (never the keys), the fields each provider asks for, and the link sent to the shop
// service, the only place the keys go.

export interface PayAccountState {
  may_link: boolean;
  account: {
    provider: string;
    name: string;
    hint: string;
    linked_at: string;
    keys: boolean;
    on: boolean;
  } | null;
  providers: { id: string; name: string }[];
  /** The seller details buyers see (EV-PAY-e2, migration 0512); null until saved. */
  seller?: {
    name: string;
    email: string;
    phone: string | null;
    address: string | null;
    saved_at: string;
  } | null;
}

export interface KeyField {
  name: string;
  label: string;
  secret: boolean;
  required: boolean;
}

/** The fields each provider asks for, with their label keys. */
export const KEY_FIELDS: Record<string, KeyField[]> = {
  payfast: [
    { name: 'merchant_id', label: 'account_pay_merchant_id', secret: false, required: true },
    { name: 'merchant_key', label: 'account_pay_merchant_key', secret: true, required: true },
    { name: 'passphrase', label: 'account_pay_passphrase', secret: true, required: false }
  ],
  paystack: [
    { name: 'public_key', label: 'account_pay_public_key', secret: false, required: true },
    { name: 'secret_key', label: 'account_pay_secret_key', secret: true, required: true }
  ]
};

export class PayAccountError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** Sends the keys to the shop service (POST /shop/accounts/link); throws with its answer. */
export async function linkPayAccount(
  token: string,
  organisation: string,
  provider: string,
  fields: Record<string, string>,
  doFetch: typeof fetch = fetch
): Promise<void> {
  const allowed = new Set((KEY_FIELDS[provider] ?? []).map((f) => f.name));
  const keys = Object.fromEntries(
    Object.entries(fields)
      .filter(([k, v]) => allowed.has(k) && v.trim() !== '')
      .map(([k, v]) => [k, v.trim()])
  );
  const res = await doFetch('/shop/accounts/link', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ organisation, provider, ...keys })
  });
  if (!res.ok) {
    const out = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new PayAccountError(String(out?.error ?? 'error'), res.status);
  }
}
