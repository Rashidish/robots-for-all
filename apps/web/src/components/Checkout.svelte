<script lang="ts">
  // Kit store KS-b2 (spec KS-2, KS-3): checkout for a signed-in adult, from the cart on this
  // phone or from one of their quotes (#quote=<reference>, its prices stand). The browser sends
  // only kit ids and numbers (or the quote's reference), the delivery address and how to pay;
  // create_order prices the order again. Card payments go to the provider's page through the shop
  // service (ADR-0027); card details never come here.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    cartTotals,
    learnerHere,
    loadKits,
    rand,
    readCart,
    type StoreKit,
    writeCart
  } from '../store/cart';
  import {
    addressProblems,
    cardCheckout,
    cleanAddress,
    emptyAddress,
    goodPoNumber,
    type PayMethod,
    PROVINCES,
    quoteFromHash
  } from '../store/order';
  import type { Quote } from '../store/quote';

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
  const base = language === 'en' ? '' : `/${language}`;

  interface Line {
    id: string;
    name: string;
    qty: number;
    each: number;
  }
  type State = 'loading' | 'learner' | 'signed_out' | 'empty' | 'failed' | 'ready';
  let state = $state<State>('loading');
  let lines = $state<Line[]>([]);
  let sums = $state({ subtotal: 0, vat: 0, delivery: 0, total: 0 });
  let quote = $state<string | null>(null);
  let address = $state(emptyAddress());
  let method = $state<PayMethod>('card');
  let po = $state('');
  let problems = $state<string[]>([]);
  let sending = $state(false);
  let error = $state('');
  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  onMount(async () => {
    let tab: Storage | null;
    try {
      tab = window.sessionStorage;
    } catch {
      tab = null;
    }
    if (learnerHere(tab)) {
      state = 'learner';
      return;
    }
    const client = browserClient();
    if (!(await client.session().catch(() => null))) {
      state = 'signed_out';
      return;
    }
    quote = quoteFromHash(window.location.hash);
    try {
      if (quote) {
        const q = await client.rpc<Quote | null>('quote_view', { p_reference: quote });
        if (!q) {
          state = 'failed';
          return;
        }
        lines = q.lines.map((l) => ({
          id: l.kit,
          name: l.name,
          qty: l.qty,
          each: l.price_cents + l.vat_cents
        }));
        sums = {
          subtotal: q.subtotal_cents,
          vat: q.vat_cents,
          delivery: q.delivery_cents,
          total: q.total_cents
        };
      } else {
        const kits: StoreKit[] = await loadKits(fetch);
        const totals = cartTotals(readCart(storage()), kits);
        lines = totals.lines.map((l) => ({
          id: l.kit.id,
          name: l.kit.name,
          qty: l.qty,
          each: l.kit.price_cents + l.kit.vat_cents
        }));
        sums = {
          subtotal: totals.subtotal,
          vat: totals.vat,
          delivery: totals.delivery,
          total: totals.total
        };
      }
      state = lines.length === 0 ? 'empty' : 'ready';
    } catch {
      state = 'failed';
    }
  });

  async function place(event: SubmitEvent) {
    event.preventDefault();
    problems = addressProblems(address);
    if (method === 'po' && !goodPoNumber(po)) problems = [...problems, 'checkout_fix_po'];
    if (problems.length > 0) return;
    sending = true;
    error = '';
    const client = browserClient();
    let reference: string;
    try {
      reference = await client.rpc<string>('create_order', {
        p_items: quote ? null : lines.map((l) => ({ kit: l.id, qty: l.qty })),
        p_quote: quote,
        p_ship_to: cleanAddress(address),
        p_method: method,
        p_po_number: method === 'po' ? po.trim() : null
      });
    } catch (err) {
      error =
        err instanceof AccountError && err.status === 401
          ? t('checkout_signed_out')
          : err instanceof AccountError && err.status < 500
            ? t('checkout_refused', { reason: err.message })
            : t('checkout_failed');
      sending = false;
      return;
    }
    if (!quote) writeCart(storage(), {});
    const orderHref = `${base}/store/order/#${reference}`;
    if (method === 'card') {
      try {
        const session = await client.session();
        const url = await cardCheckout(fetch, session?.accessToken ?? '', reference);
        window.location.assign(url);
        return;
      } catch {
        // The order is made; it can be paid from its page.
      }
    }
    window.location.assign(orderHref);
  }
</script>

