<script lang="ts">
  // Event builder EV-39, EV-46, EV-48 (migration 0284): the organiser's tickets for an event on
  // /competitions/tickets/?c=<id>. Ticket types (free, paid with an early-bird price, complimentary),
  // capacity, booking by invoice and Sponsor a ticket; who pays the booking fee; the orders, with
  // invoice bookings marked paid and orders waiting cancelled; complimentary and sponsored tickets
  // given to someone. Paid tickets wait for the legal switches and, for an outside organiser, their
  // own linked payment account: the database says why when they can't be sold yet. EV-FO-b3c
  // (migration 0388): a ticket type can be a Follow ticket (following from home, never entry), and
  // the organiser chooses whether following the event is free or needs one. EV-PAY-a (migration
  // 0470): on an outside organiser's event we take no booking fee from the buyer; the host may add
  // its own, which is the host's money; who pays the fee is chosen on our own events only.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    centsFrom,
    emptyTypeForm,
    formFromType,
    hostBlock,
    rand,
    type TicketOrder,
    type TicketSetup,
    type TicketType,
    type TypeForm,
    typePayload,
    typeProblems
  } from '../competitions/tickets';
  import DoorCashups from './DoorCashups.svelte';
  import TicketMoney from './TicketMoney.svelte';
  import ShareEvent from './ShareEvent.svelte';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let setup = $state<TicketSetup | null>(null);
  let orders = $state<TicketOrder[]>([]);
  let form = $state<TypeForm>(emptyTypeForm());
  let editing = $state(false);
  let problems = $state<string[]>([]);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let give = $state({ type: '', seats: '1', name: '', email: '', sponsored: false });
  let hostFee = $state('');
  // EV-PAY-c1: on a co-hosted event, whose tickets a new type is ('' is the lead host).
  let host = $state('');
  const cohosted = $derived((setup?.hosts ?? []).length > 1);
  const hostName = (h: string | null) =>
    (setup?.hosts ?? []).find((x) => (h === null ? x.lead : x.id === h))?.name ?? '';
  // A type being edited keeps its host, so its own host's block applies.
  const editBlock = $derived(
    setup ? hostBlock(setup, setup.types.find((x) => x.id === form.id)?.host ?? '') : null
  );

  async function saveHostFee() {
    const cents = centsFrom(hostFee === '' ? '0' : hostFee);
    if (cents === null || cents < 0 || cents > 50000) {
      error = t('comp_tkt_host_fee_bad');
      return;
    }
    await run(
      () => client.rpc('set_host_booking_fee', { p_comp: id, p_cents: cents }),
      t('comp_tkt_saved')
    );
  }

  const giveable = $derived(
    (setup?.types ?? []).filter(
      (x) => x.kind === 'complimentary' || (x.kind === 'paid' && x.sponsored_left > 0)
    )
  );

  async function load() {
    try {
      setup = await client.rpc<TicketSetup>('event_ticket_setup', { p_comp: id });
      hostFee = setup.host_fee_cents ? (setup.host_fee_cents / 100).toFixed(2) : '';
      orders = (await client.rpc<TicketOrder[]>('event_ticket_orders', { p_comp: id })) ?? [];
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

  async function save(e: SubmitEvent) {
    e.preventDefault();
    problems = typeProblems(form);
    if (problems.length) return;
    const was = setup?.types.find((x) => x.id === form.id)?.follow ?? false;
    const ok = await run(async () => {
      const saved = await client.rpc<string>('save_ticket_type', {
        p_comp: id,
        p_id: form.id,
        // EV-73: a new type's host, chosen once (the lead host when none is chosen).
        p: { ...typePayload(form), ...(form.id === null && host ? { host } : {}) }
      });
      if (form.follow !== was)
        await client.rpc('set_follow_ticket', { p_type: saved ?? form.id, p_follow: form.follow });
    }, t('comp_tkt_saved'));
    if (ok) {
      form = emptyTypeForm();
      editing = false;
    }
  }

  function edit(x: TicketType) {
    form = formFromType(x);
    problems = [];
    editing = true;
  }

  async function giveTickets(e: SubmitEvent) {
    e.preventDefault();
    const ok = await run(
      () =>
        client.rpc('give_tickets', {
          p_type: give.type,
          p_seats: Number(give.seats),
          p_name: give.name,
          p_email: give.email,
          p_sponsored: give.sponsored
        }),
      t('comp_tkt_given')
    );
    if (ok) give = { type: '', seats: '1', name: '', email: '', sponsored: false };
  }

  const priceText = (x: TicketType) =>
    x.kind === 'paid'
      ? `${rand(x.price_now)}${x.fee_now ? ` + ${rand(x.fee_now)} ${t('comp_tkt_fee')}` : ''}`
      : t(`comp_tkt_kind_${x.kind}`);
  const methodText = (o: TicketOrder) =>
    o.sponsor ? t('comp_tkt_sponsor_order') : t(`comp_tkt_method_${o.pay_method}`);
  const statusText = (o: TicketOrder) =>
    o.expired ? t('comp_tkt_status_expired') : t(`comp_tkt_status_${o.status}`);

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="tickets">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if setup}
    <h2>{setup.name}</h2>
    <ShareEvent {id} name={setup.name} {labels} />
    {#if setup.charge_block}
      <p class="notice" data-testid="charge-block">
        {t('comp_tkt_free_only')} <em>{setup.charge_block}</em>
      </p>
    {:else if !setup.official}
      <form
        class="field"
        onsubmit={(e) => {
          e.preventDefault();
          void saveHostFee();
        }}
      >
        <label>
          {t('comp_tkt_host_fee')}
          <input
            name="host_fee"
            inputmode="decimal"
            bind:value={hostFee}
            disabled={busy}
            data-testid="host-fee"
          />
        </label>
        <p class="muted">{t('comp_tkt_host_fee_note')}</p>
        <button type="submit" disabled={busy}>{t('comp_tkt_host_fee_save')}</button>
      </form>
    {:else}
      <label class="field">
        {t('comp_tkt_fee_payer')}
        <select
          value={setup.fee_paid_by}
          disabled={busy}
          onchange={(e) => {
            const by = e.currentTarget.value;
            void run(
              () => client.rpc('set_ticket_fee_payer', { p_comp: id, p_by: by }),
              t('comp_tkt_saved')
            );
          }}
        >
          <option value="buyer">{t('comp_tkt_fee_buyer')}</option>
          <option value="organiser">{t('comp_tkt_fee_organiser')}</option>
        </select>
      </label>
    {/if}

    <h3>{t('comp_tkt_types')}</h3>
    {#if setup.types.length === 0}
      <p class="muted">{t('comp_tkt_none')}</p>
    {:else}
      <ul class="types" role="list">
        {#each setup.types as x (x.id)}
          <li class="card">
            <strong>{x.name}</strong> · {priceText(x)}
            {#if cohosted}· {hostName(x.host ?? null)}{/if}
            {#if x.follow}· <em>{t('comp_tkt_follow_type')}</em>{/if}
            <br />
            {t('comp_tkt_left')}: {x.left} / {x.capacity}
            {#if x.sponsorable}· {t('comp_tkt_sponsored_left')}: {x.sponsored_left}{/if}
            {#if x.allow_invoice}· {t('comp_tkt_invoice_ok')}{/if}
            {#if !x.open}· <em>{t('comp_tkt_closed')}</em>{/if}
            <div class="actions">
              <button type="button" disabled={busy} onclick={() => edit(x)}>
                {t('comp_tkt_edit')}
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    {#if setup.waiting}
      <p>{t('comp_tkt_waiting')}: {setup.waiting}</p>
    {/if}

    {#if setup.follow_on}
      <fieldset class="card" data-testid="follow-access">
        <legend>{t('comp_tkt_follow_access')}</legend>
        <p class="muted">{t('comp_tkt_follow_access_about')}</p>
        {#each [false, true] as needs (needs)}
          <label class="check">
            <input
              type="radio"
              name="follow-access"
              checked={!!setup.follow_ticket === needs}
              disabled={busy}
              onchange={async () => {
                const ok = await run(
                  () => client.rpc('set_event_follow_access', { p_comp: id, p_ticket: needs }),
                  t('comp_tkt_saved')
                );
                // Refused (no Follow ticket on sale yet): show the choice as it is.
                if (!ok) await load();
              }}
            />
            {needs ? t('comp_tkt_follow_access_ticket') : t('comp_tkt_follow_access_free')}
          </label>
        {/each}
      </fieldset>
    {/if}

    <form class="card" onsubmit={save} aria-labelledby="tkt-form-title">
      <h3 id="tkt-form-title">{editing ? t('comp_tkt_edit_title') : t('comp_tkt_add_title')}</h3>
      {#if problems.length}
        <ul class="error" role="alert">
          {#each problems as p (p)}<li>{t(p)}</li>{/each}
        </ul>
      {/if}
      <label class="field">
        {t('comp_tkt_name')}
        <input bind:value={form.name} maxlength="60" required />
      </label>
      {#if cohosted && !editing}
        <label class="field">
          {t('comp_tkt_host')}
          <select bind:value={host}>
            {#each setup.hosts ?? [] as h (h.id)}
              <option value={h.lead ? '' : h.id}>{h.name}</option>
            {/each}
          </select>
        </label>
        <p class="muted">{t('comp_tkt_host_about')}</p>
        {#if hostBlock(setup, host) && hostBlock(setup, host) !== setup.charge_block}
          <p class="muted">{t('comp_tkt_free_only')} <em>{hostBlock(setup, host)}</em></p>
        {/if}
      {/if}
      <label class="field">
        {t('comp_tkt_kind')}
        <select bind:value={form.kind}>
          <option value="free">{t('comp_tkt_kind_free')}</option>
          <option value="paid" disabled={(editing ? editBlock : hostBlock(setup, host)) !== null}>
            {t('comp_tkt_kind_paid')}
          </option>
          <option value="complimentary">{t('comp_tkt_kind_complimentary')}</option>
        </select>
      </label>
      {#if form.kind === 'paid'}
        <label class="field">
          {t('comp_tkt_price')}
          <input bind:value={form.price} inputmode="decimal" required />
        </label>
        <label class="field">
          {t('comp_tkt_early')}
          <input bind:value={form.early} inputmode="decimal" />
        </label>
        <label class="field">
          {t('comp_tkt_early_until')}
          <input type="datetime-local" bind:value={form.earlyUntil} />
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={form.allowInvoice} />
          {t('comp_tkt_allow_invoice')}
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={form.sponsorable} />
          {t('comp_tkt_sponsorable')}
        </label>
      {/if}
      <label class="field">
        {t('comp_tkt_capacity')}
        <input bind:value={form.capacity} inputmode="numeric" required />
      </label>
      <label class="field">
        {t('comp_tkt_per_order')}
        <input bind:value={form.maxPerOrder} inputmode="numeric" required />
      </label>
      <label class="field">
        {t('comp_tkt_sales_end')}
        <input type="datetime-local" bind:value={form.salesEnd} />
      </label>
      <label class="field">
        {t('comp_tkt_offer_hours')}
        <input bind:value={form.offerHours} inputmode="numeric" required />
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={form.open} />
        {t('comp_tkt_on_sale')}
      </label>
      {#if setup.follow_on}
        <label class="check">
          <input type="checkbox" bind:checked={form.follow} data-testid="tkt-follow" />
          {t('comp_tkt_follow_type_label')}
        </label>
      {/if}
      <div class="actions">
        <button type="submit" disabled={busy}>{t('comp_tkt_save')}</button>
        {#if editing}
          <button
            type="button"
            onclick={() => {
              form = emptyTypeForm();
              editing = false;
              problems = [];
            }}
          >
            {t('comp_tkt_cancel_edit')}
          </button>
        {/if}
      </div>
    </form>

    {#if giveable.length}
      <form class="card" onsubmit={giveTickets} aria-labelledby="tkt-give-title">
        <h3 id="tkt-give-title">{t('comp_tkt_give_title')}</h3>
        <p class="muted">{t('comp_tkt_give_about')}</p>
        <label class="field">
          {t('comp_tkt_kind')}
          <select
            bind:value={give.type}
            required
            onchange={() => {
              give.sponsored = giveable.find((x) => x.id === give.type)?.kind === 'paid';
            }}
          >
            <option value="" disabled>{t('comp_tkt_choose')}</option>
            {#each giveable as x (x.id)}
              <option value={x.id}>
                {x.name}{x.kind === 'paid'
                  ? ` (${t('comp_tkt_sponsored_left')}: ${x.sponsored_left})`
                  : ''}
              </option>
            {/each}
          </select>
        </label>
        <label class="field">
          {t('comp_tkt_seats')}
          <input bind:value={give.seats} inputmode="numeric" required />
        </label>
        <label class="field">
          {t('comp_tkt_buyer_name')}
          <input bind:value={give.name} maxlength="80" required autocomplete="off" />
        </label>
        <label class="field">
          {t('comp_tkt_email')}
          <input type="email" bind:value={give.email} required autocomplete="off" />
        </label>
        <div class="actions">
          <button type="submit" disabled={busy}>{t('comp_tkt_give')}</button>
        </div>
      </form>
    {/if}

    <h3>{t('comp_tkt_orders')}</h3>
    {#if orders.length === 0}
      <p class="muted">{t('comp_tkt_no_orders')}</p>
    {:else}
      <div class="table-wrap" role="region" aria-label={t('comp_tkt_orders')} tabindex="0">
        <table data-testid="ticket-orders">
          <thead>
            <tr>
              <th scope="col">{t('comp_tkt_reference')}</th>
              <th scope="col">{t('comp_tkt_buyer')}</th>
              <th scope="col">{t('comp_tkt_seats')}</th>
              <th scope="col">{t('comp_tkt_total')}</th>
              <th scope="col">{t('comp_tkt_status')}</th>
            </tr>
          </thead>
          <tbody>
            {#each orders as o (o.reference)}
              <tr>
                <th scope="row">{o.reference}<br /><small>{o.ticket}</small></th>
                <td>{o.buyer_name}<br /><small>{o.email}</small></td>
                <td>{o.seats}</td>
                <td>{rand(o.total_cents)}<br /><small>{methodText(o)}</small></td>
                <td>
                  {statusText(o)}
                  {#if o.status === 'awaiting_payment' && o.pay_method === 'invoice'}
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        void run(
                          () =>
                            client.rpc('mark_ticket_invoice_paid', { p_reference: o.reference }),
                          t('comp_tkt_marked')
                        )}
                    >
                      {t('comp_tkt_mark_paid')}
                    </button>
                  {/if}
                  {#if o.status === 'awaiting_payment'}
                    <button
                      type="button"
                      disabled={busy}
                      onclick={() =>
                        void run(
                          () =>
                            client.rpc('cancel_ticket_order', {
                              p_reference: o.reference,
                              p_token: null
                            }),
                          t('comp_tkt_cancelled')
                        )}
                    >
                      {t('comp_tkt_cancel')}
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    <TicketMoney {id} {labels} />
    <DoorCashups {id} {labels} />
  {/if}
</div>

<style>
  .types {
    padding: 0;
    display: grid;
    gap: var(--space-2);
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
  .table-wrap {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 0.25rem 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }
  td button {
    margin-top: 0.25rem;
  }
  input,
  select {
    min-height: 44px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
  }
  input[type='checkbox'] {
    min-height: 24px;
    min-width: 24px;
    width: auto;
  }
</style>
