<script lang="ts">
  // A class or club board with its ways and time views (nuggets NG-32, NG-33; NG-e3a): most
  // stars for all time, this week or this term, shortest solutions and most improved this term,
  // one at a time from a list. `load` asks the database (nuggets_class_board_by, migration 0565)
  // with the caller's own session; the board keeps every rule of NG-35 to NG-38. Where the page
  // knows this week's Nugget, `choices` adds Fastest this week (NG-e3b1).
  import { onMount } from 'svelte';
  import {
    BOARD_CHOICES,
    type BoardChoice,
    type BoardView,
    boardChoice,
    boardProblem,
    readBoard
  } from '../nuggets/wall';
  import NuggetBoard from './NuggetBoard.svelte';

  interface Props {
    id: string;
    load: (choice: BoardChoice) => Promise<unknown>;
    t: (key: string) => string;
    choices?: readonly BoardChoice[];
  }
  let { id, load, t, choices = BOARD_CHOICES }: Props = $props();

  let choice = $state<BoardChoice>(boardChoice(null, choices));
  let view = $state<BoardView | null>(null);
  let problem = $state<'' | 'off' | 'no-term' | 'error'>('');
  let busy = $state(false);

  async function show(next: BoardChoice) {
    choice = next;
    busy = true;
    problem = '';
    try {
      view = readBoard(await load(next));
    } catch (e) {
      view = null;
      problem = boardProblem(e);
    } finally {
      busy = false;
    }
  }

  onMount(() => void show(boardChoice(null, choices)));
</script>

<div class="chooser" data-testid="nugget-board-chooser" aria-busy={busy}>
  <label for={`board-way-${id}`}>{t('nuggets_wall_way_label')}</label>
  <select
    id={`board-way-${id}`}
    data-testid="nugget-board-way"
    value={choice.id}
    onchange={(e) => show(boardChoice((e.currentTarget as HTMLSelectElement).value, choices))}
  >
    {#each choices as option (option.id)}
      <option value={option.id}>{t(`nuggets_wall_way_${option.id.replace('-', '_')}`)}</option>
    {/each}
  </select>
  {#if problem === 'no-term'}
    <p role="status" data-testid="nugget-board-no-term">{t('nuggets_wall_no_term')}</p>
  {:else if problem === 'off'}
    <p role="status">{t('nuggets_wall_off')}</p>
  {:else if problem === 'error'}
    <p role="status">{t('nuggets_wall_error')}</p>
  {:else if view}
    <NuggetBoard {view} way={choice.way} {t} />
  {/if}
</div>

<style>
  .chooser {
    display: grid;
    gap: var(--space-2);
  }
  label {
    font-weight: 600;
  }
  select {
    min-height: 44px;
    max-width: 100%;
  }
  p {
    margin: 0;
  }
</style>
