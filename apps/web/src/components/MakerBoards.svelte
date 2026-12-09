<script lang="ts">
  // The top makers boards (project library PL-16): the 10 makers with the most points this season
  // in each grade band and adults, plus no-fee schools. Boards reset each season; levels and titles
  // never do. Nicknames only. The last boards are kept for offline reading.
  import { onMount } from 'svelte';
  import { phoneStore } from '../parts/have';
  import {
    BOARD_KEYS,
    BOARDS,
    boardWindow,
    type Boards,
    levelKey,
    loadBoards,
    type Season,
    titleKey
  } from '../projects/library';

  interface Props {
    labels: Record<string, string>;
    seasons: Season[];
    /** Each season's name, by id. */
    seasonNames: Record<string, string>;
  }
  let { labels, seasons, seasonNames }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const dates = boardWindow(seasons, new Date().toISOString().slice(0, 10));
  let boards = $state<Boards | null>(null);
  let failed = $state(false);
  let offline = $state(false);
  let shown = $derived(BOARDS.filter((b) => (boards?.[b] ?? []).length > 0));

  onMount(async () => {
    const got = await loadBoards(fetch, phoneStore(), dates);
    if (!got) {
      failed = true;
      return;
    }
    boards = got.data;
    offline = got.offline;
  });

  const rank = (level: number, title: number) => {
    const lk = levelKey(level);
    return [lk ? t(lk) : '', t(titleKey(title))].filter(Boolean).join(' · ');
  };
</script>

<p>
  {dates.season
    ? t('library_makers_season', { season: seasonNames[dates.season] ?? dates.season })
    : t('library_makers_year', { year: dates.from.slice(0, 4) })}
</p>
{#if offline}<p class="muted">{t('library_offline')}</p>{/if}
{#if failed}
  <p role="alert">{t('library_makers_failed')}</p>
{:else if boards === null}
  <p>{t('library_makers_loading')}</p>
{:else if shown.length === 0}
  <p>{t('library_makers_none')}</p>
{:else}
  {#each shown as b (b)}
    <section class="board" aria-labelledby={`board-${b}`}>
      <h2 id={`board-${b}`}>{t(BOARD_KEYS[b])}</h2>
      <ol>
        {#each boards[b] ?? [] as row, i (i)}
          <li>
            <span class="name">{row.name}</span>
            {#if row.org}<span class="muted">{row.org}</span>{/if}
            <span class="muted">{rank(row.level, row.title)}</span>
            <strong>{t('library_makers_points', { points: row.points })}</strong>
          </li>
        {/each}
      </ol>
    </section>
  {/each}
{/if}

<style>
  .board {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-3);
  }
  .board h2 {
    margin-top: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
    padding: var(--space-1) 0;
  }
  .name {
    font-weight: 600;
  }
</style>
