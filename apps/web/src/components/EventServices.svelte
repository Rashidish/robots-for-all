<script lang="ts">
  // Event builder EV-47 (migrations 0288 to 0290): the organiser's event services on
  // /competitions/services/?c=<id>, or #S-… when coming back from the card checkout. The
  // organiser chooses the items and a package, sees the total, and orders by invoice or by card
  // (the shop service). While services are priced, the event opens only once they are paid.
  // EV-53 to EV-55, EV-61: a starter fills the cart; what a choice needs is added with a note,
  // clashes and a second scoring block must be resolved, and blocks that touch children's data
  // show their fixed rules.
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { rand } from '../competitions/tickets';
  import { cartReady, checkCart } from '../../../../packages/events/src/cart';
  import {
    currentQuote,
    itemKey,
    referenceFromHash,
    servicesCheckout,
    type MenuItem,
    type ServicesMenu,
    type StarterCard
  } from '../competitions/services';

  interface Props {
    labels: Record<string, string>;
    starters?: StarterCard[];
  }
  let { labels, starters = [] }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let menu = $state<ServicesMenu | null>(null);
  let chosen = $state<string[]>([]);
  let pkg = $state('');
  let participants = $state('0');
  let tickets = $state('0');
  let method = $state<'invoice' | 'card'>('invoice');
  let changing = $state(false);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let starter = $state('');

  const count = (v: string) => Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
  const cart = $derived(checkCart(chosen));
  const blocked = $derived(
    cart.items.filter((x) => menu?.items.some((i) => i.id === x && !i.allowed) ?? false)
  );
  const ready = $derived(cartReady(cart) && blocked.length === 0);
  const q = $derived(
    menu ? currentQuote(menu, cart.items, pkg || null, count(participants), count(tickets)) : null
  );
  const name = (x: string) => t(itemKey(x));

  function useStarter() {
    const s = starters.find((x) => x.id === starter);
    if (s) chosen = [...s.items];
  }
  const inPackage = (itemId: string) =>
    menu?.packages.find((k) => k.id === pkg)?.items.includes(itemId) ?? false;
  const order = $derived(menu?.order ?? null);
  const showForm = $derived(!order || (order.status === 'awaiting_payment' && changing));

  function priceText(i: MenuItem) {
    if (!menu?.priced || i.price_cents === null || i.basis === 'free') return t('comp_svc_free');
    return `${rand(i.price_cents)} ${t(`comp_svc_basis_${i.basis}`)}`;
  }

  async function load() {
    try {
      menu = await client.rpc<ServicesMenu>('event_services_menu', { p_comp: id });
      const o = menu.order;
      if (o) {
        chosen = o.lines.map((l) => l.id);
        pkg = o.package ?? '';
        participants = String(o.participants);
        tickets = String(o.tickets);
      }
      error = '';
    } catch (err) {
      error =
        err instanceof AccountError && err.status === 401
          ? t('comp_pass_sign_in')
          : err instanceof AccountError && err.status === 403
            ? t('comp_tkt_not_organiser')
            : t('comp_event_need_connection');
    }
  }

  function toggle(itemId: string, on: boolean) {
    chosen = on
      ? [...chosen.filter((x) => x !== itemId), itemId]
      : chosen.filter((x) => x !== itemId);
  }

  async function payByCard(reference: string) {
    const session = await client.session().catch(() => null);
    if (!session) {
      error = t('comp_pass_sign_in');
      return;
    }
    try {
      window.location.assign(await servicesCheckout(session.accessToken, reference));
    } catch (err) {
      error =
        err instanceof Error && err.message === 'card payments are not set up'
          ? t('comp_svc_card_off')
          : t('comp_error');
    }
  }

  async function place(e: SubmitEvent) {
    e.preventDefault();
    if (cart.items.length === 0) {
      error = t('comp_svc_choose_one');
      return;
    }
    if (!ready) return;
    busy = true;
    error = '';
    message = '';
    try {
      const placed = await client.rpc<{ reference: string; status: string; method: string }>(
        'place_event_services_order',
        {
          p_comp: id,
          p: {
            items: cart.items,
            package: pkg || null,
            participants: count(participants),
            tickets: count(tickets)
          },
          p_method: method
        }
      );
      changing = false;
      message = t('comp_svc_ordered');
      await load();
      if (placed.status === 'awaiting_payment' && placed.method === 'card')
        await payByCard(placed.reference);
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    busy = true;
    error = '';
    try {
      await client.rpc('cancel_event_services_order', { p_comp: id });
      message = t('comp_svc_cancelled');
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  async function fromHash() {
    const ref = referenceFromHash(window.location.hash);
    if (!ref) return;
    try {
      const comp = await client.rpc<string | null>('event_services_order_event', {
        p_reference: ref
      });
      if (comp) id = comp;
    } catch {
      // Signed out or offline: the message below says so once the menu fails to load.
    }
  }

  onMount(async () => {
    id = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!id) await fromHash();
    if (!id) {
      error = t('comp_tkt_not_organiser');
      return;
    }
    await load();
    window.addEventListener('hashchange', load);
  });
  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('hashchange', load);
  });
