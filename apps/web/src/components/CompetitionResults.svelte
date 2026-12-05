<script lang="ts">
  // Competitions CPT-5 (spec CP-11, CP-13): for a competition's organisers, once it has closed:
  // decide appeals, then confirm the results (every entrant gets a certificate: taking part or a
  // place). Reopening takes the certificates' codes back. The database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import CompetitionReruns from './CompetitionReruns.svelte';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface State {
    closed: boolean;
    confirmed_at: string | null;
    flagged: number;
    appeals_waiting: number;
    awards: number;
    /** Simulator entries waiting for their rerun, and runs to check (CPT-2b). */
    reruns_waiting?: number;
    reruns_to_check?: number;
  }
  interface Appeal {
    id: string;
    entrant: string;
    reason: string;
    lodged_at: string;
    outcome: 'upheld' | 'dismissed' | null;
    decision: string | null;
  }
  let info = $state<State | null>(null);
  const reruns = $derived((info?.reruns_waiting ?? 0) + (info?.reruns_to_check ?? 0));
  let appeals = $state<Appeal[]>([]);
  let decisions = $state<Record<string, string>>({});
  let reason = $state('');
  let busy = $state(false);
  let error = $state('');

  async function load() {
    [info = null] = await client.rpc<State[]>('competition_results_state', { p_id: id });
    appeals = await client.rpc<Appeal[]>('competition_appeals_list', { p_id: id });
  }
  async function run(work: () => Promise<unknown>) {
    busy = true;
    error = '';
    try {
      await work();
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const decide = (a: Appeal, outcome: 'upheld' | 'dismissed') =>
    run(() =>
      client.rpc('decide_competition_appeal', {
        p_appeal: a.id,
        p_outcome: outcome,
        p_decision: decisions[a.id] ?? ''
      })
    );

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

{#if info}
  <div class="results">
    <h4>{t('comp_results_title')}</h4>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if !info.confirmed_at && reruns > 0}
      <CompetitionReruns
        {id}
        {labels}
        {client}
        waiting={info.reruns_waiting ?? 0}
        toCheck={info.reruns_to_check ?? 0}
        onchange={load}
      />
    {/if}
    {#each appeals as a (a.id)}
      <div class="appeal">
        <p><strong>{t('comp_appeal_for')} {a.entrant}</strong>: {a.reason}</p>
        {#if a.outcome}
          <p>{t(`comp_appeal_${a.outcome}`)}: {a.decision}</p>
        {:else}
          <label>
            {t('comp_appeal_decision')}
            <input bind:value={decisions[a.id]} maxlength="500" />
          </label>
          <div class="actions">
            <button type="button" disabled={busy} onclick={() => decide(a, 'upheld')}>
              {t('comp_appeal_uphold')}
            </button>
            <button type="button" disabled={busy} onclick={() => decide(a, 'dismissed')}>
              {t('comp_appeal_dismiss')}
            </button>
          </div>
        {/if}
      </div>
    {/each}
    {#if info.confirmed_at}
      <p>
        {t('comp_results_confirmed')}
        {new Date(info.confirmed_at).toLocaleDateString()} · {info.awards}
        {t('comp_results_awards')}
      </p>
      <label>
        {t('comp_results_reopen_why')}
        <input bind:value={reason} maxlength="200" />
      </label>
      <button
        type="button"
        disabled={busy || reason.trim().length < 3}
        onclick={() =>
          run(() => client.rpc('reopen_competition_results', { p_id: id, p_reason: reason }))}
      >
        {t('comp_results_reopen')}
      </button>
    {:else if !info.closed}
      <p class="muted">{t('comp_results_after_close')}</p>
    {:else}
      {#if info.flagged > 0}<p class="muted">{t('comp_results_flagged')}</p>{/if}
      {#if info.appeals_waiting > 0}<p class="muted">{t('comp_results_appeals')}</p>{/if}
      {#if reruns > 0}
        <p class="muted">{t('comp_results_reruns')}</p>
      {/if}
      <p class="muted">{t('comp_results_about')}</p>
      <button
        type="button"
        disabled={busy || info.flagged > 0 || info.appeals_waiting > 0 || reruns > 0}
        onclick={() => run(() => client.rpc('confirm_competition_results', { p_id: id }))}
      >
        {t('comp_results_confirm')}
      </button>
    {/if}
  </div>
{/if}

<style>
  .appeal {
    border-left: 4px solid var(--color-border);
    padding-left: var(--space-2);
    margin-block: var(--space-2);
  }
  label {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  input {
    font: inherit;
    min-height: 44px;
    padding: 0.4rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  button {
    min-height: 44px;
  }
</style>
