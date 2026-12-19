import { describe, expect, it } from 'vitest';
import {
  centsFrom,
  dbCall,
  emptyTypeForm,
  formFromType,
  linkFromHash,
  rand,
  shopCall,
  TicketError,
  type TicketType,
  typePayload,
  typeProblems
} from './tickets';

describe('ticket forms', () => {
  it('reads rand amounts and shows them', () => {
    expect(centsFrom('45')).toBe(4500);
    expect(centsFrom('45,5')).toBe(4550);
    expect(centsFrom(' 0.99 ')).toBe(99);
    expect(centsFrom('4.555')).toBeNull();
    expect(centsFrom('abc')).toBeNull();
    expect(rand(123450)).toMatch(/^R 1.234[.,]50$/);
  });

  it('checks a ticket type and builds what the database wants', () => {
    const f = { ...emptyTypeForm(), name: 'Spectator' };
    expect(typeProblems(f)).toEqual([]);
    expect(typePayload(f)).toMatchObject({ kind: 'free', price_cents: 0, allow_invoice: false });
    const paid = { ...f, kind: 'paid' as const, price: '', allowInvoice: true };
    expect(typeProblems(paid)).toEqual(['comp_tkt_problem_price']);
    const early = { ...paid, price: '100', early: '120', earlyUntil: '2027-01-10T09:00' };
    expect(typeProblems(early)).toEqual(['comp_tkt_problem_early']);
    const ok = { ...early, early: '80' };
    expect(typeProblems(ok)).toEqual([]);
    expect(typePayload(ok)).toMatchObject({
      price_cents: 10000,
      early_price_cents: 8000,
      allow_invoice: true
    });
    expect(typeProblems({ ...f, name: 'x', capacity: '0' })).toEqual([
      'comp_tkt_problem_name',
      'comp_tkt_problem_capacity'
    ]);
  });

  it('opens a saved type in the form', () => {
    const t: TicketType = {
      id: 'a',
      name: 'Entry',
      kind: 'paid',
      price_cents: 5000,
      early_price_cents: null,
      early_until: null,
      sales_end: null,
      capacity: 30,
      max_per_order: 4,
      allow_invoice: false,
      sponsorable: true,
      offer_hours: 12,
      open: true,
      price_now: 5000,
      fee_now: 0,
      left: 30,
      sponsored_left: 0,
      on_sale: true
    };
    expect(formFromType(t)).toMatchObject({
      id: 'a',
      price: '50',
      capacity: '30',
      offerHours: '12'
    });
  });

  it('reads the ticket link from the address', () => {
    const token = 'a'.repeat(32);
    expect(linkFromHash(`#T-2026-ABC234.${token}`)).toEqual({ reference: 'T-2026-ABC234', token });
    expect(linkFromHash('#T-2026-ABC234')).toBeNull();
    expect(linkFromHash('#O-2026-ABC234')).toBeNull();
  });
});

describe('ticket calls', () => {
  const answer = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('calls a database function, signed out or as the adult', async () => {
    const seen: [string, RequestInit][] = [];
    const doFetch = (async (url: string, init: RequestInit) => {
      seen.push([url, init]);
      return new Response('[]', { status: 200 });
    }) as unknown as typeof fetch;
    expect(await dbCall('event_tickets', { p_comp: 'x' }, null, doFetch)).toEqual([]);
    await dbCall('my_ticket_orders', {}, 'tok', doFetch);
    expect(seen[0]?.[0]).toBe('/db/rest/v1/rpc/event_tickets');
    expect(JSON.parse(String(seen[0]?.[1].body))).toEqual({ p_comp: 'x' });
    expect((seen[0]?.[1].headers as Record<string, string>).authorization).toBeUndefined();
    expect((seen[1]?.[1].headers as Record<string, string>).authorization).toBe('Bearer tok');
    await expect(
      dbCall('cancel_ticket_order', {}, null, answer(400, { message: 'order not found' }))
    ).rejects.toMatchObject({ message: 'order not found', status: 400 });
  });

  it('refuses a payment link that is not ours or https', async () => {
    expect(
      await shopCall('/shop/tickets', {}, null, answer(200, { url: 'https://pay.example/x' }))
    ).toMatchObject({ url: 'https://pay.example/x' });
    expect(
      await shopCall('/shop/tickets', {}, null, answer(200, { url: '/shop/test-pay?x=1' }))
    ).toMatchObject({ url: '/shop/test-pay?x=1' });
    await expect(
      shopCall('/shop/tickets', {}, null, answer(200, { url: 'javascript:alert(1)' }))
    ).rejects.toBeInstanceOf(TicketError);
    await expect(
      shopCall('/shop/tickets/waitlist', {}, null, answer(409, { error: 'sold out' }))
    ).rejects.toMatchObject({ message: 'sold out', status: 409 });
  });
});
