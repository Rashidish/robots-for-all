<script lang="ts">
  // Problems members reported with the foundation's lessons (foundations FO-19), for its admin.
  // Robots For All sees the same reports in the back office. Who reported is never shown: only
  // whether it was a learner (who picks a reason only) or an adult (who may add a short note).
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
  }
  let { client, labels, org }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Report {
    id: string;
    lesson_id: string;
    title: string;
    reason: string;
    note: string | null;
    by_learner: boolean;
    created_at: string;
    closed_at: string | null;
  }

  let reports = $state<Report[]>([]);
  let busy = $state(false);
  let message = $state('');
  const open = $derived(reports.filter((r) => !r.closed_at));

  async function run(work: () => Promise<void>, done = '') {
    busy = true;
    message = '';
    try {
      await work();
      message = done;
    } catch (err) {
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  const load = async () => {
    reports = await client.rpc<Report[]>('foundation_lesson_reports_for_admin', { p_org: org });
  };
  onMount(() => void run(load));

  const close = (r: Report) =>
    run(async () => {
      await client.rpc('close_foundation_lesson_report', { p_report: r.id });
      await load();
    }, t('foundation_reports_closed'));

  const day = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang);
</script>

<section aria-labelledby="fo-reports" class="freports">
  <h2 id="fo-reports">{t('foundation_reports')}</h2>
  <p>{t('foundation_reports_about')}</p>
  {#if open.length === 0}<p>{t('foundation_reports_none')}</p>{/if}
  <ul class="list">
    {#each open as r (r.id)}
      <li class="card">
        <p>
          <strong>{r.title}</strong>: {t(`foundation_lesson_report_reason_${r.reason}`)}
        </p>
        <p class="muted">
          {t(r.by_learner ? 'foundation_reports_by_learner' : 'foundation_reports_by_adult')} · {day(
            r.created_at
          )}
        </p>
        {#if r.note}<p>{r.note}</p>{/if}
        <button type="button" class="button" disabled={busy} onclick={() => close(r)}>
          {t('foundation_reports_close')}
        </button>
      </li>
    {/each}
  </ul>
  {#if message}<p role="status">{message}</p>{/if}
</section>

<style>
  .freports .list {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .freports .card p {
    margin: 0 0 var(--space-1);
  }
  .freports button {
    min-height: 44px;
  }
</style>
