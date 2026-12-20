<script lang="ts">
  // Event builder EV-45 (migration 0287): a ticket transferred to someone, by its own link
  // (/competitions/ticket/#transfer.<id>.<token>). The new holder's pass shows a QR code that
  // changes every few seconds and prints as the backup; the last view is kept on this phone for
  // the door without signal. Signed in, the holder adds it to their account (My passes).
  import { onDestroy, onMount } from 'svelte';
  import { keep, kept } from '../competitions/eventday';
  import { type EventPass, PASS_STEP, passCode } from '../competitions/passes';
  import { qrImage } from '../competitions/qr';
  import { dbCall, TicketError, type TransferLink } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
    link: TransferLink;
    token: string | null;
  }
  let { labels, link, token }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const KEPT = 'rfa-ticket-transfers';
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  interface View {
    event: string;
    ticket: string;
    holder: string;
    opens_at: string;
    pass: (EventPass & { seat?: number }) | null;
  }
  let view = $state<View | null>(null);
  let savedAt = $state<number | null>(null);
  let qr = $state('');
  let printQr = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let timer: ReturnType<typeof setInterval> | null = null;

  async function load() {
    error = '';
    try {
      const v = await dbCall<View | null>('ticket_transfer_view', {
        p_id: link.id,
        p_token: link.token
      });
      if (!v) {
        error = t('comp_tkt_order_missing');
        return;
      }
      view = v;
      savedAt = null;
      keep(store(), KEPT, link.id, v);
    } catch {
      const old = kept<View>(store(), KEPT, link.id);
      if (old) {
        view = old.value;
        savedAt = old.at;
      } else error = t('comp_event_offline');
    }
  }

  async function draw() {
    if (view?.pass) qr = await qrImage(await passCode(view.pass, Date.now()), 8);
  }

  async function print() {
    if (!view?.pass) return;
    printQr = await qrImage(await passCode(view.pass, 'print'), 6);
    await Promise.resolve();
    window.print();
  }

  async function claim() {
    if (!token) return;
    busy = true;
    error = '';
    try {
      await dbCall('claim_ticket_transfer', { p_id: link.id, p_token: link.token }, token);
      message = t('comp_tkt_added');
    } catch (err) {
      error =
        err instanceof TicketError && err.status !== 502 && err.message !== 'error'
          ? err.message
          : t('comp_event_need_connection');
    } finally {
      busy = false;
    }
  }

  onMount(async () => {
    await load();
    await draw();
    timer = setInterval(() => void draw(), 1_000 * Math.min(PASS_STEP, 5));
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
  });
</script>

<div class="screen-only">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if savedAt}
    <p class="muted">{t('comp_event_saved_at')} {new Date(savedAt).toLocaleTimeString()}</p>
  {/if}
  {#if view}
    <section class="card" data-testid="ticket-transfer">
      <h2>{view.event}</h2>
      <p><strong>{view.ticket}</strong> · {view.holder}</p>
      {#if view.pass}
        <div class="code" data-testid="pass-code">
          {#if qr}<img src={qr} alt={t('comp_pass_qr')} width="264" height="264" />{/if}
          <p class="muted">{t('comp_pass_changes')}</p>
        </div>
        <div class="actions">
          <button type="button" onclick={print}>{t('comp_pass_print')}</button>
          {#if token}
            <button type="button" disabled={busy} onclick={claim}>{t('comp_tkt_add_app')}</button>
          {/if}
        </div>
        {#if !token}
          <p class="muted">
            {t('comp_tkt_add_app_about')}
            <a href="/account/">{t('comp_tkt_sign_in')}</a>
          </p>
        {/if}
      {:else}
        <p data-testid="ticket-transfer-gone">{t('comp_tkt_transfer_gone')}</p>
      {/if}
      <p class="muted">{t('comp_tkt_link_keep')}</p>
    </section>
  {:else if !error}
    <p>{t('comp_loading')}</p>
  {/if}
</div>

{#if view?.pass && printQr}
  <div class="print-only">
    <h2>{view.event}</h2>
    <p>{view.ticket} · {view.holder}</p>
    <img src={printQr} alt={t('comp_pass_qr')} width="200" height="200" />
    <p>{t('comp_pass_print_note')}</p>
  </div>
{/if}

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .code img {
    max-width: 100%;
    height: auto;
  }
  button {
    min-height: 44px;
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
