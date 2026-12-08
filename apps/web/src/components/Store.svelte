<script lang="ts">
  // Kit store KS-a2 (spec KS-1, KS-2, KS-10): the kits on sale and a cart on this device, for
  // adults. A learner signed in on this phone sees no kits, no prices and no cart: only a note to
  // ask an adult (the server also returns no kits to a learner's session). Prices are the
  // server's (before VAT, VAT and one delivery per order); nothing is paid here yet.
  import { onMount } from 'svelte';
  import {
    type Cart,
    cartTotals,
    learnerHere,
    loadKits,
    MAX_QTY,
    rand,
    readCart,
    setQty,
    type StoreKit,
    writeCart
  } from '../store/cart';

  interface Props {
    labels: Record<string, string>;
    language: string;
    /** Catalogue part names, for the "What's in the box" lists. */
    partNames: Record<string, string>;
  }
  let { labels, language, partNames }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );
  const money = (c: number) => rand(c, language);

  type State = 'loading' | 'learner' | 'offline' | 'ready';
  let state = $state<State>('loading');
  let kits = $state<StoreKit[]>([]);
  let cart = $state<Cart>({});
  let only = $state('');
  const totals = $derived(cartTotals(cart, kits));
  const shown = $derived(only ? kits.filter((k) => k.source === only) : kits);
  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  async function load() {
    state = 'loading';
    try {
      kits = await loadKits(fetch);
      state = 'ready';
    } catch {
      state = 'offline';
    }
  }

  onMount(() => {
    let tab: Storage | null = null;
    try {
      tab = window.sessionStorage;
    } catch {
      tab = null;
    }
    if (learnerHere(tab)) {
      state = 'learner';
      return;
    }
    const m = /^#for=([a-z0-9-]{1,60})$/.exec(window.location.hash);
    only = m?.[1] ?? '';
    cart = readCart(storage());
    void load();
  });

  function change(id: string, n: number) {
    cart = setQty(cart, id, n);
    writeCart(storage(), cart);
  }

  const kindName = (k: StoreKit) =>
    k.kind === 'class'
      ? t('store_kind_class', { groups: k.groups ?? 0 })
      : t(`store_kind_${k.kind}`);
</script>

{#if state === 'loading'}
  <p>{t('store_loading')}</p>
{:else if state === 'learner'}
  <p class="store-note">{t('store_learner')}</p>
{:else if state === 'offline'}
  <p role="alert">{t('store_offline')}</p>
  <button type="button" class="button" onclick={load}>{t('store_try_again')}</button>
{:else}
  <p class="store-note">{t('store_free_note')}</p>
  {#if only}
    <p>
      {t('store_for_lesson')}
      <button type="button" class="link" onclick={() => (only = '')}>{t('store_show_all')}</button>
    </p>
  {/if}
  {#if shown.length === 0}
    <p>{t('store_none')}</p>
  {/if}
  <ul class="kits">
    {#each shown as kit (kit.id)}
      <li class="kit" id={`kit-${kit.id}`}>
        <h2>{kit.name}</h2>
        <p class="muted">{kindName(kit)}</p>
        {#if kit.about}<p>{kit.about}</p>{/if}
        <p class="price">
          <strong>{money(kit.price_cents + kit.vat_cents)}</strong>
          <span class="muted">{t('store_incl_vat')}</span>
        </p>
        <details>
          <summary>{t('store_in_box')}</summary>
          <ul>
            {#each kit.parts as p (p.part)}
              <li>{p.qty} × {partNames[p.part] ?? p.part}</li>
            {/each}
          </ul>
        </details>
        {#if kit.status === 'available'}
          {#if cart[kit.id]}
            <p class="in-cart">{t('store_in_cart', { n: cart[kit.id] ?? 0 })}</p>
          {:else}
            <button type="button" class="button" onclick={() => change(kit.id, 1)}>
              {t('store_add')}
            </button>
          {/if}
        {:else}
          <p class="muted">{t(`store_status_${kit.status}`)}</p>
        {/if}
      </li>
    {/each}
  </ul>

  <section class="cart" aria-labelledby="cart-title">
    <h2 id="cart-title">{t('store_cart')}</h2>
    {#if totals.gone.length > 0}
      <p class="store-note">{t('store_gone')}</p>
    {/if}
    {#if totals.lines.length === 0}
      <p>{t('store_cart_empty')}</p>
    {:else}
      <ul class="lines">
        {#each totals.lines as line (line.kit.id)}
          <li>
            <span>{line.kit.name}</span>
            <label>
              <span class="visually-hidden">{t('store_qty', { kit: line.kit.name })}</span>
              <input
                type="number"
                inputmode="numeric"
                min="0"
                max={MAX_QTY}
                value={line.qty}
                onchange={(e) => change(line.kit.id, Number(e.currentTarget.value) || 0)}
              />
            </label>
            <span>{money((line.kit.price_cents + line.kit.vat_cents) * line.qty)}</span>
            <button type="button" class="link" onclick={() => change(line.kit.id, 0)}>
              {t('store_remove')}<span class="visually-hidden"> {line.kit.name}</span>
            </button>
          </li>
        {/each}
      </ul>
      <dl class="sums">
        <dt>{t('store_subtotal')}</dt>
        <dd>{money(totals.subtotal)}</dd>
        <dt>{t('store_vat')}</dt>
        <dd>{money(totals.vat)}</dd>
        <dt>{t('store_delivery')}</dt>
        <dd>{money(totals.delivery)}</dd>
        <dt><strong>{t('store_total')}</strong></dt>
        <dd><strong>{money(totals.total)}</strong></dd>
      </dl>
      <p class="muted">{t('store_pay_soon')}</p>
    {/if}
  </section>
{/if}

<style>
  .store-note {
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
  }

  .kits {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 1rem;
  }

  .kit {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
  }

  .kit h2 {
    margin: 0 0 0.25rem;
    font-size: 1.15rem;
  }

  .price {
    font-size: 1.1rem;
  }

  .lines {
    list-style: none;
    padding: 0;
  }

  .lines li {
    display: grid;
    grid-template-columns: 1fr 4.5rem auto;
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding: 0.4rem 0;
    border-bottom: 1px solid var(--color-border);
  }

  .lines li button {
    grid-column: 1 / -1;
    justify-self: start;
  }

  .lines input {
    width: 4rem;
    min-height: 2.5rem;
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

  .cart {
    margin-top: 1.5rem;
  }

  button.link {
    border: 0;
    background: none;
    padding: 0.5rem 0;
    text-decoration: underline;
    color: inherit;
    cursor: pointer;
  }
</style>
