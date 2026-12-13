<script lang="ts">
  // The foundation's monthly reports (foundations FO-33), for its admin: the in-app copy of the
  // report the notify service also emails on the 1st. A report not opened yet is marked new. Each
  // opens here and saves as a PDF made in the browser, so it stays on our domain. Counts only.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import ModuleNotice from './ModuleNotice.svelte';
  import { type PerformanceReport, reportLines, reportPdf } from '../account/foundation-report';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    foundation: string;
  }
  let { client, labels, org, foundation }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Monthly {
    id: string;
    month: string;
    made_at: string;
    report: PerformanceReport;
    new: boolean;
  }
  let reports = $state<Monthly[]>([]);
  let open = $state<string | null>(null);
  let loaded = $state(false);
  let message = $state('');

  const monthText = (m: string) => m.slice(0, 7);
  const errorText = (err: unknown) =>
    err instanceof AccountError && err.status < 500 && err.message
      ? err.message
      : t('account_error');

  onMount(async () => {
    try {
      reports =
        (await client.rpc<Monthly[] | null>('my_foundation_monthly_reports', { p_org: org })) ?? [];
    } catch (err) {
      message = errorText(err);
    } finally {
      loaded = true;
    }
  });

  async function show(m: Monthly) {
    open = open === m.id ? null : m.id;
    if (!m.new) return;
    try {
      await client.rpc('read_foundation_monthly_report', { p_id: m.id });
      reports = reports.map((x) => (x.id === m.id ? { ...x, new: false } : x));
    } catch {
      // Still new next time; the report itself is shown.
    }
  }

  async function pdf(m: Monthly) {
    message = '';
    try {
      const title = `${foundation}: ${monthText(m.month)}`;
      const bytes = await reportPdf(m.report, t, title, 'Robots For All');
      saveFile(
        new Blob([bytes.slice()], { type: 'application/pdf' }),
        `monthly-report-${monthText(m.month)}.pdf`
      );
    } catch {
      message = t('account_error');
    }
  }
</script>

<section aria-labelledby="fo-monthly" class="fmonth" id="monthly">
  <h2 id="fo-monthly">{t('foundation_monthly')}</h2>
  <ModuleNotice
    module="monthly_reports"
    token={async () => (await client.session())?.accessToken ?? null}
    {labels}
  />
  <p>{t('foundation_monthly_about')}</p>
  {#if message}<p role="alert">{message}</p>{/if}
  {#if loaded && !reports.length && !message}<p>{t('foundation_monthly_none')}</p>{/if}
  <ul>
    {#each reports as m (m.id)}
      <li>
        <button type="button" class="button" aria-expanded={open === m.id} onclick={() => show(m)}>
          {monthText(m.month)}
          {#if m.new}<span class="new">{t('foundation_monthly_new')}</span>{/if}
        </button>
        {#if open === m.id}
          <dl>
            {#each reportLines(m.report, t) as [label, value] (label)}
              <div>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            {/each}
          </dl>
          <p class="hint">{t('foundation_performance_privacy')}</p>
          <button type="button" class="button" onclick={() => pdf(m)}>
            {t('foundation_monthly_pdf')}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .fmonth ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .fmonth button {
    min-height: 44px;
    max-width: 100%;
  }
  .fmonth .new {
    margin-inline-start: var(--space-2);
    font-weight: bold;
  }
  .fmonth dl {
    display: grid;
    gap: var(--space-1);
  }
  .fmonth dl div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .fmonth dd {
    margin: 0;
    font-weight: bold;
  }
  .fmonth .hint {
    font-size: 0.9em;
  }
</style>
