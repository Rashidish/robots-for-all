<script lang="ts">
  // Event builder EV-41 (migration 0284): a ticket order by its link, /competitions/ticket/#T-….token.
  // The link is the buyer's only key when they have no account, so it stays in the page's hash
  // (never sent to a server log) and is kept on this phone. The order's passes show a QR code that
  // changes every 10 seconds (the pass's random ID only), and print as the backup. Without signal
  // the last view kept on this phone is shown. A signed-in adult adds the order to the app: their
  // confirmed email address claims it, and its passes appear in My passes. EV-45 (migration
  // 0287): refunds under the event's rule and seat transfers; a transferred seat's own link,
  // #transfer.<id>.<token>, opens the new holder's ticket.
  import { onDestroy, onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import { keep, kept } from '../competitions/eventday';
  import { type EventPass, PASS_STEP, passCode } from '../competitions/passes';
  import { qrImage } from '../competitions/qr';
  import {
    dbCall,
    keepLink,
    keptLinks,
    linkFromHash,
    rand,
    shopCall,
    TicketError,
    transferFromHash,
    type KeptLink,
    type TicketOrder,
    type TransferLink
  } from '../competitions/tickets';
  import TicketOrderMore from './TicketOrderMore.svelte';
  import TicketSeller from './TicketSeller.svelte';
  import TransferredTicket from './TransferredTicket.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const KEPT = 'rfa-ticket-orders';
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  type Order = TicketOrder & {
    passes?: (EventPass & { seat?: number; used?: boolean; holder?: string | null })[];
  };
  let link = $state<KeptLink | null>(null);
  let transfer = $state<TransferLink | null>(null);
  let ready = $state(false);
  let order = $state<Order | null>(null);
  let savedAt = $state<number | null>(null);
  let others = $state<KeptLink[]>([]);
  let mine = $state<Order[]>([]);
  let token = $state<string | null>(null);
  let shown = $state('');
  let qr = $state('');
  let printQr = $state('');
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  let timer: ReturnType<typeof setInterval> | null = null;

  const current = $derived(order?.passes?.find((p) => p.pass === shown) ?? null);
  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });
  const failed = (err: unknown) =>
    err instanceof TicketError && err.status !== 502 && err.message !== 'error'
      ? err.message
      : t('comp_event_need_connection');

  async function load() {
    if (!link) return;
    error = '';
    try {
      const o = await dbCall<Order | null>('ticket_order_by_link', {
        p_reference: link.reference,
        p_token: link.token
      });
      if (!o) {
        error = t('comp_tkt_order_missing');
        return;
      }
      order = o;
      savedAt = null;
      keepLink(link);
      keep(store(), KEPT, link.reference, o);
    } catch {
      const old = kept<Order>(store(), KEPT, link.reference);
      if (old) {
        order = old.value;
        savedAt = old.at;
      } else error = t('comp_event_offline');
    }
  }

  async function pay() {
    if (!link) return;
    busy = true;
    error = '';
    try {
      const r = await shopCall<{ url: string }>('/shop/tickets/checkout', {
        reference: link.reference,
        token: link.token
      });
      window.location.href = r.url;
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    if (!link || !window.confirm(t('comp_tkt_cancel_sure'))) return;
    busy = true;
    error = '';
    try {
      await dbCall('cancel_ticket_order', { p_reference: link.reference, p_token: link.token });
      message = t('comp_tkt_cancelled_done');
      await load();
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  async function addToApp() {
    if (!token) return;
    busy = true;
    error = '';
    try {
      mine = (await dbCall<Order[]>('my_ticket_orders', {}, token)) ?? [];
      message = mine.some((o) => o.reference === order?.reference)
        ? t('comp_tkt_added')
        : t('comp_tkt_not_added');
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  async function draw() {
    if (!current) return;
    qr = await qrImage(await passCode(current, Date.now()), 8);
  }
  async function show(p: EventPass) {
    shown = p.pass;
    await draw();
  }
  async function print(p: EventPass) {
    shown = p.pass;
    printQr = await qrImage(await passCode(p, 'print'), 6);
    await Promise.resolve();
    window.print();
  }

  async function changed(text: string) {
    await load();
    message = text;
  }

  async function fromHash() {
    transfer = transferFromHash(window.location.hash);
    link = transfer ? null : linkFromHash(window.location.hash);
    order = null;
    shown = '';
    qr = '';
    message = '';
    if (link) await load();
  }

  onMount(async () => {
    token =
      (
        await browserClient()
          .session()
          .catch(() => null)
      )?.accessToken ?? null;
    others = keptLinks();
    ready = true;
    window.addEventListener('hashchange', fromHash);
    await fromHash();
    if (!link && token) {
      try {
        mine = (await dbCall<Order[]>('my_ticket_orders', {}, token)) ?? [];
      } catch {
        mine = [];
      }
    }
    timer = setInterval(() => void draw(), 1_000 * Math.min(PASS_STEP, 5));
  });
  onDestroy(() => {
    window.removeEventListener('hashchange', fromHash);
    if (timer) clearInterval(timer);
  });
</script>

{#if transfer && ready}
  {#key transfer.id}
    <TransferredTicket {labels} link={transfer} {token} />
  {/key}
{:else}
  <div class="screen-only">
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if savedAt}
      <p class="muted">{t('comp_event_saved_at')} {new Date(savedAt).toLocaleTimeString()}</p>
    {/if}

    {#if order}
      <section class="card" data-testid="ticket-order">
        <h2>{order.event}</h2>
        <p>
          <strong>{order.ticket}</strong> · {t('comp_tkt_seats')}: {order.seats}
          {#if order.sponsor}· {t('comp_tkt_sponsor')}{/if}
        </p>
        <p>{t('comp_tkt_reference')}: <code>{order.reference}</code></p>
        {#if order.total_cents > 0}
          <p>{t('comp_tkt_total')}: {rand(order.total_cents)}</p>
          {#if order.total_cents > order.unit_cents * order.seats}
            <p data-testid="ticket-fee">
              {t('comp_tkt_price_each')}: {rand(order.unit_cents)} · {t('comp_tkt_fee_line')}:
              {rand(order.total_cents - order.unit_cents * order.seats)}
            </p>
          {/if}
        {/if}
        {#if order.seller}<p><TicketSeller seller={order.seller} {labels} /></p>{/if}
        <p data-testid="ticket-status">
          <strong>{t(`comp_tkt_status_${order.status}`)}</strong>
          {#if order.status === 'awaiting_payment' && order.expires_at}
            · {t('comp_tkt_expires')} {when(order.expires_at)}
          {/if}
        </p>
        {#if order.status === 'awaiting_payment' && order.pay_method === 'invoice'}
          <p>{t('comp_tkt_invoice_note')}</p>
        {/if}
        {#if order.status === 'awaiting_payment'}
          <div class="actions">
            {#if order.pay_method === 'card' && !order.expired}
              <button type="button" disabled={busy} onclick={pay}>{t('comp_tkt_pay')}</button>
            {/if}
            <button type="button" disabled={busy} onclick={cancel}>
              {t('comp_tkt_cancel_order')}
            </button>
          </div>
        {/if}
        {#if order.sponsor && order.status === 'paid'}
          <p>{t('comp_tkt_sponsor_thanks')}</p>
        {/if}

        {#if order.passes && order.passes.length > 0}
          <h3>{t('comp_tkt_passes')}</h3>
          <ul role="list" class="passes" data-testid="ticket-passes">
            {#each order.passes as p (p.pass)}
              <li>
                <span>
                  {t('comp_pass_ticket')}
                  {p.seat ?? ''}
                  {#if p.holder}· {p.holder}{/if}
                  {#if p.used}· {t('comp_tkt_used')}{/if}
                </span>
                <span class="actions">
                  <button type="button" aria-pressed={shown === p.pass} onclick={() => show(p)}>
                    {t('comp_pass_show')}
                  </button>
                  <button type="button" onclick={() => print(p)}>{t('comp_pass_print')}</button>
                </span>
                {#if shown === p.pass && qr}
                  <div class="code" data-testid="pass-code">
                    <img src={qr} alt={t('comp_pass_qr')} width="264" height="264" />
                    <p class="muted">{t('comp_pass_changes')}</p>
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
          {#if token}
            <button type="button" disabled={busy} onclick={addToApp}>
              {t('comp_tkt_add_app')}
            </button>
            <a href="../passes/">{t('comp_tkt_my_passes')}</a>
          {:else}
            <p class="muted">
              {t('comp_tkt_add_app_about')}
              <a href="/account/">{t('comp_tkt_sign_in')}</a>
            </p>
          {/if}
        {/if}
        {#if link && !savedAt}
          <TicketOrderMore {labels} {order} {link} onchanged={changed} />
        {/if}
        <p class="muted">{t('comp_tkt_link_keep')}</p>
      </section>
    {:else if !link}
      {#if others.length === 0 && mine.length === 0}
        <p data-testid="ticket-none">{t('comp_tkt_none_here')}</p>
      {/if}
      {#if mine.length > 0 || others.length > 0}
        <ul role="list" class="orders" data-testid="ticket-kept">
          {#each mine as o (o.reference)}
            <li><a href={`#${o.reference}.${o.token ?? ''}`}>{o.event} · {o.reference}</a></li>
          {/each}
          {#each others.filter((k) => !mine.some((o) => o.reference === k.reference)) as k (k.reference)}
            <li><a href={`#${k.reference}.${k.token}`}>{k.reference}</a></li>
          {/each}
        </ul>
      {/if}
    {:else if !error}
      <p>{t('comp_loading')}</p>
    {/if}
  </div>
{/if}

{#if order && current && printQr}
  <div class="print-only printed">
    <h2>{order.event}</h2>
    <p>{order.ticket} · {current.seat ?? ''}</p>
    <img src={printQr} alt={t('comp_pass_qr')} width="200" height="200" />
    <p>{t('comp_pass_print_note')}</p>
  </div>
{/if}

<style>
  .passes,
  .orders {
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .passes li {
    display: grid;
    gap: 0.25rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .code img {
    max-width: 100%;
    height: auto;
  }
  code {
    overflow-wrap: anywhere;
  }
  .print-only {
    display: none;
  }
  @media print {
    .screen-only {
      display: none;
    }
    .print-only {
      display: block;
    }
  }
</style>
