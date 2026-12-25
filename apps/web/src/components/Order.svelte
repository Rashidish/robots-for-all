<script lang="ts">
  // Kit store KS-b2 (spec KS-3, KS-4): one order for the adult who placed it, read from the
  // database (order_view). It says what to do next (pay by card, EFT details, purchase order),
  // can be cancelled while it waits for payment, and prints as the invoice once paid (A4 or PDF
  // from the browser's print dialog).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { rand } from '../store/cart';
  import { cardCheckout, nextStep, type Order, orderFromHash, stageKey } from '../store/order';

  interface Props {
    labels: Record<string, string>;
    language: string;
  }
  let { labels, language }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );
  const money = (c: number) => rand(c, language);
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(`${language}-ZA`, {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  const storeHref = language === 'en' ? '/store/' : `/${language}/store/`;

  let order = $state<Order | null>(null);
  let state = $state<'loading' | 'missing' | 'ready'>('loading');
  let busy = $state(false);
  let error = $state('');
  const step = $derived(order ? nextStep(order) : 'none');

  async function load() {
    const reference = orderFromHash(window.location.hash);
    if (!reference) {
      state = 'missing';
      return;
    }
    try {
      order = await browserClient().rpc<Order | null>('order_view', { p_reference: reference });
      state = order ? 'ready' : 'missing';
    } catch {
      state = 'missing';
    }
  }
  onMount(load);

  async function payNow() {
    if (!order) return;
    busy = true;
    error = '';
    try {
      const session = await browserClient().session();
      window.location.assign(
        await cardCheckout(fetch, session?.accessToken ?? '', order.reference)
      );
    } catch {
      error = t('order_pay_failed');
      busy = false;
    }
  }

  async function cancel() {
    if (!order || !window.confirm(t('order_cancel_sure'))) return;
    busy = true;
    error = '';
    try {
      await browserClient().rpc('cancel_my_order', { p_reference: order.reference });
      await load();
    } catch {
      error = t('order_cancel_failed');
    }
    busy = false;
  }
</script>

{#if state === 'loading'}
  <h1>{t('order_title')}</h1>
  <p>{t('order_loading')}</p>
{:else if state === 'missing' || !order}
  <h1>{t('order_title')}</h1>
  <p role="alert">{t('order_not_found')}</p>
  <p><a href={storeHref}>{t('quote_back')}</a></p>
{:else}
  <h1>{order.status === 'paid' ? t('order_invoice') : t('order_title')} {order.reference}</h1>
  <p class={`status status-${order.status}`}>{t(stageKey(order.status, order.stage))}</p>
  {#if order.tracking_number}
    <p class="tracking" data-testid="order-tracking">
      {t('order_tracking', { carrier: order.carrier ?? '', number: order.tracking_number })}
    </p>
  {/if}
  {#if order.sponsored_school}
    <p>{t('order_sponsored_for', { school: order.sponsored_school })}</p>
  {/if}
  {#if step === 'pay_card'}
    <div class="no-print next">
      {#if order.payment === 'pending'}
        <p>{t('order_card_pending')}</p>
        <button type="button" class="button" onclick={load}>{t('order_check_again')}</button>
      {:else if order.payment === 'failed'}
        <p role="alert">{t('order_card_failed')}</p>
      {/if}
      <button type="button" class="button" disabled={busy} onclick={payNow}>
        {t('order_pay_card')}
      </button>
    </div>
  {:else if step === 'pay_eft' || step === 'pay_po'}
    <div class="next">
      {#if step === 'pay_po'}<p>{t('order_po_note', { po: order.po_number ?? '' })}</p>{/if}
      {#if order.seller.bank_details}
        <p>{t('quote_pay_with', { reference: order.reference })}</p>
        <p class="address">{order.seller.bank_details}</p>
      {/if}
    </div>
  {/if}

  <div class="sheet">
    <div class="seller">
      {#if order.seller.company_name}<p><strong>{order.seller.company_name}</strong></p>{/if}
      {#if order.seller.company_address}<p class="address">{order.seller.company_address}</p>{/if}
      {#if order.seller.company_email}<p>{order.seller.company_email}</p>{/if}
      {#if order.seller.vat_number}<p>{t('quote_vat_number')}: {order.seller.vat_number}</p>{/if}
    </div>
    <dl class="facts">
      <dt>{t('quote_reference')}</dt>
      <dd>{order.reference}</dd>
      <dt>{t('quote_date')}</dt>
      <dd>{day(order.created_at)}</dd>
      {#if order.paid_at}
        <dt>{t('order_paid_on')}</dt>
        <dd>{day(order.paid_at)}</dd>
      {/if}
      {#if order.quote_reference}
        <dt>{t('order_quote')}</dt>
        <dd>{order.quote_reference}</dd>
      {/if}
      {#if order.po_number}
        <dt>{t('checkout_po_number')}</dt>
        <dd>{order.po_number}</dd>
      {/if}
      <dt>{t('order_method')}</dt>
      <dd>{t(`order_method_${order.pay_method}`)}</dd>
    </dl>
    {#if order.ship_to}
      <div>
        <h2>{t('checkout_address')}</h2>
        <p class="address">
          {[
            order.ship_to.name,
            order.ship_to.line1,
            order.ship_to.line2,
            order.ship_to.town,
            order.ship_to.province
              ? t(`checkout_province_${order.ship_to.province.toLowerCase()}`)
              : '',
            order.ship_to.postal_code,
            order.ship_to.phone
          ]
            .filter(Boolean)
            .join('\n')}
        </p>
      </div>
    {/if}
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">{t('quote_kit')}</th>
            <th scope="col">{t('quote_qty')}</th>
            <th scope="col">{t('quote_unit')}</th>
            <th scope="col">{t('quote_line_total')}</th>
          </tr>
        </thead>
        <tbody>
          {#each order.lines as line (line.kit)}
            <tr>
              <td>{line.name}</td>
              <td>{line.qty}</td>
              <td>{money(line.price_cents)}</td>
              <td>{money(line.price_cents * line.qty)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <dl class="sums">
      <dt>{t('store_subtotal')}</dt>
      <dd>{money(order.subtotal_cents)}</dd>
      <dt>{t('store_vat')} ({order.vat_percent}%)</dt>
      <dd>{money(order.vat_cents)}</dd>
      <dt>{t('store_delivery')}</dt>
      <dd>{money(order.delivery_cents)}</dd>
      <dt><strong>{t('store_total')}</strong></dt>
      <dd><strong>{money(order.total_cents)}</strong></dd>
    </dl>
    {#if order.status === 'paid' && order.seller.delivery_days}
      <p>{t('quote_delivery_days', { days: order.seller.delivery_days })}</p>
    {/if}
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  <p class="no-print actions">
    <button type="button" class="button" onclick={() => window.print()}>
      {order.status === 'paid' ? t('order_print_invoice') : t('quote_print')}
    </button>
    {#if order.status === 'awaiting_payment'}
      <button type="button" class="link" disabled={busy} onclick={cancel}>
        {t('order_cancel')}
      </button>
    {/if}
    <a href={storeHref}>{t('quote_back')}</a>
  </p>
{/if}

<style>
  .sheet,
  .next {
    display: grid;
    gap: 0.75rem;
  }

  .next {
    background: var(--color-surface-2);
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    margin-bottom: 1rem;
    justify-items: start;
  }

  .seller p {
    margin: 0;
  }

  .address {
    white-space: pre-line;
  }

  .status {
    font-weight: 600;
  }

  .facts,
  .sums {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.25rem 1rem;
    margin: 0;
  }

  .facts dt,
  .sums dt {
    font-weight: 600;
  }

  .facts dd,
  .sums dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sheet > *,
  .tracking {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sums {
    max-width: 22rem;
    grid-template-columns: 1fr auto;
  }

  .sums dd {
    text-align: right;
  }

  h2 {
    font-size: 1.05rem;
    margin: 0;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th,
  td {
    text-align: left;
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
  }

  button.link {
    border: 0;
    background: none;
    padding: 0.5rem 0;
    text-decoration: underline;
    color: inherit;
    cursor: pointer;
  }

  @media print {
    .no-print {
      display: none;
    }
  }
</style>
