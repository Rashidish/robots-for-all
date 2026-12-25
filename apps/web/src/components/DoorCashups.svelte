<script lang="ts">
  // Event builder EV-44 (migration 0286): the organiser's door sales on the ticket page: every
  // desk and person, per day, with their figures and cash-up (or none yet), and a link to the door
  // phone. Loaded only when asked, as each look is in the audit log.
  import { AccountError, browserClient } from '../account/client';
  import type { Cashup } from '../competitions/door';
  import { rand } from '../competitions/tickets';

  interface Props {
    id: string;
    labels: Record<string, string>;
  }
  let { id, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  let rows = $state<Cashup[] | null>(null);
  let error = $state('');

  async function load() {
    error = '';
    try {
      rows = (await client.rpc<Cashup[]>('event_door_cashups', { p_id: id })) ?? [];
    } catch (err) {
      error =
        err instanceof AccountError && err.message ? err.message : t('comp_event_need_connection');
    }
  }
</script>

<section aria-labelledby="door-sales-title">
  <h3 id="door-sales-title">{t('comp_door_title')}</h3>
  <p class="muted">{t('comp_door_organiser_about')}</p>
  <p><a href={`../door/?c=${id}`}>{t('comp_door_open')}</a></p>
  <button type="button" onclick={load}>{t('comp_door_show_cashups')}</button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if rows && rows.length === 0}
    <p class="muted">{t('comp_door_none')}</p>
  {:else if rows}
    <ul role="list" class="desks" data-testid="door-cashups">
      {#each rows as r (`${r.day}-${r.desk}-${r.seller}`)}
        <li class="card">
          <strong>{r.desk}</strong>{#if r.host}&nbsp;({r.host}){/if} · {r.seller} · {r.day}
          <br />
          {t('comp_door_fig_tickets')}: {r.figures.tickets} · {t('comp_door_cash')}:
          {rand(r.figures.cash_cents)} · {t('comp_door_card_machine')}:
          {rand(r.figures.card_machine_cents)} · {t('comp_door_link')}:
          {rand(r.figures.link_cents)}
          <br />
          {t('comp_door_expected')}: {rand(r.figures.expected_cash_cents)}
          {#if r.cashup}
            · {t('comp_door_counted')}: {rand(r.cashup.counted_cents)}
            {#if r.cashup.counted_cents !== r.cashup.expected_cents}
              <br /><span class="notice">
                {t('comp_door_cashup_diff')}
                {rand(r.cashup.counted_cents - r.cashup.expected_cents)}: {r.cashup.explanation}
              </span>
            {/if}
          {:else}
            · <em>{t('comp_door_not_cashed_up')}</em>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .desks {
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
</style>
