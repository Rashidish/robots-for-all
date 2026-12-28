<script lang="ts">
  // The class's wall of fame (nuggets NG-e2b; NG-31, NG-35, NG-38): the teacher or coach chooses
  // who sees the board (its staff only, or the whole class) and sees it here. Learners show by
  // their wall name only, the top 10, no places under 10 people; the server works it all out
  // (nuggets_class_board, migration 0551).
  import type { AccountClient } from '../account/client';
  import { boardLines, readBoard, wallNameText, type Board } from '../nuggets/wall';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let who = $state<'staff' | 'class' | null>(null);
  let board = $state<Board | null>(null);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const rows = await client.select<{ nuggets_board: string }>(
        'classes',
        'nuggets_board',
        `id=eq.${classId}`
      );
      who = rows[0]?.nuggets_board === 'class' ? 'class' : 'staff';
      board = readBoard(await client.rpc('nuggets_class_board', { p_class: classId }));
    } catch {
      loaded = false;
      message = t('nuggets_wall_error');
    }
  }

  async function choose(next: 'staff' | 'class') {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_nuggets_board', { p_class: classId, p_who: next });
      who = next;
    } catch {
      message = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }

  const shown = $derived(board ? boardLines(board) : null);
</script>

<details
  class="class-wall"
  data-testid="class-wall"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_wall_class_title')}</summary>
  <p class="muted">{t('nuggets_wall_class_about')}</p>
  {#if who}
    <fieldset>
      <legend>{t('nuggets_wall_class_who')}</legend>
      <label>
        <input
          type="radio"
          name={`wall-who-${classId}`}
          checked={who === 'staff'}
          disabled={busy}
          onchange={() => choose('staff')}
          data-testid="class-wall-staff"
        />
        {t('nuggets_wall_class_staff')}
      </label>
      <label>
        <input
          type="radio"
          name={`wall-who-${classId}`}
          checked={who === 'class'}
          disabled={busy}
          onchange={() => choose('class')}
          data-testid="class-wall-all"
        />
        {t('nuggets_wall_class_all')}
      </label>
    </fieldset>
  {/if}
  {#if board && shown}
    <p data-testid="class-wall-count">
      {t('nuggets_wall_taking_part').replace('{n}', String(board.takingPart))}
    </p>
    {#if board.small}
      <p class="muted" data-testid="class-wall-small">{t('nuggets_wall_small')}</p>
    {:else}
      <ol data-testid="class-wall-board">
        {#each shown.lines as line, i (i)}
          <li>
            <span class="place">{line.place}</span>
            <span>{line.name ? wallNameText(line.name, t) : ''}</span>
            <span class="stars">{t('nuggets_wall_stars').replace('{n}', String(line.stars))}</span>
          </li>
        {/each}
      </ol>
    {/if}
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: var(--space-2) 0;
  }
  fieldset label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  ol {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  li {
    display: flex;
    gap: var(--space-2);
    align-items: baseline;
  }
  .place {
    min-width: 2ch;
    font-weight: 700;
  }
  .stars {
    margin-left: auto;
  }
  p {
    margin: var(--space-1) 0 0;
  }
</style>