</script>

{#if error}
  <p class="error" role="alert">{error}</p>
{/if}
{#if message}
  <p class="notice" role="status">{message}</p>
{/if}
{#if menu && q}
  {#if !menu.priced}
    <p>{t('comp_svc_not_priced')}</p>
  {/if}
  {#if menu.sponsor}
    <p>{t('comp_svc_sponsor')} <strong>{menu.sponsor}</strong></p>
  {/if}

  {#if order}
    <section class="card" aria-labelledby="svc-order">
      <h2 id="svc-order">{t('comp_svc_your_order')}</h2>
      <p>
        {t('comp_svc_reference')}: <strong>{order.reference}</strong> ·
        {t(`comp_svc_status_${order.status}`)} · {t('comp_svc_total')}: {rand(order.total_cents)}
      </p>
      <ul>
        {#each order.lines as l (l.id)}
          <li>
            {t(itemKey(l.id))}: {l.included ? t('comp_svc_in_package') : rand(l.cents)}
          </li>
        {/each}
      </ul>
      {#if order.status === 'paid'}
        <p>{t('comp_svc_paid_note')}</p>
      {:else}
        {#if order.method === 'invoice'}
          <p>{t('comp_svc_invoice_note')}</p>
        {:else if order.method === 'card'}
          <p>
            <button type="button" disabled={busy} onclick={() => payByCard(order.reference)}>
              {t('comp_svc_pay_now')}
            </button>
          </p>
        {/if}
        <p>
          <button type="button" class="secondary" disabled={busy} onclick={() => (changing = true)}>
            {t('comp_svc_change')}
          </button>
          <button type="button" class="secondary" disabled={busy} onclick={cancel}>
            {t('comp_svc_cancel')}
          </button>
        </p>
      {/if}
    </section>
  {/if}

  {#if showForm}
    {#if starters.length}
      <h2 id="svc-starter">{t('comp_svc_starter')}</h2>
      <div class="row">
        <label>
          {t('comp_svc_starter_pick')}
          <select bind:value={starter}>
            <option value="">{t('comp_svc_starter_none')}</option>
            {#each starters as s (s.id)}
              <option value={s.id}>{s.title}</option>
            {/each}
          </select>
        </label>
        <button type="button" class="secondary" disabled={!starter} onclick={useStarter}>
          {t('comp_svc_starter_use')}
        </button>
      </div>
      {#if starter}
        <p class="muted">{starters.find((s) => s.id === starter)?.about}</p>
      {/if}
    {/if}
    <h2 id="svc-items">{t('comp_svc_items')}</h2>
    <form onsubmit={place}>
      <fieldset aria-labelledby="svc-items">
        {#each [['service', 'comp_svc_services'], ['block', 'comp_svc_blocks']] as [kind, heading] (kind)}
          <h3>{t(heading)}</h3>
          <ul class="plain">
            {#each menu.items.filter((i) => i.kind === kind) as i (i.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    disabled={!i.allowed}
                    checked={cart.items.includes(i.id)}
                    onchange={(e) => toggle(i.id, e.currentTarget.checked)}
                  />
                  {t(itemKey(i.id))}
                </label>
                <span class="muted">
                  · {!i.allowed
                    ? t('comp_svc_not_included')
                    : inPackage(i.id)
                      ? t('comp_svc_in_package')
                      : priceText(i)}
                </span>
              </li>
            {/each}
          </ul>
        {/each}
      </fieldset>
      <div data-testid="cart-checks" aria-live="polite">
        {#if cart.added.length}
          <p>{t('comp_svc_added')}</p>
          <ul>
            {#each cart.added as a (a.id)}
              <li>{name(a.id)} ({t('comp_svc_needed_by')} {name(a.for)})</li>
            {/each}
          </ul>
        {/if}
        {#if blocked.length}
          <p class="error">{t('comp_svc_needs_missing')} {blocked.map(name).join(', ')}</p>
        {/if}
        {#if cart.clashes.length}
          <p class="error">{t('comp_svc_clash')}</p>
          <ul>
            {#each cart.clashes as [a, b] (`${a}-${b}`)}
              <li>{name(a)} · {name(b)}</li>
            {/each}
          </ul>
        {/if}
        {#if cart.scoring.length > 1}
          <p class="error">{t('comp_svc_scoring_many')} {cart.scoring.map(name).join(', ')}</p>
        {/if}
        {#if cart.childData.length}
          <h3>{t('comp_svc_child_title')}</h3>
          <p>{t('comp_svc_child_intro')}</p>
          <ul>
            {#each cart.childData as c (c)}
              <li><strong>{name(c)}</strong>: {t(`comp_svc_child_${c}`)}</li>
            {/each}
          </ul>
        {/if}
      </div>
      {#if menu.packages.length}
        <label>
          {t('comp_svc_package')}
          <select bind:value={pkg}>
            <option value="">{t('comp_svc_no_package')}</option>
            {#each menu.packages as k (k.id)}
              <option value={k.id}>
                {k.name}{menu.priced && k.price_cents !== null ? ` (${rand(k.price_cents)})` : ''}
              </option>
            {/each}
          </select>
        </label>
      {/if}
      <label>
        {t('comp_svc_participants')}
        <input type="number" min="0" max="100000" inputmode="numeric" bind:value={participants} />
      </label>
      <label>
        {t('comp_svc_tickets')}
        <input type="number" min="0" max="100000" inputmode="numeric" bind:value={tickets} />
      </label>
      <dl>
        <dt>{t('comp_svc_subtotal')}</dt>
        <dd>{rand(q.subtotal_cents)}</dd>
        {#if q.discount_cents}
          <dt>{t('comp_svc_discount')}</dt>
          <dd>−{rand(q.discount_cents)}</dd>
        {/if}
        <dt>{t('comp_svc_to_pay')}</dt>
        <dd><strong>{rand(q.to_pay_cents)}</strong></dd>
      </dl>
      {#if q.to_pay_cents > 0}
        <fieldset>
          <legend>{t('comp_svc_pay_how')}</legend>
          <label>
            <input type="radio" name="svc-method" value="invoice" bind:group={method} />
            {t('comp_svc_pay_invoice')}
          </label>
          <label>
            <input type="radio" name="svc-method" value="card" bind:group={method} />
            {t('comp_svc_pay_card')}
          </label>
        </fieldset>
      {/if}
      <button type="submit" disabled={busy || !ready}>{t('comp_svc_order')}</button>
    </form>
  {/if}
  <p><a href="../">{t('comp_svc_back_link')}</a></p>
{/if}
