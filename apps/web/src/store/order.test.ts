import { describe, expect, it } from 'vitest';
import {
  addressProblems,
  cardCheckout,
  cleanAddress,
  stageKey,
  emptyAddress,
  goodPoNumber,
  nextStep,
  orderFromHash,
  quoteFromHash
} from './order';

const good = {
  ...emptyAddress(),
  name: ' Thandi Mokoena ',
  line1: '12 School Road',
  town: 'Soweto',
  province: 'GP',
  postal_code: '1804',
  phone: '082 123 4567'
};

describe('checkout address', () => {
  it('passes a full South African address and trims it, leaving out empty fields', () => {
    expect(addressProblems(good)).toEqual([]);
    expect(cleanAddress(good)).toEqual({
      name: 'Thandi Mokoena',
      line1: '12 School Road',
      town: 'Soweto',
      province: 'GP',
      postal_code: '1804',
      phone: '082 123 4567'
    });
  });

  it('names each thing to fix', () => {
    expect(addressProblems(emptyAddress())).toEqual([
      'checkout_fix_address',
      'checkout_fix_province',
      'checkout_fix_postal',
      'checkout_fix_phone'
    ]);
    expect(addressProblems({ ...good, phone: '+27 82 123 4567' })).toEqual([]);
    expect(addressProblems({ ...good, postal_code: '180' })).toEqual(['checkout_fix_postal']);
  });

  it('checks purchase order numbers', () => {
    expect(goodPoNumber('PO-2026/17')).toBe(true);
    expect(goodPoNumber('')).toBe(false);
    expect(goodPoNumber('PO<1>')).toBe(false);
  });
});

describe('references and next steps', () => {
  it('reads order and quote references from the address', () => {
    expect(orderFromHash('#o-2026-abc234')).toBe('O-2026-ABC234');
    expect(orderFromHash('#Q-2026-ABC234')).toBeNull();
    expect(quoteFromHash('#quote=Q-2026-ABC234')).toBe('Q-2026-ABC234');
    expect(quoteFromHash('')).toBeNull();
  });

  it('says what the adult can do', () => {
    expect(nextStep({ status: 'awaiting_payment', pay_method: 'card' })).toBe('pay_card');
    expect(nextStep({ status: 'awaiting_payment', pay_method: 'po' })).toBe('pay_po');
    expect(nextStep({ status: 'paid', pay_method: 'card' })).toBe('none');
  });
});

describe('card checkout', () => {
  it('asks the shop service with the session and takes only our own or an https link', async () => {
    let auth = '';
    const ok = (async (_u: RequestInfo | URL, init?: RequestInit) => {
      auth = new Headers(init?.headers).get('authorization') ?? '';
      return Response.json({ url: '/shop/test-pay?s=1' });
    }) as typeof fetch;
    expect(await cardCheckout(ok, 'tok', 'O-2026-ABC234')).toBe('/shop/test-pay?s=1');
    expect(auth).toBe('Bearer tok');
    const bad = (async () => Response.json({ url: 'javascript:alert(1)' })) as typeof fetch;
    await expect(cardCheckout(bad, 'tok', 'O-2026-ABC234')).rejects.toThrow();
    const down = (async () => new Response(null, { status: 503 })) as typeof fetch;
    await expect(cardCheckout(down, 'tok', 'O-2026-ABC234')).rejects.toThrow('503');
  });
});

describe('where an order is on its way (KS-c1)', () => {
  it('shows the status until paid, then the delivery step', () => {
    expect(stageKey('awaiting_payment', 'awaiting_payment')).toBe('order_status_awaiting_payment');
    expect(stageKey('paid', undefined)).toBe('order_status_paid');
    expect(stageKey('paid', 'to_send')).toBe('order_stage_to_send');
    expect(stageKey('paid', 'on_the_way')).toBe('order_stage_on_the_way');
    expect(stageKey('cancelled', 'cancelled')).toBe('order_status_cancelled');
  });
});
