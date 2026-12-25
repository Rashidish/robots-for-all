// A host's own payment account (event builder EV-PAY-b): only the provider's own fields go to the
// shop service, with the admin's session; its refusal comes back as an error.
import { describe, expect, it } from 'vitest';
import { KEY_FIELDS, linkPayAccount, PayAccountError } from './pay-account';

describe('linkPayAccount', () => {
  it('sends the provider’s fields only, trimmed, to the shop service', async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
      sent = { url: String(url), init: init ?? {} };
      return Response.json({ linked: true });
    }) as typeof fetch;
    await linkPayAccount(
      'tok',
      'org-1',
      'payfast',
      { merchant_id: ' 10000100 ', merchant_key: 'abc', passphrase: '', secret_key: 'x' },
      f
    );
    if (!sent) throw new Error('nothing sent');
    const { url, init } = sent as { url: string; init: RequestInit };
    expect(url).toBe('/shop/accounts/link');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok');
    expect(JSON.parse(String(init.body))).toEqual({
      organisation: 'org-1',
      provider: 'payfast',
      merchant_id: '10000100',
      merchant_key: 'abc'
    });
  });

  it('throws the shop service’s answer', async () => {
    const f = (async () =>
      Response.json({ error: 'the merchant key' }, { status: 400 })) as typeof fetch;
    await expect(linkPayAccount('tok', 'org-1', 'payfast', {}, f)).rejects.toEqual(
      new PayAccountError('the merchant key', 400)
    );
  });

  it('every provider has its secret fields marked', () => {
    expect(KEY_FIELDS.payfast?.filter((k) => k.secret).map((k) => k.name)).toEqual([
      'merchant_key',
      'passphrase'
    ]);
    expect(KEY_FIELDS.paystack?.filter((k) => k.secret).map((k) => k.name)).toEqual(['secret_key']);
  });
});
