<script lang="ts">
  // Competitions CPT-6 (spec §4.5): the organiser's statistics for their own competition, loaded
  // when opened. People are counted, never named; a group of people smaller than the minimum group
  // size shows as "fewer than 10". The organiser may enter what the event cost (optional).
  import { AccountError, type AccountClient } from '../account/client';
  import { STAT_GROUPS, type CompetitionStatistics, shown } from '../competitions/stats';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let stats = $state<CompetitionStatistics | null>(null);
  let failed = $state(false);
  let cost = $state('');
  let message = $state('');
  let busy = $state(false);

  async function load() {
    try {
      stats = await client.rpc<CompetitionStatistics>('competition_statistics', { p_id: id });
      cost = stats.cost_zar === null ? '' : String(stats.cost_zar);
      failed = false;
    } catch {
      failed = true;
    }
  }
  function opened(e: Event) {
    if ((e.currentTarget as HTMLDetailsElement).open && !stats) void load();
  }
  async function saveCost(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      await client.rpc('set_competition_cost', {
        p_id: id,
        p_rand: cost.trim() === '' ? null : Number(cost)
      });
      message = t('comp_saved');
      await load();
    } catch (err) {
      message = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  // Gender and area have words; provinces are names; Grade R is 0.
  const name = (split: string, k: string) =>
    k === 'unknown'
      ? t('comp_stats_unknown')
      : split === 'gender' || split === 'area'
        ? t(`comp_stats_${split}_${k}`)
        : split === 'grade' && k === '0'
          ? 'R'
          : k;
  const value = (v: unknown) => shown(v, stats?.min_group ?? 10, t('comp_stats_fewer'));
</script>

<details class="stats" ontoggle={opened}>
  <summary>{t('comp_stats_title')}</summary>
  {#if failed}
    <p class="muted">{t('comp_error')}</p>
  {:else if !stats}
    <p class="muted">{t('comp_loading')}</p>
  {:else}
    <p class="muted">{t('comp_stats_about')}</p>
    {#each STAT_GROUPS as g (g.key)}
      <h4>{t(`comp_stats_${g.key}`)}</h4>
      <dl>
        {#each g.items as k (k)}
          <div>
            <dt>{t(`comp_stats_${k}`)}</dt>
            <dd>{value(stats[g.key]?.[k])}</dd>
          </div>
        {/each}
      </dl>
    {/each}
    <h4>{t('comp_stats_who')}</h4>
    {#each Object.entries(stats.who) as [split, counts] (split)}
      {#if Object.keys(counts).length > 0}
        <p>
          <strong>{t(`comp_stats_by_${split}`)}:</strong>
          {Object.entries(counts)
            .map(([k, n]) => `${name(split, k)} ${value(n)}`)
            .join(' · ')}
        </p>
      {/if}
    {/each}
    {#if stats.results.times}
      <p>
        <strong>{t('comp_stats_times')}:</strong>
        {Object.entries(stats.results.times)
          .map(([k, n]) => `${t(`comp_stats_time_${k}`)} ${n}`)
          .join(' · ')}
      </p>
    {/if}
    {#if stats.views.by_day.length > 0}
      <p>
        <strong>{t('comp_stats_by_day')}:</strong>
        {stats.views.by_day.map((d) => `${d.day} ${d.views}`).join(' · ')}
      </p>
    {/if}
    <form onsubmit={saveCost}>
      <label for={`cost-${id}`}>{t('comp_stats_cost')}</label>
      <input id={`cost-${id}`} bind:value={cost} inputmode="numeric" pattern="[0-9]*" />
      <button type="submit" disabled={busy}>{t('comp_save')}</button>
    </form>
    {#if message}<p role="status">{message}</p>{/if}
  {/if}
</details>

<style>
  .stats {
    margin-top: var(--space-2);
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-weight: 600;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-2);
    margin: 0;
  }
  dt {
    font-size: 0.875rem;
  }
  dd {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 600;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }
  input {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    max-width: 10rem;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
  }
</style>
