<script lang="ts">
  // The foundation's own impact report (foundations FO-31), for its admin: the same daily counts
  // as our impact reporting, for its own organisation only. Counts only: groups under 10 (and the
  // next smallest, when only one is small) are shown as "fewer than 10". Saved as CSV, or printed
  // (or saved as PDF) from the browser.
  import { AccountError, type AccountClient } from '../account/client';
  import { saveFile } from '../account/download';
  import FoundationPlaces from './FoundationPlaces.svelte';
  import ModuleNotice from './ModuleNotice.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
    foundation: string;
  }
  let { client, labels, org, foundation }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const MEASURES = [
    'learners_enrolled',
    'active_learners',
    'badges_awarded',
    'learning_gain',
    'submissions',
    'teacher_observations',
    'work_on_paper',
    'work_on_screen',
    'competition_entrants',
    'boards_in_use',
    'inventory_kits'
  ] as const;
  const SPLITS = ['gender', 'age_band', 'grade', 'language'] as const;

  interface Cell {
    cell: Record<string, string | number | null>;
    value: number | null;
    suppressed: boolean;
  }

  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date();
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));

  let measure = $state<(typeof MEASURES)[number]>('learners_enrolled');
  let from = $state(iso(lastMonth));
  let to = $state(iso(lastDay));
  let split = $state<'' | (typeof SPLITS)[number]>('');
  let cells = $state<Cell[] | null>(null);
  let ran = $state<{ measure: string; split: string; from: string; to: string } | null>(null);
  let busy = $state(false);
  let message = $state('');

  const valueName = (key: string, v: string | number | null) =>
    v === null
      ? t('foundation_impact_not_recorded')
      : key === 'gender'
        ? t(`foundation_impact_gender_${String(v)}`)
        : key === 'grade' && v === 0
          ? 'R'
          : String(v);
  const shown = (c: Cell) =>
    c.suppressed || c.value === null ? t('foundation_impact_fewer') : String(c.value);

  async function runReport(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      cells = await client.rpc<Cell[]>('foundation_impact_cells', {
        p_org: org,
        p_measure: measure,
        p_from: from,
        p_to: to,
        p_splits: split ? [split] : [],
        p_filters: {}
      });
      ran = { measure, split, from, to };
    } catch (err) {
      cells = null;
      message =
        err instanceof AccountError && err.status < 500 && err.message
          ? err.message
          : t('account_error');
    } finally {
      busy = false;
    }
  }

  const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  function csv() {
    if (!cells || !ran) return;
    const r = ran;
    const head = [
      t('foundation_impact_measure'),
      t('foundation_impact_from'),
      t('foundation_impact_to'),
      ...(r.split ? [t(`foundation_impact_split_${r.split}`)] : []),
      t('foundation_impact_count')
    ];
    const rows = cells.map((c) => [
      t(`foundation_impact_measure_${r.measure}`),
      r.from,
      r.to,
      ...(r.split ? [valueName(r.split, c.cell[r.split] ?? null)] : []),
      shown(c)
    ]);
    const text = [head, ...rows].map((row) => row.map(quote).join(',')).join('\n') + '\n';
    saveFile(
      new Blob([text], { type: 'text/csv;charset=utf-8' }),
      `impact-${r.measure}-${r.from}.csv`
    );
  }
</script>

<section aria-labelledby="fo-impact" class="fimpact">
  <h2 id="fo-impact">{t('foundation_impact')}</h2>
  <ModuleNotice
    module="impact_reports"
    token={async () => (await client.session())?.accessToken ?? null}
    {labels}
  />
  <p>{t('foundation_impact_about')}</p>
  <form onsubmit={runReport} class="noprint">
    <label>
      {t('foundation_impact_measure')}
      <select bind:value={measure}>
        {#each MEASURES as m (m)}
          <option value={m}>{t(`foundation_impact_measure_${m}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('foundation_impact_from')}
      <input type="date" bind:value={from} required />
    </label>
    <label>
      {t('foundation_impact_to')}
      <input type="date" bind:value={to} required />
    </label>
    <label>
      {t('foundation_impact_split')}
      <select bind:value={split}>
        <option value="">{t('foundation_impact_split_none')}</option>
        {#each SPLITS as s (s)}
          <option value={s}>{t(`foundation_impact_split_${s}`)}</option>
        {/each}
      </select>
    </label>
    <button type="submit" class="button" disabled={busy}>{t('foundation_impact_run')}</button>
  </form>
  {#if message}<p role="alert">{message}</p>{/if}

  {#if cells && ran}
    {@const r = ran}
    <div class="report">
      <h3>{foundation}: {t(`foundation_impact_measure_${r.measure}`)}</h3>
      <p>{r.from} – {r.to}</p>
      {#if cells.length === 0}
        <p>{t('foundation_impact_none')}</p>
      {:else}
        <table>
          <thead>
            <tr>
              {#if r.split}<th scope="col">{t(`foundation_impact_split_${r.split}`)}</th>{/if}
              <th scope="col">{t('foundation_impact_count')}</th>
            </tr>
          </thead>
          <tbody>
            {#each cells as c, i (i)}
              <tr>
                {#if r.split}<td>{valueName(r.split, c.cell[r.split] ?? null)}</td>{/if}
                <td>{shown(c)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <p class="hint">{t('foundation_impact_privacy')}</p>
      <div class="actions noprint">
        <button type="button" class="button" onclick={csv}>{t('foundation_impact_csv')}</button>
        <button type="button" class="button" onclick={() => window.print()}>
          {t('foundation_impact_print')}
        </button>
      </div>
    </div>
  {/if}
  <FoundationPlaces {client} {labels} {org} />
</section>

<style>
  .fimpact form {
    display: grid;
    gap: var(--space-2);
    max-width: 32rem;
  }
  .fimpact label {
    display: grid;
    gap: var(--space-1);
  }
  .fimpact input,
  .fimpact select,
  .fimpact button {
    min-height: 44px;
    max-width: 100%;
  }
  .fimpact table {
    border-collapse: collapse;
    margin-block: var(--space-2);
  }
  .fimpact th,
  .fimpact td {
    border: 1px solid var(--color-border);
    padding: var(--space-1) var(--space-2);
    text-align: left;
  }
  .fimpact .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .fimpact .hint {
    font-size: 0.9em;
  }
  @media print {
    .fimpact .noprint {
      display: none;
    }
  }
</style>
