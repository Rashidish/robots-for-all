<script lang="ts">
  // The class's wall of fame board in the teacher's and coach's console (nuggets NG-31, NG-35 to
  // NG-38; NG-e2a): most stars from Nuggets, the top 10 by wall name, and who sees the board
  // (only the class's staff, or the whole class too). The rules are the database's
  // (nuggets_class_board, migration 0540): no ranks under 10 people, wall names only, a child
  // their parent left off is on no board.
  import { AccountError, type AccountClient } from '../account/client';
  import { readBoard, type Board, type BoardRow, type BoardWho } from '../nuggets/wall';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let board = $state<Board | null>(null);
  let who = $state<BoardWho | null>(null);
  let busy = $state(false);
  let message = $state('');
  let off = $state(false);
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const [cls] = await client.select<{ nuggets_board: BoardWho }>(
        'classes',
        'nuggets_board',
        `id=eq.${classId}`
      );
      who = cls?.nuggets_board === 'class' ? 'class' : 'staff';
      const rows = await client.rpc<BoardRow[]>('nuggets_class_board', { p_class: classId });
      board = readBoard(rows, t);
    } catch (err) {
      if (err instanceof AccountError && err.status === 403) off = true;
      else {
        loaded = false;
        message = t('account_error');
      }
    }
  }

  async function setWho(next: BoardWho) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_nuggets_board', { p_class: classId, p_who: next });
      who = next;
      message = t('nuggets_board_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details
  class="class-board"
  data-testid="class-nuggets-board"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_board_title')}</summary>
  <p class="muted">{t('nuggets_board_about')}</p>
  {#if off}
    <p class="muted" data-testid="class-board-off">{t('nuggets_board_off')}</p>
  {:else}
    <fieldset disabled={busy || who === null}>
      <legend>{t('nuggets_board_who')}</legend>
      {#each ['staff', 'class'] as const as option (option)}
        <label class="check">
          <input
            type="radio"
            name={`board-who-${classId}`}
            value={option}
            checked={who === option}
            data-testid={`class-board-who-${option}`}
            onchange={() => setWho(option)}
          />
          {t(`nuggets_board_who_${option}`)}
        </label>
      {/each}
    </fieldset>
    {#if board}
      {#if board.takingPart > 0}
        <p data-testid="class-board-count">
          {t('nuggets_board_taking_part').replace('{n}', String(board.takingPart))}
        </p>
      {/if}
      {#if board.takingPart === 0}
        <p class="muted" data-testid="class-board-none">{t('nuggets_board_none')}</p>
      {:else if board.small}
        <p class="muted" data-testid="class-board-small">{t('nuggets_board_small')}</p>
      {:else}
        <table data-testid="class-board">
          <thead>
            <tr>
              <th scope="col">{t('nuggets_board_place')}</th>
              <th scope="col">{t('nuggets_wall_name')}</th>
              <th scope="col">{t('nuggets_board_stars')}</th>
            </tr>
          </thead>
          <tbody>
            {#each board.entries as e, i (i)}
              <tr data-testid="class-board-row">
                <td>{e.place ?? ''}</td>
                <td>{e.name}</td>
                <td>{e.stars}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    {/if}
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: var(--space-2) 0;
    display: grid;
    gap: var(--space-1);
  }
  legend {
    font-weight: 700;
    padding: 0;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2) var(--space-1) 0;
    border-bottom: 1px solid var(--color-border, currentColor);
  }
  td:last-child,
  th:last-child {
    text-align: right;
  }
  p {
    margin: var(--space-1) 0 0;
  }
</style>
