<script lang="ts">
  // Event builder EV-43, EV-44 (migration 0286): the door phone, /competitions/door/?c=<id>, for the
  // door sales role and organisers. Walk-in tickets: free, cash, the provider's card machine (the
  // slip's reference) or pay by link (a code the buyer scans to pay by card on their own phone; no
  // card details reach us). Cash and card machine sales work without signal: they wait on the phone
  // and are sent later, each kept once. The passes are made at once and the buyers are checked in.
  // The cash box (float, money in and out) and the cash-up at the end of the day, per desk.
  import { onDestroy, onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    asOffline,
    type Cashup,
    deskHost,
    difference,
    type DoorDesk,
    type DoorHost,
    type DoorMethod,
    type DoorSale,
    newId,
    payLink,
    pendingCash,
    pendingSales,
    queueCash,
    queueSale,
    saveDesk,
    savedDesk,
    type SaleResult,
    settleCash,
    settleSales,
    typesForHost
  } from '../competitions/door';
  import { keep, kept } from '../competitions/eventday';
  import { passCode } from '../competitions/passes';
  import { qrImage } from '../competitions/qr';
  import { hasCardNumber } from '../security/card-number';
  import { centsFrom, rand, type TicketType } from '../competitions/tickets';
  import RoleGate from './RoleGate.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const KEPT = 'rfa-door-setup';
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const id = new URLSearchParams(window.location.search).get('c') ?? '';
  const TABS = ['sell', 'cash', 'refund', 'cashup'] as const;
  const KINDS = ['float', 'in', 'out'] as const;

  type DoorType = TicketType & {
    door_price: number;
    door_fee: number;
    /** Why this type's own host can't charge (EV-PAY-c2, migration 0473). */
    charge_block?: string | null;
  };
  interface Setup {
    name: string;
    charge_block: string | null;
    types: DoorType[];
    /** The lead host and each joined co-host, and the desks made so far (EV-PAY-c2). */
    hosts?: DoorHost[];
    desks?: DoorDesk[];
  }
  let setup = $state<Setup | null>(null);
  let savedAt = $state<number | null>(null);
  let desk = $state(savedDesk(store()));
  let tab = $state<(typeof TABS)[number]>('sell');
  let type = $state('');
  let seats = $state('1');
  let method = $state<DoorMethod | 'link'>('cash');
  let note = $state('');
  let name = $state('');
  let email = $state('');
  let busy = $state(false);
  let error = $state('');
  let message = $state('');
  let waiting = $state(0);
  let last = $state<SaleResult | null>(null);
  let codes = $state<string[]>([]);
  let link = $state<{ reference: string; qr: string; total: number; until: string } | null>(null);
  let linkState = $state('');
  let poll: ReturnType<typeof setInterval> | null = null;
  let cashKind = $state<'float' | 'in' | 'out'>('float');
  let cashAmount = $state('');
  let cashNote = $state('');
  let cashup = $state<Cashup | null>(null);
  let counted = $state('');
  let refundRef = $state('');
  let refundSeats = $state('1');
  let refundNote = $state('');
  let explanation = $state('');
  // EV-PAY-c2: on a co-hosted event a desk sells for one host, chosen when the desk is made.
  let hostChoice = $state('');

  const cohosted = $derived((setup?.hosts ?? []).length > 1);
  const madeDesk = $derived((setup?.desks ?? []).find((d) => d.desk === desk.trim()) ?? null);
  const host = $derived(deskHost(setup?.hosts ?? [], setup?.desks ?? [], desk, hostChoice));
  const hostName = $derived(
    (setup?.hosts ?? []).find((x) => (host === null ? x.lead : x.id === host))?.name ?? ''
  );
  const sellable = $derived(setup ? typesForHost(setup.types, host) : []);
  const hostPart = () => (host ? { host } : {});
  const chosen = $derived(sellable.find((x) => x.id === type) ?? null);
  const block = $derived(
    chosen?.charge_block !== undefined ? chosen.charge_block : (setup?.charge_block ?? null)
  );
  $effect(() => {
    if (setup && !sellable.some((x) => x.id === type)) type = sellable[0]?.id ?? '';
  });
  /** A desk used for the first time is made for its host: kept on the phone too. */
  function deskMade() {
    if (setup && !madeDesk && desk.trim())
      setup.desks = [...(setup.desks ?? []), { desk: desk.trim(), host }];
  }
  const unit = $derived(chosen ? chosen.door_price + chosen.door_fee : 0);
  const total = $derived(unit * Number(seats || 0));
  const offlineError = (err: unknown) => !(err instanceof AccountError);
  const refused = (err: unknown) =>
    err instanceof AccountError && err.message ? err.message : t('comp_event_need_connection');

  async function load() {
    try {
      setup = await client.rpc<Setup>('door_sales_setup', { p_id: id });
      savedAt = null;
      keep(store(), KEPT, id, setup);
    } catch (err) {
      const old = kept<Setup>(store(), KEPT, id);
      if (old && offlineError(err)) {
        setup = old.value;
        savedAt = old.at;
      } else error = refused(err);
    }
    if (setup && !type) type = setup.types[0]?.id ?? '';
    waiting = pendingSales(store(), id).length + pendingCash(store(), id).length;
  }

  /** Sends what waits on the phone; returns this sale's answer when it was sent. */
  async function send(mine: string | null): Promise<SaleResult | null> {
    const sales = pendingSales(store(), id);
    let found: SaleResult | null = null;
    if (sales.length) {
      // Sales still waiting from earlier were made without signal; this one is made now.
      const out: DoorSale[] = [
        ...asOffline(sales.filter((s) => s.client_id !== mine)),
        ...sales.filter((s) => s.client_id === mine)
      ];
      const results = await client.rpc<SaleResult[]>('record_door_sales', {
        p_id: id,
        p_sales: out
      });
      settleSales(
        store(),
        id,
        results.map((r) => r.client_id)
      );
      found = results.find((r) => r.client_id === mine) ?? null;
    }
    for (const e of pendingCash(store(), id)) {
      await client.rpc('record_cash_entry', { p_id: id, p: e });
      settleCash(store(), id, e.client_id);
    }
    waiting = pendingSales(store(), id).length + pendingCash(store(), id).length;
    return found;
  }

  async function showPasses(r: SaleResult) {
    codes = [];
    for (const p of r.passes ?? [])
      codes = [...codes, await qrImage(await passCode(p, 'print'), 5)];
  }

  async function sell(e: SubmitEvent) {
    e.preventDefault();
    if (!chosen || !desk.trim()) return;
    error = '';
    message = '';
    last = null;
    codes = [];
    // EV-75: the slip's reference, the buyer's name and email never hold a card number.
    if (hasCardNumber(note) || hasCardNumber(name) || hasCardNumber(email)) {
      error = t('comp_card_number_refused');
      return;
    }
    saveDesk(store(), desk);
    busy = true;
    try {
      if (method === 'link') {
        const r = await client.rpc<{
          reference: string;
          token: string;
          total_cents: number;
          expires_at: string;
        }>('door_sale_link', {
          p_id: id,
          p: {
            type: chosen.id,
            seats: Number(seats),
            desk: desk.trim(),
            name,
            email,
            ...hostPart()
          }
        });
        deskMade();
        link = {
          reference: r.reference,
          qr: await qrImage(payLink(window.location.origin, r.reference, r.token), 6),
          total: r.total_cents,
          until: r.expires_at
        };
        linkState = 'awaiting_payment';
        startPoll(r.reference);
        return;
      }
      const sale: DoorSale = {
        client_id: newId(),
        type: chosen.id,
        seats: Number(seats),
        method: chosen.kind === 'free' ? 'free' : method,
        desk: desk.trim(),
        at: new Date().toISOString(),
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(method === 'card_machine' ? { note: note.trim() } : {}),
        ...hostPart()
      };
      queueSale(store(), id, sale);
      deskMade();
      try {
        const r = await send(sale.client_id);
        if (r?.error) error = r.error;
        else if (r) {
          last = r;
          message = r.over_capacity ? t('comp_door_sold_over') : t('comp_door_sold');
          await showPasses(r);
        }
      } catch (err) {
        if (!offlineError(err)) throw err;
        waiting = pendingSales(store(), id).length + pendingCash(store(), id).length;
        message = t('comp_door_kept');
      }
      seats = '1';
      note = '';
      name = '';
      email = '';
    } catch (err) {
      error = refused(err);
    } finally {
      busy = false;
    }
  }

  function startPoll(reference: string) {
    if (poll) clearInterval(poll);
    poll = setInterval(async () => {
      try {
        const r = await client.rpc<{ status: string; expired: boolean } & SaleResult>(
          'door_sale_state',
          { p_id: id, p_reference: reference }
        );
        linkState = r.expired ? 'expired' : r.status;
        if (r.status !== 'awaiting_payment' || r.expired) {
          if (poll) clearInterval(poll);
          poll = null;
        }
      } catch {
        // No signal for a moment: asked again.
      }
    }, 5_000);
  }

  async function addCash(e: SubmitEvent) {
    e.preventDefault();
    const cents = centsFrom(cashAmount);
    error = '';
    message = '';
    if (!cents || cents <= 0 || !desk.trim()) {
      error = t('comp_door_cash_problem');
      return;
    }
    if (cashKind !== 'float' && cashNote.trim().length < 3) {
      error = t('comp_door_cash_why');
      return;
    }
    if (hasCardNumber(cashNote)) {
      error = t('comp_card_number_refused');
      return;
    }
    saveDesk(store(), desk);
    queueCash(store(), id, {
      client_id: newId(),
      desk: desk.trim(),
      kind: cashKind,
      amount_cents: cents,
      ...(cashNote.trim() ? { note: cashNote.trim() } : {}),
      at: new Date().toISOString(),
      ...hostPart()
    });
    deskMade();
    try {
      await send(null);
      message = t('comp_door_cash_saved');
    } catch (err) {
      if (offlineError(err)) message = t('comp_door_kept');
      else error = refused(err);
    }
    cashAmount = '';
    cashNote = '';
  }

  // EV-45: a door sale refunded at this desk, in cash from the box or on the card machine (as it
  // was paid). Needs signal: the database checks the order and the seats still held.
  async function doorRefund(e: SubmitEvent) {
    e.preventDefault();
    if (!desk.trim() || !refundRef.trim()) return;
    error = '';
    message = '';
    if (hasCardNumber(refundNote)) {
      error = t('comp_card_number_refused');
      return;
    }
    if (!window.confirm(t('comp_door_refund_sure'))) return;
    try {
      const cents = await client.rpc<number>('door_refund', {
        p_id: id,
        p_reference: refundRef.trim().toUpperCase(),
        p_seats: Number(refundSeats),
        p_desk: desk.trim(),
        p_note: refundNote.trim() || null
      });
      message = `${t('comp_door_refund_done')} ${rand(cents)}`;
      refundRef = '';
      refundNote = '';
      refundSeats = '1';
    } catch (err) {
      error = refused(err);
    }
  }

  async function loadCashup() {
    error = '';
    try {
      await send(null).catch(() => null);
      cashup = await client.rpc<Cashup>('my_door_cashup', {
        p_id: id,
        p_desk: desk.trim(),
        p_day: null
      });
    } catch (err) {
      error = refused(err);
    }
  }

  async function closeCashup(e: SubmitEvent) {
    e.preventDefault();
    const cents = centsFrom(counted);
    if (cents === null || !cashup) return;
    error = '';
    if (hasCardNumber(explanation)) {
      error = t('comp_card_number_refused');
      return;
    }
    try {
      const d = await client.rpc<number>('close_door_cashup', {
        p_id: id,
        p_desk: desk.trim(),
        p_day: null,
        p_counted: cents,
        p_explanation: explanation.trim() || null
      });
      message = d === 0 ? t('comp_door_cashup_even') : `${t('comp_door_cashup_diff')} ${rand(d)}`;
      await loadCashup();
    } catch (err) {
      error = refused(err);
    }
  }

  const gap = $derived(
    cashup && centsFrom(counted) !== null ? difference(centsFrom(counted) ?? 0, cashup.figures) : 0
  );

  onMount(() => {
    void load().then(() => send(null).catch(() => null));
    const online = () => void send(null).catch(() => null);
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
  onDestroy(() => {
    if (poll) clearInterval(poll);
  });
</script>

{#if !id}
  <p>{t('comp_tkt_no_event')}</p>
{:else}
  <RoleGate {id} roles={['door_sales']} {labels}>
    <div>
      {#if setup}<h2>{setup.name}</h2>{/if}
      {#if savedAt}
        <p class="muted">{t('comp_event_saved_at')} {new Date(savedAt).toLocaleTimeString()}</p>
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if message}<p role="status">{message}</p>{/if}
      {#if waiting > 0}
        <p class="notice" data-testid="door-waiting">
          {t('comp_door_waiting')}: {waiting}
          <button type="button" onclick={() => void send(null).catch(() => null)}>
            {t('comp_door_send_now')}
          </button>
        </p>
      {/if}
      <label class="field">
        {t('comp_door_desk')}
        <input
          bind:value={desk}
          maxlength="40"
          required
          placeholder={t('comp_door_desk_example')}
        />
      </label>
      {#if cohosted && setup}
        {#if madeDesk}
          <p class="muted" data-testid="door-host">{t('comp_door_host_kept')} {hostName}</p>
        {:else}
          <label class="field">
            {t('comp_door_host')}
            <select bind:value={hostChoice}>
              {#each setup.hosts ?? [] as h (h.id)}
                <option value={h.lead ? '' : h.id}>{h.name}</option>
              {/each}
            </select>
          </label>
          <p class="muted">{t('comp_door_host_about')}</p>
        {/if}
      {/if}
      <div class="tabs" role="group" aria-label={t('comp_door_title')}>
        {#each TABS as x (x)}
          <button
            type="button"
            aria-pressed={tab === x}
            onclick={() => {
              tab = x;
              if (x === 'cashup') void loadCashup();
            }}
          >
            {t(`comp_door_tab_${x}`)}
          </button>
        {/each}
      </div>

      {#if tab === 'sell' && setup}
        {#if sellable.length === 0}
          <p>{t('comp_door_no_types')}</p>
        {:else}
          <form onsubmit={sell} aria-label={t('comp_door_tab_sell')}>
            <label class="field">
              {t('comp_tkt_choose')}
              <select bind:value={type}>
                {#each sellable as x (x.id)}
                  <option value={x.id}>
                    {x.name} · {x.kind === 'free'
                      ? t('comp_tkt_kind_free')
                      : rand(x.door_price + x.door_fee)}
                  </option>
                {/each}
              </select>
            </label>
            {#if chosen}<p class="muted">{t('comp_tkt_left')}: {chosen.left}</p>{/if}
            <label class="field">
              {t('comp_tkt_seats')}
              <input
                type="number"
                min="1"
                max={chosen?.max_per_order ?? 10}
                bind:value={seats}
                required
              />
            </label>
            {#if chosen?.kind === 'paid'}
              {#if block}
                <p class="error" data-testid="door-block">{block}</p>
              {:else}
                <fieldset>
                  <legend>{t('comp_tkt_pay_how')}</legend>
                  <label class="check">
                    <input type="radio" bind:group={method} value="cash" />
                    {t('comp_door_cash')}
                  </label>
                  <label class="check">
                    <input type="radio" bind:group={method} value="card_machine" />
                    {t('comp_door_card_machine')}
                  </label>
                  <label class="check">
                    <input type="radio" bind:group={method} value="link" />
                    {t('comp_door_link')}
                  </label>
                </fieldset>
                {#if method === 'card_machine'}
                  <label class="field">
                    {t('comp_door_slip')}
                    <input bind:value={note} maxlength="80" required />
                  </label>
                {/if}
                <p>
                  {t('comp_tkt_total')}: <strong data-testid="door-total">{rand(total)}</strong>
                </p>
              {/if}
            {/if}
            <details>
              <summary>{t('comp_door_buyer')}</summary>
              <label class="field">
                {t('comp_tkt_your_name')}
                <input bind:value={name} maxlength="80" autocomplete="off" />
              </label>
              <label class="field">
                {t('comp_tkt_email')}
                <input type="email" bind:value={email} autocomplete="off" />
              </label>
            </details>
            <button
              type="submit"
              disabled={busy || !desk.trim() || (chosen?.kind === 'paid' && Boolean(block))}
            >
              {method === 'link' && chosen?.kind === 'paid'
                ? t('comp_door_make_link')
                : t('comp_door_record')}
            </button>
          </form>
        {/if}

        {#if link}
          <section class="card" data-testid="door-link">
            <p>{t('comp_door_link_scan')} · {rand(link.total)}</p>
            <img src={link.qr} alt={t('comp_door_link_qr')} width="240" height="240" />
            <p data-testid="door-link-state">
              <strong>{t(`comp_tkt_status_${linkState}`)}</strong>
              {#if linkState === 'paid'}· {t('comp_door_link_paid')}{/if}
            </p>
            <button type="button" onclick={() => (link = null)}>{t('comp_door_next')}</button>
          </section>
        {/if}

        {#if last}
          <section class="card" data-testid="door-sold">
            <p>
              <code>{last.reference}</code> · {last.ticket} · {t('comp_tkt_seats')}: {last.seats}
              {#if last.total_cents}· {rand(last.total_cents)}{/if}
            </p>
            {#if codes.length}
              <div class="codes">
                {#each codes as c, i (i)}
                  <img src={c} alt={`${t('comp_pass_qr')} ${i + 1}`} width="160" height="160" />
                {/each}
              </div>
              <button type="button" onclick={() => window.print()}>{t('comp_pass_print')}</button>
            {/if}
          </section>
        {/if}
      {/if}

      {#if tab === 'cash'}
        <form onsubmit={addCash} aria-label={t('comp_door_tab_cash')}>
          <fieldset>
            <legend>{t('comp_door_cash_kind')}</legend>
            {#each KINDS as k (k)}
              <label class="check">
                <input type="radio" bind:group={cashKind} value={k} />
                {t(`comp_door_cash_${k}`)}
              </label>
            {/each}
          </fieldset>
          <label class="field">
            {t('comp_door_amount')}
            <input bind:value={cashAmount} inputmode="decimal" required />
          </label>
          <label class="field">
            {t('comp_door_cash_note')}
            <input bind:value={cashNote} maxlength="200" required={cashKind !== 'float'} />
          </label>
          <button type="submit">{t('comp_door_cash_add')}</button>
        </form>
      {/if}

      {#if tab === 'refund'}
        <form onsubmit={doorRefund} aria-label={t('comp_door_tab_refund')}>
          <p class="muted">{t('comp_door_refund_about')}</p>
          <label class="field">
            {t('comp_tkt_reference')}
            <input bind:value={refundRef} required autocomplete="off" autocapitalize="characters" />
          </label>
          <label class="field">
            {t('comp_tkt_refund_seats')}
            <input bind:value={refundSeats} inputmode="numeric" type="number" min="1" max="500" />
          </label>
          <label class="field">
            {t('comp_tkt_refund_note')}
            <input bind:value={refundNote} maxlength="200" />
          </label>
          <button type="submit" disabled={!desk.trim()}>{t('comp_door_refund')}</button>
        </form>
      {/if}

      {#if tab === 'cashup' && cashup}
        <section data-testid="door-cashup">
          <dl class="figures">
            <dt>{t('comp_door_fig_tickets')}</dt>
            <dd>
              {cashup.figures.tickets} ({t('comp_tkt_kind_free')}: {cashup.figures.free_tickets})
            </dd>
            <dt>{t('comp_door_cash')}</dt>
            <dd>{rand(cashup.figures.cash_cents)} ({cashup.figures.cash_sales})</dd>
            <dt>{t('comp_door_card_machine')}</dt>
            <dd>
              {rand(cashup.figures.card_machine_cents)} ({cashup.figures.card_machine_sales})
            </dd>
            <dt>{t('comp_door_link')}</dt>
            <dd>{rand(cashup.figures.link_cents)} ({cashup.figures.link_sales})</dd>
            <dt>{t('comp_door_cash_float')}</dt>
            <dd>{rand(cashup.figures.float_cents)}</dd>
            <dt>{t('comp_door_cash_in')}</dt>
            <dd>{rand(cashup.figures.in_cents)}</dd>
            <dt>{t('comp_door_cash_out')}</dt>
            <dd>{rand(cashup.figures.out_cents)}</dd>
            {#if cashup.figures.refunds}
              <dt>{t('comp_door_refunds')}</dt>
              <dd>
                {rand(cashup.figures.cash_refund_cents ?? 0)} ({t('comp_door_card_machine')}:
                {rand(cashup.figures.card_machine_refund_cents ?? 0)})
              </dd>
            {/if}
            <dt><strong>{t('comp_door_expected')}</strong></dt>
            <dd data-testid="door-expected">
              <strong>{rand(cashup.figures.expected_cash_cents)}</strong>
            </dd>
          </dl>
          {#if cashup.cashup}
            <p class="muted">
              {t('comp_door_cashed_up')}
              {new Date(cashup.cashup.closed_at).toLocaleTimeString()}: {rand(
                cashup.cashup.counted_cents
              )}
            </p>
          {/if}
          <form onsubmit={closeCashup} aria-label={t('comp_door_tab_cashup')}>
            <label class="field">
              {t('comp_door_counted')}
              <input bind:value={counted} inputmode="decimal" required />
            </label>
            {#if gap !== 0}
              <p class="notice">{t('comp_door_cashup_diff')} {rand(gap)}</p>
              <label class="field">
                {t('comp_door_explain')}
                <textarea bind:value={explanation} maxlength="500" required rows="3"></textarea>
              </label>
            {/if}
            <button type="submit">{t('comp_door_cashup_close')}</button>
          </form>
        </section>
      {/if}
    </div>
  </RoleGate>
{/if}

<style>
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
  input:not([type='checkbox']):not([type='radio']),
  select,
  textarea {
    min-height: 44px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
  }
  input[type='radio'] {
    min-height: 24px;
    min-width: 24px;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin: 0;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .codes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .figures {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.25rem var(--space-2);
  }
  .figures dd {
    margin: 0;
    text-align: right;
  }
  code {
    overflow-wrap: anywhere;
  }
</style>