<h1>{t('checkout_title')}</h1>
{#if state === 'loading'}
  <p>{t('checkout_loading')}</p>
{:else if state === 'learner'}
  <p class="store-note">{t('store_learner')}</p>
{:else if state === 'signed_out'}
  <p><a href={`${base}/account/`}>{t('checkout_sign_in')}</a></p>
{:else if state === 'empty'}
  <p>{t('store_cart_empty')}</p>
  <p><a href={`${base}/store/`}>{t('quote_back')}</a></p>
{:else if state === 'failed'}
  <p role="alert">{t('checkout_load_failed')}</p>
  <p><a href={`${base}/store/`}>{t('quote_back')}</a></p>
{:else}
  <section aria-labelledby="summary-title">
    <h2 id="summary-title">
      {quote ? t('checkout_from_quote', { reference: quote }) : t('store_cart')}
    </h2>
    <ul class="lines">
      {#each lines as line (line.id)}
        <li><span>{line.qty} × {line.name}</span><span>{money(line.each * line.qty)}</span></li>
      {/each}
    </ul>
    <dl class="sums">
      <dt>{t('store_subtotal')}</dt>
      <dd>{money(sums.subtotal)}</dd>
      <dt>{t('store_vat')}</dt>
      <dd>{money(sums.vat)}</dd>
      <dt>{t('store_delivery')}</dt>
      <dd>{money(sums.delivery)}</dd>
      <dt><strong>{t('store_total')}</strong></dt>
      <dd><strong>{money(sums.total)}</strong></dd>
    </dl>
  </section>

  <form onsubmit={place} novalidate>
    <fieldset>
      <legend>{t('checkout_address')}</legend>
      <p class="muted">{t('checkout_address_note')}</p>
      <label>
        {t('checkout_name')}
        <input bind:value={address.name} maxlength="120" autocomplete="name" required />
      </label>
      <label>
        {t('checkout_street')}
        <input bind:value={address.line1} maxlength="120" autocomplete="address-line1" required />
      </label>
      <label>
        {t('checkout_more')}
        <input bind:value={address.line2} maxlength="120" autocomplete="address-line2" />
      </label>
      <label>
        {t('checkout_town')}
        <input bind:value={address.town} maxlength="120" autocomplete="address-level2" required />
      </label>
      <label>
        {t('checkout_province')}
        <select bind:value={address.province} required>
          <option value="">{t('checkout_choose')}</option>
          {#each PROVINCES as p (p)}
            <option value={p}>{t(`checkout_province_${p.toLowerCase()}`)}</option>
          {/each}
        </select>
      </label>
      <label>
        {t('checkout_postal')}
        <input
          bind:value={address.postal_code}
          inputmode="numeric"
          maxlength="4"
          autocomplete="postal-code"
          required
        />
      </label>
      <label>
        {t('checkout_phone')}
        <input bind:value={address.phone} type="tel" maxlength="20" autocomplete="tel" required />
      </label>
    </fieldset>

    <fieldset>
      <legend>{t('checkout_how')}</legend>
      <label class="choice">
        <input type="radio" bind:group={method} value="card" />
        {t('checkout_card')}
      </label>
      <label class="choice">
        <input type="radio" bind:group={method} value="eft" />
        {t('checkout_eft')}
      </label>
      <label class="choice">
        <input type="radio" bind:group={method} value="po" />
        {t('checkout_po')}
      </label>
      {#if method === 'po'}
        <label>
          {t('checkout_po_number')}
          <input bind:value={po} maxlength="40" autocomplete="off" required />
        </label>
      {/if}
    </fieldset>

    {#if problems.length > 0}
      <ul role="alert" class="problems">
        {#each problems as p (p)}<li>{t(p)}</li>{/each}
      </ul>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <button type="submit" class="button" disabled={sending}>
      {method === 'card' ? t('checkout_place_card') : t('checkout_place')}
    </button>
    <p class="muted">{t('checkout_card_note')}</p>
  </form>
{/if}

<style>
  .store-note {
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
  }

  .lines {
    list-style: none;
    padding: 0;
  }

  .lines li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--color-border);
  }

  .sums {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.25rem 1rem;
    max-width: 20rem;
  }

  .sums dd {
    margin: 0;
    text-align: right;
  }

  form {
    display: grid;
    gap: 1rem;
    margin-top: 1rem;
  }

  fieldset {
    display: grid;
    gap: 0.6rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
  }

  fieldset label {
    display: grid;
    gap: 0.25rem;
  }

  fieldset input:not([type='radio']),
  select {
    min-height: 2.75rem;
    max-width: 28rem;
  }

  label.choice {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2.75rem;
  }

  .problems {
    margin: 0;
  }
</style>
