<script lang="ts">
  // Kit store KS-a3 (spec KS-4): one quote, laid out to print on A4 or save as a PDF from the
  // browser's print dialog. Read from the database by the adult who asked for it; prices, VAT,
  // delivery and the seller's details are as they were when the quote was made. "For" is typed
  // here for the printout only and never sent anywhere.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { rand } from '../store/cart';
  import { expired, type Quote, referenceFromHash } from '../store/quote';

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
    new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(`${language}-ZA`, {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  const today = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);

  let quote = $state<Quote | null>(null);
  let state = $state<'loading' | 'missing' | 'ready'>('loading');
  let forWhom = $state('');
  const storeHref = language === 'en' ? '/store/' : `/${language}/store/`;

  onMount(async () => {
    const reference = referenceFromHash(window.location.hash);
    if (!reference) {
      state = 'missing';
      return;
    }
    try {
      quote = await browserClient().rpc<Quote | null>('quote_view', { p_reference: reference });
      state = quote ? 'ready' : 'missing';
    } catch {
      state = 'missing';
    }
  });
</script>

<h1>{t('quote_title')}{quote ? ` ${quote.reference}` : ''}</h1>
{#if state === 'loading'}
  <p>{t('quote_loading')}</p>
{:else if state === 'missing' || !quote}
  <p role="alert">{t('quote_not_found')}</p>
  <p><a href={storeHref}>{t('quote_back')}</a></p>
{:else}
  {#if expired(quote, today)}
    <p role="alert" class="no-print">{t('quote_expired')}</p>
  {/if}
  <div class="sheet">
    <div class="seller">
      {#if quote.seller.company_name}<p><strong>{quote.seller.company_name}</strong></p>{/if}
      {#if quote.seller.company_address}<p class="address">{quote.seller.company_address}</p>{/if}
      {#if quote.seller.company_email}<p>{quote.seller.company_email}</p>{/if}
      {#if quote.seller.vat_number}<p>{t('quote_vat_number')}: {quote.seller.vat_number}</p>{/if}
    </div>
    <dl class="facts">
      <dt>{t('quote_reference')}</dt>
      <dd>{quote.reference}</dd>
      <dt>{t('quote_date')}</dt>
      <dd>{day(quote.created_at)}</dd>
      <dt>{t('quote_valid_until')}</dt>
      <dd>{day(quote.valid_until)}</dd>
    </dl>
    <label class="for">
      {t('quote_for')}
      <input bind:value={forWhom} maxlength="120" autocomplete="off" />
    </label>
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
          {#each quote.lines as line (line.kit)}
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
      <dd>{money(quote.subtotal_cents)}</dd>
      <dt>{t('store_vat')} ({quote.vat_percent}%)</dt>
      <dd>{money(quote.vat_cents)}</dd>
      <dt>{t('store_delivery')}</dt>
      <dd>{money(quote.delivery_cents)}</dd>
      <dt><strong>{t('store_total')}</strong></dt>
      <dd><strong>{money(quote.total_cents)}</strong></dd>
    </dl>
    {#if quote.seller.delivery_days}
      <p>{t('quote_delivery_days', { days: quote.seller.delivery_days })}</p>
    {/if}
    {#if quote.seller.bank_details}
      <p>{t('quote_pay_with', { reference: quote.reference })}</p>
      <p class="address">{quote.seller.bank_details}</p>
    {/if}
  </div>
  <p class="no-print">
    <button type="button" class="button" onclick={() => window.print()}>{t('quote_print')}</button>
    <a href={storeHref}>{t('quote_back')}</a>
  </p>
{/if}

<style>
  .sheet {
    display: grid;
    gap: 0.75rem;
  }

  .seller p {
    margin: 0;
  }

  .address {
    white-space: pre-line;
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
  }

  .sums {
    max-width: 22rem;
    grid-template-columns: 1fr auto;
  }

  .sums dd {
    text-align: right;
  }

  .for {
    display: grid;
    gap: 0.25rem;
    max-width: 28rem;
  }

  .for input {
    min-height: 2.5rem;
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

  @media print {
    .no-print {
      display: none;
    }

    .for input {
      border: 0;
      border-bottom: 1px solid var(--color-text);
    }
  }
</style>
