<script lang="ts">
  // Event builder EV-45, EV-49 (migration 0287): on the organiser's ticket page, the event's refund
  // rule; a refund of any order by its reference; the dashboard (tickets sold and refunded by type,
  // money in by how it was paid, refunds paid and still to pay, booking fees, door sales and
  // arrivals) with EFT and cash refunds marked paid back; and the payout statement as a CSV file
  // and a printable page. The dashboard and statement load only when asked: each look is audited.
  // EV-PAY-c3 (migration 0479): on a co-hosted event each host sees only its own sales; the lead
  // host's dashboard adds each co-host's totals, never their buyers. With `host` (a co-host's
  // organisation, on the co-hosts page) it shows that co-host's own dashboard and statement, and
  // refunds only its orders; the refund rule stays the lead host's.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { hasCardNumber } from '../security/card-numbers';
  import { toCsv } from '../competitions/exports';
  import {
    type PayoutLine,
    payoutRows,
    rand,
    type RefundRule,
    type TicketDashboard
  } from '../competitions/tickets';

  interface Props {
    id: string;
    labels: Record<string, string>;
    host?: string;
  }
  let { id, labels, host }: Props = $props();
  // Ids stay unique when several hosts' books are on one page.
  const sfx = host ? `-${host}` : '';
  const getBoard = () =>
    host
      ? client.rpc<TicketDashboard>('cohost_ticket_dashboard', { p_comp: id, p_org: host })
      : client.rpc<TicketDashboard>('event_ticket_dashboard', { p_comp: id });
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const RULES: RefundRule[] = ['none', 'until_days', 'before_start'];

  let ruleNow = $state<RefundRule>('none');
  let daysNow = $state('7');
  let board = $state<TicketDashboard | null>(null);
  let lines = $state<PayoutLine[] | null>(null);
  let refRef = $state('');
  let refSeats = $state('1');
  let refNote = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
    } catch (err) {
      error =
        err instanceof AccountError && err.message ? err.message : t('comp_event_need_connection');
    } finally {
      busy = false;
    }
  }

  const saveRule = (e: SubmitEvent) => {
    e.preventDefault();
    return run(
      () =>
        client.rpc('set_refund_rule', {
          p_comp: id,
          p_rule: ruleNow,
          p_days: ruleNow === 'until_days' ? Number(daysNow) : null
        }),
      t('comp_tkt_refund_rule_saved')
    );
  };

  const showBoard = () =>
    run(async () => {
      board = await getBoard();
    }, '');

  const refund = (e: SubmitEvent) => {
    e.preventDefault();
    // No card numbers in free text (EV-PAY-e1); the database refuses them too.
    if (hasCardNumber(refNote)) {
      error = t('card_number_refused');
      return;
    }
    if (!window.confirm(t('comp_tkt_refund_sure'))) return;
    return run(async () => {
      const cents = await client.rpc<number>('organiser_refund', {
        p_reference: refRef.trim().toUpperCase(),
        p_seats: Number(refSeats),
        p_note: refNote.trim() || null
      });
      refRef = '';
      refNote = '';
      refSeats = '1';
      if (board) board = await getBoard();
      message = `${t('comp_tkt_refund_made')} ${rand(cents)}`;
    }, '');
  };

  const markDone = (refundId: string) =>
    run(async () => {
      await client.rpc('mark_ticket_refund_done', { p_refund: refundId, p_note: null });
      board = await getBoard();
    }, t('comp_tkt_refund_marked'));

  async function loadLines() {
    lines =
      (await (host
        ? client.rpc<PayoutLine[]>('cohost_payout_lines', { p_comp: id, p_org: host })
        : client.rpc<PayoutLine[]>('event_payout_lines', { p_comp: id }))) ?? [];
    return lines;
  }

  const download = () =>
    run(async () => {
      const text = toCsv(payoutRows(await loadLines()));
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'payout-statement.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, '');

  const printStatement = () =>
    run(async () => {
      await loadLines();
      await Promise.resolve();
      window.print();
    }, '');

  onMount(async () => {
    if (host) return;
    try {
      const r = await client.rpc<{ rule: RefundRule; days: number | null }>('event_refund_rule', {
        p_comp: id
      });
      ruleNow = r.rule;
      daysNow = String(r.days ?? 7);
    } catch {
      // The ticket page shows why it can't load; the form keeps the default.
    }
  });

  const sum = (k: 'gross_cents' | 'fee_cents' | 'net_cents') =>
    (lines ?? []).reduce((n, l) => n + l[k], 0);
</script>

<div class="screen-only">
  <section aria-labelledby={`tkt-refunds-title${sfx}`}>
    <h3 id={`tkt-refunds-title${sfx}`}>{t('comp_tkt_refund_title')}</h3>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if !host}
      <form onsubmit={saveRule} aria-labelledby={`tkt-refunds-title${sfx}`}>
        <fieldset>
          <legend>{t('comp_tkt_refund_rule')}</legend>
          {#each RULES as r (r)}
            <label class="check">
              <input type="radio" bind:group={ruleNow} value={r} />
              {t(`comp_tkt_refund_rule_pick_${r}`)}
            </label>
          {/each}
        </fieldset>
        {#if ruleNow === 'until_days'}
          <label class="field">
            {t('comp_tkt_refund_days')}
            <input bind:value={daysNow} type="number" min="1" max="90" inputmode="numeric" />
          </label>
        {/if}
        <p class="muted">{t('comp_tkt_refund_rule_cancelled')}</p>
        <button type="submit" disabled={busy}>{t('comp_tkt_refund_rule_save')}</button>
      </form>
    {/if}

    <form onsubmit={refund} aria-label={t('comp_tkt_refund_order')}>
      <h4>{t('comp_tkt_refund_order')}</h4>
      <label class="field">
        {t('comp_tkt_reference')}
        <input bind:value={refRef} required autocomplete="off" />
      </label>
      <label class="field">
        {t('comp_tkt_refund_seats')}
        <input bind:value={refSeats} type="number" min="1" max="500" inputmode="numeric" />
      </label>
      <label class="field">
        {t('comp_tkt_refund_note')}
        <input bind:value={refNote} maxlength="200" />
      </label>
      <button type="submit" disabled={busy}>{t('comp_tkt_refund_order')}</button>
    </form>
  </section>

  <section aria-labelledby={`tkt-board-title${sfx}`}>
    <h3 id={`tkt-board-title${sfx}`}>{t('comp_tkt_board_title')}</h3>
    <div class="actions">
      <button type="button" disabled={busy} onclick={showBoard}>{t('comp_tkt_board_show')}</button>
      <button type="button" disabled={busy} onclick={download}>{t('comp_tkt_payout_csv')}</button>
      <button type="button" disabled={busy} onclick={printStatement}>
        {t('comp_tkt_payout_print')}
      </button>
    </div>
    {#if board}
      {#if board.host && (host || (board.cohosts ?? []).length > 0)}
        <p data-testid="ticket-dashboard-host">
          {t('comp_tkt_board_for')} <strong>{board.host}</strong>
        </p>
      {/if}
      <div class="table-wrap" data-testid="ticket-dashboard">
        <table>
          <caption>{t('comp_tkt_types')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('comp_tkt_board_type')}</th>
              <th scope="col">{t('comp_tkt_board_sold')}</th>
              <th scope="col">{t('comp_tkt_board_refunded')}</th>
              <th scope="col">{t('comp_tkt_capacity')}</th>
            </tr>
          </thead>
          <tbody>
            {#each board.types as x (x.name)}
              <tr>
                <th scope="row">{x.name}</th>
                <td>{x.sold}</td>
                <td>{x.refunded}</td>
                <td>{x.capacity}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <dl class="figures">
        <dt>{t('comp_tkt_board_card')}</dt>
        <dd>{rand(board.money.card)}</dd>
        <dt>{t('comp_door_link')}</dt>
        <dd>{rand(board.money.link)}</dd>
        <dt>{t('comp_tkt_board_invoice')}</dt>
        <dd>{rand(board.money.invoice)}</dd>
        <dt>{t('comp_door_cash')}</dt>
        <dd>{rand(board.money.cash)}</dd>
        <dt>{t('comp_door_card_machine')}</dt>
        <dd>{rand(board.money.card_machine)}</dd>
        <dt>{t('comp_tkt_board_refunds_done')}</dt>
        <dd>{rand(board.money.refunded)}</dd>
        <dt>{t('comp_tkt_board_refunds_pending')}</dt>
        <dd>{rand(board.money.refunds_pending)}</dd>
        <dt>{t('comp_tkt_board_fees')}</dt>
        <dd>{rand(board.money.booking_fees)}</dd>
        <dt>{t('comp_tkt_board_door')}</dt>
        <dd>{board.door_sales} ({t('comp_tkt_seats')}: {board.door_seats})</dd>
        <dt>{t('comp_tkt_board_arrived')}</dt>
        <dd data-testid="ticket-arrived">
          {board.arrived} / {board.passes} ({t('comp_tkt_board_no_shows')}:
          {board.passes - board.arrived})
        </dd>
      </dl>
      {#if board.refunds.length > 0}
        <h4>{t('comp_tkt_board_refund_list')}</h4>
        <ul role="list" class="refunds" data-testid="ticket-refunds-organiser">
          {#each board.refunds as r (r.id)}
            <li class="card">
              <code>{r.reference}</code> · {t('comp_tkt_seats')}: {r.seats} · {rand(r.amount_cents)}
              · {t(`comp_tkt_refund_reason_${r.reason}`)} ·
              <strong>{t(`comp_tkt_refund_status_${r.status}`)}</strong>
              {#if r.status === 'pending'}
                <br /><span class="muted">{t(`comp_tkt_refund_method_${r.method}`)}</span>
                {#if r.method === 'eft' || r.method === 'cash' || r.method === 'card_machine'}
                  <button type="button" disabled={busy} onclick={() => r.id && markDone(r.id)}>
                    {t('comp_tkt_refund_mark')}
                  </button>
                {/if}
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if board.cohosts && board.cohosts.length > 0}
        <h4>{t('comp_tkt_board_cohosts')}</h4>
        <p class="muted">{t('comp_tkt_board_cohosts_intro')}</p>
        <div
          class="table-wrap"
          data-testid="ticket-cohost-totals"
          role="region"
          aria-label={t('comp_tkt_board_cohosts')}
          tabindex="0"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{t('comp_tkt_board_cohost')}</th>
                <th scope="col">{t('comp_tkt_seats')}</th>
                <th scope="col">{t('comp_tkt_board_money_in')}</th>
                <th scope="col">{t('comp_tkt_board_refunds_done')}</th>
                <th scope="col">{t('comp_tkt_board_refunds_pending')}</th>
              </tr>
            </thead>
            <tbody>
              {#each board.cohosts as c (c.organisation)}
                <tr>
                  <th scope="row">
                    {c.name}{#if !c.joined}<br /><span class="muted">
                        {t('comp_tkt_board_left')}
                      </span>{/if}
                  </th>
                  <td>{c.seats}</td>
                  <td>{rand(c.money_in)}</td>
                  <td>{rand(c.refunded)}</td>
                  <td>{rand(c.refunds_pending)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  </section>
</div>

{#if lines}
  <div class="print-only" data-testid="payout-statement">
    <h2>{t('comp_tkt_payout_title')}</h2>
    <p>
      {[board?.name ?? '', host ? (board?.host ?? '') : '', new Date().toLocaleDateString('en-ZA')]
        .filter(Boolean)
        .join(' · ')}
    </p>
    <table>
      <thead>
        <tr>
          <th scope="col">{t('comp_tkt_payout_date')}</th>
          <th scope="col">{t('comp_tkt_reference')}</th>
          <th scope="col">{t('comp_tkt_payout_line')}</th>
          <th scope="col">{t('comp_tkt_payout_gross')}</th>
          <th scope="col">{t('comp_tkt_board_fees')}</th>
          <th scope="col">{t('comp_tkt_payout_net')}</th>
        </tr>
      </thead>
      <tbody>
        {#each lines as l, i (i)}
          <tr>
            <td>{l.at.slice(0, 10)}</td>
            <td>{l.reference}</td>
            <td>{t(`comp_tkt_payout_${l.line}`)} · {l.ticket} · {l.seats}</td>
            <td>{rand(l.gross_cents)}</td>
            <td>{rand(l.fee_cents)}</td>
            <td>{rand(l.net_cents)}</td>
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colspan="3">{t('comp_tkt_payout_total')}</th>
          <td>{rand(sum('gross_cents'))}</td>
          <td>{rand(sum('fee_cents'))}</td>
          <td>{rand(sum('net_cents'))}</td>
        </tr>
      </tfoot>
    </table>
  </div>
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
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .refunds {
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .table-wrap {
    overflow-x: auto;
    max-width: 100%;
  }
  input:not([type='radio']) {
    min-height: 44px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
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
