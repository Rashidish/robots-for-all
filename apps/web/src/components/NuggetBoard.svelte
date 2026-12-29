<script lang="ts">
  // One class or club board of the wall of fame (nuggets NG-33, NG-35, NG-38; NG-e2b, NG-e3a):
  // the top 10 on the board's way and your own row, by wall names only; with fewer than 10 on
  // it, only how many take part. Shown by NuggetBoardChooser.
  import { type BoardView, type BoardWay, scoreWords, wallNameWords } from '../nuggets/wall';

  interface Props {
    view: BoardView;
    way?: BoardWay;
    t: (key: string) => string;
  }
  let { view, way = 'stars', t }: Props = $props();
  const head = $derived(way === 'stars' ? 'nuggets_wall_board_stars' : `nuggets_wall_board_${way}`);
  const mineKey = $derived(
    way === 'stars' ? 'nuggets_wall_board_mine' : `nuggets_wall_board_mine_${way}`
  );
  const n = (key: string, value: number | string) => t(key).replace('{n}', String(value));
  // Fastest this week (NG-e3b) shows times in seconds; the other ways a count.
  const cell = (score: number) =>
    way === 'fastest' ? n('nuggets_wall_board_seconds', scoreWords(way, score)) : String(score);
</script>

<div class="board" data-testid="nugget-board" data-small={view.small ? 'true' : undefined}>
  <p class="muted" data-testid="nugget-board-taking">
    {n('nuggets_wall_board_taking', view.takingPart)}
  </p>
  {#if view.small}
    <p data-testid="nugget-board-small">{t('nuggets_wall_board_small')}</p>
  {:else if view.top.length === 0}
    <p>{t('nuggets_wall_board_empty')}</p>
  {:else}
    <table>
      <thead>
        <tr>
          <th scope="col">{t('nuggets_wall_board_place')}</th>
          <th scope="col">{t('nuggets_wall_board_name')}</th>
          <th scope="col">{t(head)}</th>
        </tr>
      </thead>
      <tbody>
        {#each view.top as entry, i (i)}
          <tr data-testid="nugget-board-row">
            <td>{entry.place}</td>
            <td>{entry.name ? wallNameWords(entry.name, t) : ''}</td>
            <td>{cell(entry.score)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  {#if view.mine}
    <p class="mine" data-testid="nugget-board-mine">
      <strong>
        {t('nuggets_wall_board_you')}{view.mine.name ? `: ${wallNameWords(view.mine.name, t)}` : ''}
      </strong>
      <span>{n(mineKey, scoreWords(way, view.mine.score))}</span>
      {#if view.mine.place !== null}
        <span>{n('nuggets_wall_board_my_place', view.mine.place)}</span>
      {/if}
    </p>
  {/if}
</div>

<style>
  .board {
    display: grid;
    gap: var(--space-2);
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1);
    border-bottom: 1px solid var(--color-border);
  }
  .mine {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: 0;
  }
  p {
    margin: 0;
  }
</style>
