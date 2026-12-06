<script lang="ts">
  // Reporting a possible irregularity on one learner's formal task (assessment §5.9, FR-I1;
  // ASM-6e1): what happened, as facts. The mark is held until someone in the SMT decides; the log
  // itself is for the SMT only. Needs a connection.
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
    learnerId: string;
    held: boolean;
    onrecorded: () => void;
  }
  let { client, labels, allocationId, learnerId, held, onrecorded }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const KINDS = ['copying', 'shared_evidence', 'impersonation', 'unauthorised_help', 'other'];

  let kind = $state('copying');
  let account = $state('');
  let busy = $state(false);
  let message = $state('');

  async function record(e: Event) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      await client.rpc('record_irregularity', {
        p_allocation: allocationId,
        p_learner: learnerId,
        p_kind: kind,
        p_account: account.trim()
      });
      account = '';
      message = t('task_irregularity_recorded');
      onrecorded();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if held}
  <p class="muted">{t('task_irregularity_held_about')}</p>
{:else}
  <details>
    <summary>{t('task_irregularity_report')}</summary>
    <p class="muted">{t('task_irregularity_report_about')}</p>
    <form onsubmit={record}>
      <label for={`ik-${learnerId}`}>{t('task_irregularity_kind')}</label>
      <select id={`ik-${learnerId}`} bind:value={kind}>
        {#each KINDS as k (k)}<option value={k}>{t(`task_irregularity_kind_${k}`)}</option>{/each}
      </select>
      <label for={`ia-${learnerId}`}>{t('task_irregularity_account')}</label>
      <textarea id={`ia-${learnerId}`} rows="3" minlength="10" maxlength="1000" bind:value={account}
      ></textarea>
      <button type="submit" class="button" disabled={busy || account.trim().length < 10}>
        {t('task_irregularity_record')}
      </button>
    </form>
  </details>
{/if}
{#if message}<p role="status">{message}</p>{/if}

<style>
  form {
    display: grid;
    gap: var(--space-1);
  }
</style>
