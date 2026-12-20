<script lang="ts">
  // Event builder EV-45 (migration 0287): on a ticket order's page, the event's refund rule, the
  // refunds so far, *Ask for a refund* where the rule allows it, and *Transfer* for a seat not used
  // yet: the new holder's name makes a new pass with its own link (the old one stops working),
  // shown as a link and a QR code to send on. The database checks every rule again.
  import { qrImage } from '../competitions/qr';
  import {
    dbCall,
    type KeptLink,
    rand,
    seatChoices,
    TicketError,
    type TicketOrder,
    transferLink
  } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
    order: TicketOrder & { passes?: { pass: string; seat?: number; used?: boolean }[] };
    link: KeptLink;
    onchanged: (message: string) => Promise<void>;
  }
  let { labels, order, link, onchanged }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let seats = $state('1');
  let busy = $state(false);
  let error = $state('');
  let moving = $state<number | null>(null);
  let holder = $state('');
  let sent = $state<{ url: string; qr: string } | null>(null);

  const doorSale = $derived(order.pay_method === 'cash' || order.pay_method === 'card_machine');
  const canAsk = $derived(order.refund_block === null && !doorSale);
  const failed = (err: unknown) =>
    err instanceof TicketError && err.status !== 502 && err.message !== 'error'
      ? err.message
      : t('comp_event_need_connection');

  async function ask() {
    if (!window.confirm(t('comp_tkt_refund_sure'))) return;
    busy = true;
    error = '';
    try {
      const cents = await dbCall<number>('request_ticket_refund', {
        p_reference: link.reference,
        p_token: link.token,
        p_seats: Number(seats)
      });
      seats = '1';
      await onchanged(`${t('comp_tkt_refund_asked')} ${rand(cents)}`);
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  async function transfer(e: SubmitEvent) {
    e.preventDefault();
    if (moving === null) return;
    busy = true;
    error = '';
    try {
      const x = await dbCall<{ id: string; token: string }>('transfer_ticket', {
        p_reference: link.reference,
        p_token: link.token,
        p_seat: moving,
        p_name: holder.trim()
      });
      const url = transferLink(window.location.origin, x);
      sent = { url, qr: await qrImage(url, 6) };
      moving = null;
      holder = '';
      await onchanged(t('comp_tkt_transfer_done'));
    } catch (err) {
      error = failed(err);
    } finally {
      busy = false;
    }
  }

  async function share() {
    if (!sent) return;
    try {
      if (navigator.share) await navigator.share({ title: order.event, url: sent.url });
      else await navigator.clipboard.writeText(sent.url);
    } catch {
      // The person closed the share sheet: nothing to do.
    }
  }
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}

{#if order.status === 'paid' && !order.sponsor && order.total_cents > 0}
  <section aria-labelledby="tkt-refund-title" data-testid="ticket-refunds">
    <h3 id="tkt-refund-title">{t('comp_tkt_refund_title')}</h3>
    <p class="muted">
      {#if order.refund_rule === 'until_days'}
        {t('comp_tkt_refund_rule_until')}
        {order.refund_days}
        {t('comp_tkt_refund_rule_days')}
      {:else if order.refund_rule === 'before_start'}
        {t('comp_tkt_refund_rule_before')}
      {:else}
        {t('comp_tkt_refund_rule_none')}
      {/if}
      {t('comp_tkt_refund_rule_cancelled')}
    </p>
    {#if canAsk && (order.seats_held ?? 0) > 0}
      <div class="actions">
        <label>
          {t('comp_tkt_refund_seats')}
          <select bind:value={seats}>
            {#each seatChoices(order.seats_held ?? 0) as n (n)}
              <option value={String(n)}>{n}</option>
            {/each}
          </select>
        </label>
        <button type="button" disabled={busy} onclick={ask}>{t('comp_tkt_refund_ask')}</button>
      </div>
    {:else if doorSale}
      <p class="muted">{t('comp_tkt_refund_at_door')}</p>
    {/if}
  </section>
{/if}

{#if order.refunds && order.refunds.length > 0}
  <ul role="list" class="refunds" data-testid="ticket-refund-list">
    {#each order.refunds as r (r.created_at)}
      <li>
        {t('comp_tkt_seats')}: {r.seats} · {rand(r.amount_cents)} ·
        {t(`comp_tkt_refund_reason_${r.reason}`)} ·
        <strong>{t(`comp_tkt_refund_status_${r.status}`)}</strong>
        {#if r.status === 'pending'}
          <br /><span class="muted">{t(`comp_tkt_refund_method_${r.method}`)}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

{#if order.status === 'paid' && order.passes && order.passes.some((p) => !p.used)}
  <section aria-labelledby="tkt-transfer-title">
    <h3 id="tkt-transfer-title">{t('comp_tkt_transfer_title')}</h3>
    <p class="muted">{t('comp_tkt_transfer_about')}</p>
    <div class="actions">
      {#each order.passes.filter((p) => !p.used) as p (p.pass)}
        <button
          type="button"
          aria-pressed={moving === p.seat}
          onclick={() => {
            moving = p.seat ?? null;
            sent = null;
          }}
        >
          {t('comp_tkt_transfer')}
          {t('comp_pass_ticket')}
          {p.seat ?? ''}
        </button>
      {/each}
    </div>
    {#if moving !== null}
      <form onsubmit={transfer} aria-labelledby="tkt-transfer-title">
        <label class="field">
          {t('comp_tkt_transfer_name')}
          <input bind:value={holder} required minlength="2" maxlength="80" autocomplete="off" />
        </label>
        <button type="submit" disabled={busy}>{t('comp_tkt_transfer_send')}</button>
      </form>
    {/if}
    {#if sent}
      <div class="sent" data-testid="ticket-transfer-link">
        <p>{t('comp_tkt_transfer_link')}</p>
        <input readonly value={sent.url} aria-label={t('comp_tkt_transfer_link')} />
        <img src={sent.qr} alt={t('comp_tkt_transfer_qr')} width="200" height="200" />
        <button type="button" onclick={share}>{t('comp_tkt_transfer_share')}</button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }
  .refunds {
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  input,
  select {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .sent input {
    width: 100%;
  }
  .sent img {
    max-width: 100%;
    height: auto;
    display: block;
  }
  button {
    min-height: 44px;
  }
</style>
