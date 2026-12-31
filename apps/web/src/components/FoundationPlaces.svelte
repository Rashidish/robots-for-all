<script lang="ts">
  // Impact reporting IR-7b2b2b1 (IR-35): where the foundation's members are, by its centres'
  // suburbs, for one month. Counts only: suburbs under 10 are merged into "other", and "other" under
  // 10 shows as "fewer than 10". The map with points follows in IR-7b2b2b2.
  import { AccountError, type AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    org: string;
  }
  let { client, labels, org }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Cell {
    cell: { region: string | null; city: string | null; suburb: string | null };
    value: number | null;
    suppressed: boolean;
  }

  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  let month = $state(last.toISOString().slice(0, 7));
  let cells = $state<Cell[] | null>(null);
  let busy = $state(false);
  let message = $state('');

  const other = (c: Cell) => c.cell.suburb === 'other';
  const count = (c: Cell) =>
    c.suppressed || c.value === null ? t('foundation_impact_fewer') : String(c.value);

  async function show(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      cells = await client.rpc<Cell[]>('foundation_place_cells', {
        p_org: org,
        p_month: `${month}-01`
      });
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
</script>

<section aria-labelledby="fo-places" class="fplaces">
  <h3 id="fo-places">{t('foundation_places')}</h3>
  <p>{t('foundation_places_about')}</p>
  <form onsubmit={show} class="noprint">
    <label>
      {t('foundation_places_month')}
      <input type="month" bind:value={month} required />
    </label>
    <button type="submit" class="button" disabled={busy}>{t('foundation_impact_run')}</button>
  </form>
  {#if message}<p role="alert">{message}</p>{/if}
  {#if cells}
    {#if cells.length === 0}
      <p>{t('foundation_places_none')}</p>
    {:else}
      <table>
        <thead>
          <tr>
            <th scope="col">{t('foundation_centre_suburb')}</th>
            <th scope="col">{t('foundation_centre_city')}</th>
            <th scope="col">{t('foundation_province')}</th>
            <th scope="col">{t('foundation_impact_count')}</th>
          </tr>
        </thead>
        <tbody>
          {#each cells as c, i (i)}
            <tr>
              {#if other(c)}
                <td colspan="3">{t('foundation_places_other')}</td>
              {:else}
                <td>{c.cell.suburb}</td>
                <td>{c.cell.city}</td>
                <td>{c.cell.region ?? ''}</td>
              {/if}
              <td>{count(c)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <p class="hint">{t('foundation_places_privacy')}</p>
  {/if}
</section>

<style>
  .fplaces form {
    display: grid;
    gap: var(--space-2);
    max-width: 32rem;
  }
  .fplaces label {
    display: grid;
    gap: var(--space-1);
  }
  .fplaces input,
  .fplaces button {
    min-height: 44px;
    max-width: 100%;
  }
  .fplaces table {
    border-collapse: collapse;
    margin-block: var(--space-2);
  }
  .fplaces th,
  .fplaces td {
    border: 1px solid var(--color-border);
    padding: var(--space-1) var(--space-2);
    text-align: left;
  }
  .fplaces .hint {
    font-size: 0.9em;
  }
  @media print {
    .fplaces .noprint {
      display: none;
    }
  }
</style>
