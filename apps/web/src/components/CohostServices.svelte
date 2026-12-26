<script lang="ts">
  // Event builder EV-PAY-c4 (EV-74; migration 0480): on the event's co-hosts page a joined
  // co-host's organiser orders the event services it adds. The order is billed to the co-host's
  // own organisation at its own prices, never taken from ticket money; an item another host has
  // ordered can't be chosen. The database works out the total again and checks every step.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { rand } from '../competitions/tickets';
  import {
    currentQuote,
    itemKey,
    servicesCheckout,
    type MenuItem,
    type ServicesMenu
  } from '../competitions/services';

  interface Props {
    id: string;
    host: string;
    labels: Record<string, string>;
  }
  let { id, host, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let menu = $state<ServicesMenu | null>(null);
  let chosen = $state<string[]>([]);
  let participants = $state('0');
  let tickets = $state('0');
  let method = $state<'invoice' | 'card' | 'monthly'>('invoice');
  let changing = $state(false);
  let busy = $state(false);
  let error = $state('');
  let message = $state('');

  const count = (v: string) => Math.max(0, Math.min(100000, Math.floor(Number(v) || 0)));
  const q = $derived(
    menu ? currentQuote(menu, chosen, null, count(participants), count(tickets)) : null
  );
  const order = $derived(menu?.order ?? null);
  const showForm = $derived(!order || (order.status === 'awaiting_payment' && changing));
  const fail = (err: unknown) =>
    err instanceof AccountError && err.message ? err.message : t('comp_error');

  function note(i: MenuItem) {
    if (i.taken_by) return `${t('comp_svc_taken_by')} ${i.taken_by}`;
    if (!i.allowed) return t('comp_svc_not_included');
    if (i.licence === 'included') return t('comp_svc_in_licence');
    if (!menu?.priced || i.price_cents === null || i.basis === 'free') return t('comp_svc_free');
    return `${rand(i.price_cents)} ${t(`comp_svc_basis_${i.basis}`)}`;
  }

  async function load() {
    try {
      menu = await client.rpc<ServicesMenu>('cohost_services_menu', { p_comp: id, p_org: host });
      const o = menu.order;
      if (o) {
        chosen = o.lines.map((l) => l.id);
        participants = String(o.participants);
        tickets = String(o.tickets);
      }
    } catch (err) {
      menu = null;
      error =
        err instanceof AccountError && err.status === 403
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
    const items = chosen.filter((x) => menu?.items.some((i) => i.id === x && i.allowed));
    if (items.length === 0) {
      error = t('comp_svc_choose_one');
      return;
    }
    busy = true;
    error = '';
    message = '';
    try {
      const placed = await client.rpc<{ reference: string; status: string; method: string }>(
        'place_cohost_services_order',
        {
          p_comp: id,
          p_org: host,
          p: { items, package: null, participants: count(participants), tickets: count(tickets) },
          p_method: method
        }
      );
      changing = false;
      message = t('comp_svc_ordered');
      await load();
      if (placed.status === 'awaiting_payment' && placed.method === 'card')
        await payByCard(placed.reference);
    } catch (err) {
      error = fail(err);
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    busy = true;
    error = '';
    try {
      await client.rpc('cancel_cohost_services_order', { p_comp: id, p_org: host });
      message = t('comp_svc_cancelled');
      chosen = [];
      await load();
    } catch (err) {
      error = fail(err);
    } finally {
      busy = false;
    }
  }

  onMount(load);
</script>

<div data-testid="cohost-services">
  <p class="muted">{t('comp_host_services_intro')}</p>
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
    {#if order}
      <h3>{t('comp_svc_your_order')}</h3>
      <p>
        {t('comp_svc_reference')}: <strong>{order.reference}</strong> ·
        {t(`comp_svc_status_${order.status}`)} · {t('comp_svc_total')}: {rand(order.total_cents)}
      </p>
      <ul>
        {#each order.lines as l (l.id)}
          <li>{t(itemKey(l.id))}: {rand(l.cents)}</li>
        {/each}
      </ul>
      {#if order.status === 'paid'}
        <p>{t('comp_svc_paid_note')}</p>
      {:else}
        {#if order.method === 'invoice'}
          <p>{t('comp_host_services_invoice_note')}</p>
        {:else if order.method === 'monthly'}
          <p>{t('comp_svc_monthly_note')}</p>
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
    {/if}

    {#if showForm}
      <form onsubmit={place}>
        <fieldset>
          <legend>{t('comp_host_services_add')}</legend>
          <ul class="plain">
            {#each menu.items.filter((i) => i.licence !== 'none') as i (i.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    disabled={!i.allowed}
                    checked={chosen.includes(i.id)}
                    onchange={(e) => toggle(i.id, e.currentTarget.checked)}
                  />
                  {t(itemKey(i.id))}
                </label>
                <span class="muted">· {note(i)}</span>
              </li>
            {/each}
          </ul>
        </fieldset>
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
              <input type="radio" name={`svc-method-${host}`} value="invoice" bind:group={method} />
              {t('comp_svc_pay_invoice')}
            </label>
            <label>
              <input type="radio" name={`svc-method-${host}`} value="card" bind:group={method} />
              {t('comp_svc_pay_card')}
            </label>
            {#if menu.monthly}
              <label>
                <input
                  type="radio"
                  name={`svc-method-${host}`}
                  value="monthly"
                  bind:group={method}
                />
                {t('comp_svc_pay_monthly')}
              </label>
            {/if}
          </fieldset>
        {/if}
        <button type="submit" disabled={busy}>{t('comp_svc_order')}</button>
      </form>
    {/if}
  {/if}
</div>
