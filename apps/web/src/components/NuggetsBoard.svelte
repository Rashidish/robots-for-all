<script lang="ts">
  // One class board of the wall of fame (nuggets NG-35, NG-38, NG-e2b), from nuggets_class_board
  // (migration 0556): the top 10 by stars with place and wall name, and your own row; under 10
  // people only how many take part. Never a nickname, school, town or age.
  import { boardView, wallNameWords, type BoardRow } from '../nuggets/wall';

  interface Props {
    labels: Record<string, string>;
    rows: BoardRow[];
  }
  let { labels, rows }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const view = $derived(boardView(rows));
  const nameOf = (n: Parameters<typeof wallNameWords>[0] | null) =>
    n ? wallNameWords(n, t) : t('nuggets_wall_you');
</script>

<div class="board" data-testid="nuggets-board">
  <p class="muted" data-testid="board-taking-part">
    {t('nuggets_wall_taking_part').replace('{n}', String(view.takingPart))}
  </p>
  {#if view.small}
    <p data-testid="board-small">
      {view.takingPart === 0 ? t('nuggets_wall_none_yet') : t('nuggets_wall_small')}
    </p>
    {#if view.mine}
      <p data-testid="board-mine">
        {t('nuggets_wall_your_stars').replace('{n}', String(view.mine.stars))}
      </p>
    {/if}
  {:else}
    <table>
      <thead>
        <tr>
          <th scope="col">{t('nuggets_wall_place')}</th>
          <th scope="col">{t('nuggets_wall_name_title')}</th>
          <th scope="col">{t('nuggets_wall_stars')}</th>
        </tr>
      </thead>
      <tbody>
        {#each view.lines as line, i (i)}
          <tr class:me={line.me} data-testid="board-line">
            <td>{line.place}</td>
            <td>
              {nameOf(line.name)}{#if line.me && line.name}
                <span class="chip">{t('nuggets_wall_you')}</span>{/if}
            </td>
            <td>{line.stars}</td>
          </tr>
        {/each}
        {#if view.mine}
          <tr class="me gap" data-testid="board-mine">
            <td>{view.mine.place ?? ''}</td>
            <td>
              {nameOf(view.mine.name)}{#if view.mine.name}
                <span class="chip">{t('nuggets_wall_you')}</span>{/if}
            </td>
            <td>{view.mine.stars}</td>
          </tr>
        {/if}
      </tbody>
    </table>
  {/if}
</div>

<style>
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  th:first-child,
  td:first-child,
  th:last-child,
  td:last-child {
    width: 4.5rem;
  }
  tr.me {
    font-weight: 700;
  }
  tr.gap td {
    border-top: 3px double var(--color-border);
  }
  p {
    margin: var(--space-1) 0;
  }
</style>
