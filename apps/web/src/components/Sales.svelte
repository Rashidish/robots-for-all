<script lang="ts">
  // Event builder EV-58 (EV-k3g; migration 0302): an event's merchandise and donations on
  // /competitions/sales/?c=<id>, for signed-in adults only. Adults pick items and a donation, the
  // database prices the order and the shop service takes the card payment; orders are collected
  // at the desk. The organiser adds items, switches donations on, sees totals and marks orders
  // collected. Nothing can be paid until the payments legal switch is on (the database checks).
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { hasCardNumber } from '../security/card-numbers';
  import { rand } from '../competitions/tickets';
  import {
    basketCents,
    type BasketLine,
    basketProblems,
    donationCents,
    emptyItemForm,
    formFromItem,
    itemPayload,
    itemProblems,
    type ItemForm,
    lineText,
    type MerchItem,
    orderLines,
    saleReferenceFromHash,
    type Sales,
    salesCheckout
  } from '../competitions/sales';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let data = $state<Sales | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let basket = $state<Record<string, BasketLine>>({});
  let donation = $state('');
  let problems = $state<string[]>([]);
  let form = $state<ItemForm>(emptyItemForm());
  let formProblems = $state<string[]>([]);
  let giveOn = $state(false);
  let giveNote = $state('');

  const onSale = $derived((data?.items ?? []).filter((i) => i.on_sale));
  const basketTotal = $derived(basketCents(onSale, basket) + (donationCents(donation) ?? 0));

  async function load() {
    try {
      if ((await client.session().catch(() => null)) === null) {
        error = t('comp_sale_sign_in');
        return;
      }
      data = await client.rpc<Sales | null>('event_sales', { p_comp: id });
      if (!data) {
        error = t('comp_sale_none');
        return;
      }
      giveOn = data.donations_on;
      giveNote = data.donation_note ?? '';
      const next: Record<string, BasketLine> = {};
      for (const i of data.items) next[i.id] = basket[i.id] ?? { qty: 0, size: '' };
      basket = next;
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
      return true;
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function payByCard(reference: string) {
    const session = await client.session().catch(() => null);
    if (!session) {
      error = t('comp_sale_sign_in');
      return;
    }
    try {
      window.location.assign(await salesCheckout(session.accessToken, reference));
    } catch (err) {
      error =
        err instanceof Error && err.message === 'card payments are not set up'
          ? t('comp_sale_card_off')
          : t('comp_error');
    }
  }

  async function order(e: SubmitEvent) {
    e.preventDefault();
    problems = basketProblems(onSale, basket, donation);
    if (problems.length) return;
    busy = true;
    error = '';
    message = '';
    try {
      const o = await client.rpc<{ reference: string }>('sale_order_create', {
        p_comp: id,
        p_lines: orderLines(onSale, basket),
        p_donation_cents: donationCents(donation) ?? 0
      });
      donation = '';
      await payByCard(o.reference);
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  const cancel = (reference: string) =>
    run(
      () => client.rpc('cancel_sale_order', { p_reference: reference }),
      t('comp_sale_cancelled')
    );

  async function saveItem(e: SubmitEvent) {
    e.preventDefault();
    formProblems = itemProblems(form);
    if (formProblems.length) return;
    const ok = await run(
      () => client.rpc('save_merch_item', { p_comp: id, p_id: form.id, p: itemPayload(form) }),
      t('comp_sale_item_saved')
    );
    if (ok) form = emptyItemForm();
  }

  const edit = (i: MerchItem) => {
    form = formFromItem(i);
    formProblems = [];
  };

  async function saveDonations(e: SubmitEvent) {
    e.preventDefault();
    // No card numbers in free text (EV-PAY-e1); the database refuses them too.
    if (hasCardNumber(giveNote)) {
      error = t('card_number_refused');
      return;
    }
    await run(
      () =>
        client.rpc('set_event_donations', { p_comp: id, p_on: giveOn, p_note: giveNote.trim() }),
      t('comp_sale_give_saved')
    );
  }

  const collected = (reference: string, on: boolean) =>
    run(
      () => client.rpc('mark_sale_collected', { p_reference: reference, p_collected: on }),
      on ? t('comp_sale_marked_collected') : t('comp_sale_marked_not_collected')
    );

  async function fromHash() {
    const ref = saleReferenceFromHash(window.location.hash);
    if (!ref) return;
    try {
      const comp = await client.rpc<string | null>('sale_order_event', { p_reference: ref });
      if (comp) id = comp;
    } catch {
      // Signed out or offline: the message below says so once the shop fails to load.
    }
  }

  onMount(async () => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (/^[0-9a-f-]{36}$/.test(asked)) id = asked;
    else await fromHash();
    if (!id) {
      error = t('comp_sale_no_event');
      return;
    }
    await load();
    window.addEventListener('hashchange', load);
  });
  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('hashchange', load);
  });
</script>

<div class="sales">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if data}
    <h2>{data.name}</h2>
    {#if data.charge_block}
      <p class="muted" data-testid="sale-closed">{t('comp_sale_closed')}</p>
    {/if}

    {#if onSale.length || data.donations_on}
      <form class="card" onsubmit={order} aria-labelledby="sale-buy-title" data-testid="sale-buy">
        <h3 id="sale-buy-title">{t('comp_sale_buy_title')}</h3>
        {#if onSale.length}
          <p class="muted">{t('comp_sale_collect_note')}</p>
          <ul class="plain list">
            {#each onSale as i (i.id)}
              {@const line = basket[i.id]}
              <li class="card">
                <h4>{i.name}</h4>
                <p>{rand(i.price_cents)}</p>
                {#if i.about}<p class="muted">{i.about}</p>{/if}
                {#if i.left !== null}
                  <p class="muted">{t('comp_sale_left')}: {i.left}</p>
                {/if}
                {#if line}
                  <div class="row-item">
                    <label class="field">
                      <span>{t('comp_sale_qty')}</span>
                      <input
                        type="number"
                        min="0"
                        max="20"
                        inputmode="numeric"
                        bind:value={line.qty}
                        data-testid="sale-qty"
                      />
                    </label>
                    {#if i.sizes.length}
                      <label class="field">
                        <span>{t('comp_sale_size')}</span>
                        <select bind:value={line.size} data-testid="sale-size">
                          <option value="">{t('comp_sale_size_pick')}</option>
                          {#each i.sizes as s (s)}<option value={s}>{s}</option>{/each}
                        </select>
                      </label>
                    {/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if data.donations_on}
          <h4>{t('comp_sale_give_title')}</h4>
          {#if data.donation_note}<p>{data.donation_note}</p>{/if}
          <label class="field">
            <span>{t('comp_sale_give_amount')}</span>
            <input inputmode="decimal" bind:value={donation} data-testid="sale-give" />
          </label>
        {/if}
        <p><strong>{t('comp_sale_total')}: {rand(basketTotal)}</strong></p>
        {#each problems as p (p)}<p class="error">{t(p)}</p>{/each}
        <div class="actions">
          <button type="submit" disabled={busy || data.charge_block !== null}>
            {t('comp_sale_order')}
          </button>
        </div>
      </form>
    {:else if !data.can_edit}
      <p class="muted">{t('comp_sale_nothing_yet')}</p>
    {/if}

    {#if data.mine.length}
      <section class="card" aria-labelledby="sale-mine-title" data-testid="sale-mine">
        <h3 id="sale-mine-title">{t('comp_sale_mine')}</h3>
        <ul class="plain list">
          {#each data.mine as o (o.reference)}
            <li>
              <h4>{o.reference}</h4>
              {#each o.lines as l (l.item + (l.size ?? ''))}<p>{lineText(l)}</p>{/each}
              {#if o.donation_cents}<p>{t('comp_sale_gift')}: {rand(o.donation_cents)}</p>{/if}
              <p>
                {rand(o.total_cents)} ·
                {o.status === 'paid'
                  ? o.collected
                    ? t('comp_sale_collected')
                    : t('comp_sale_paid')
                  : t('comp_sale_waiting')}
              </p>
              {#if o.status === 'awaiting_payment'}
                <div class="actions">
                  <button
                    type="button"
                    disabled={busy || data.charge_block !== null}
                    onclick={() => payByCard(o.reference)}
                  >
                    {t('comp_sale_pay')}
                  </button>
                  <button type="button" disabled={busy} onclick={() => cancel(o.reference)}>
                    {t('comp_sale_cancel')}
                  </button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if data.can_edit}
      {#if data.totals}
        <section class="card" aria-labelledby="sale-totals-title" data-testid="sale-totals">
          <h3 id="sale-totals-title">{t('comp_sale_totals')}</h3>
          <p>{t('comp_sale_orders')}: {data.totals.orders}</p>
          <p>{t('comp_sale_merch_total')}: {rand(data.totals.merch_cents)}</p>
          <p>{t('comp_sale_give_total')}: {rand(data.totals.donation_cents)}</p>
        </section>
      {/if}
      {#if data.orders?.length}
        <section class="card" aria-labelledby="sale-orders-title" data-testid="sale-orders">
          <h3 id="sale-orders-title">{t('comp_sale_to_collect')}</h3>
          <ul class="plain list">
            {#each data.orders as o (o.reference)}
              <li>
                <h4>{o.reference} · {o.buyer}</h4>
                {#each o.lines as l (l.item + (l.size ?? ''))}<p>{lineText(l)}</p>{/each}
                {#if o.donation_cents}<p>{t('comp_sale_gift')}: {rand(o.donation_cents)}</p>{/if}
                {#if o.lines.length}
                  <button
                    type="button"
                    disabled={busy}
                    onclick={() => collected(o.reference, !o.collected)}
                  >
                    {o.collected ? t('comp_sale_undo_collected') : t('comp_sale_mark_collected')}
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      {#if data.merch_on}
        <section class="card" aria-labelledby="sale-items-title" data-testid="sale-items">
          <h3 id="sale-items-title">{t('comp_sale_items')}</h3>
          {#if data.items.length}
            <ul class="plain list">
              {#each data.items as i (i.id)}
                <li class="row-item">
                  <span>
                    {i.name} · {rand(i.price_cents)}{i.on_sale ? '' : ` · ${t('comp_sale_off')}`}
                  </span>
                  <button type="button" disabled={busy} onclick={() => edit(i)}>
                    {t('comp_sale_edit')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <form onsubmit={saveItem} data-testid="sale-item-form">
            <h4>{form.id ? t('comp_sale_item_change') : t('comp_sale_item_add')}</h4>
            <label class="field">
              <span>{t('comp_sale_item_name')}</span>
              <input bind:value={form.name} maxlength="60" />
            </label>
            <label class="field">
              <span>{t('comp_sale_item_about')}</span>
              <input bind:value={form.about} maxlength="200" />
            </label>
            <label class="field">
              <span>{t('comp_sale_item_price')}</span>
              <input bind:value={form.price} inputmode="decimal" />
            </label>
            <label class="field">
              <span>{t('comp_sale_item_stock')}</span>
              <input bind:value={form.stock} inputmode="numeric" />
            </label>
            <label class="field">
              <span>{t('comp_sale_item_sizes')}</span>
              <input bind:value={form.sizes} />
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={form.on_sale} />
              <span>{t('comp_sale_item_on_sale')}</span>
            </label>
            {#each formProblems as p (p)}<p class="error">{t(p)}</p>{/each}
            <div class="actions">
              <button type="submit" disabled={busy}>{t('comp_sale_item_save')}</button>
              {#if form.id}
                <button type="button" onclick={() => (form = emptyItemForm())}>
                  {t('comp_sale_item_new')}
                </button>
              {/if}
            </div>
          </form>
        </section>
      {/if}
      {#if data.donations_set}
        <form
          class="card"
          onsubmit={saveDonations}
          aria-labelledby="sale-give-set-title"
          data-testid="sale-give-form"
        >
          <h3 id="sale-give-set-title">{t('comp_sale_give_title')}</h3>
          <label class="check">
            <input type="checkbox" bind:checked={giveOn} />
            <span>{t('comp_sale_give_on')}</span>
          </label>
          <label class="field">
            <span>{t('comp_sale_give_note')}</span>
            <input bind:value={giveNote} maxlength="200" />
          </label>
          <div class="actions">
            <button type="submit" disabled={busy}>{t('comp_sale_give_save')}</button>
          </div>
        </form>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .list {
    display: grid;
    gap: var(--space-2);
  }
  .list h4 {
    margin-block: 0 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  input,
  select,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .field input,
  select {
    width: 100%;
  }
  .row-item {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }
</style>
