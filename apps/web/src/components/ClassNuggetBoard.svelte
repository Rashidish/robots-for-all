<script lang="ts">
  // The class's Nugget board in the class console (nuggets NG-31, NG-35, NG-38; NG-e2b): the
  // teacher or coach always sees it and chooses whether the whole class does too
  // (set_class_nuggets_board, migration 0556). Wall names only, never a learner's nickname.
  // With this week's Nugget passed down from the account page, Fastest this week too (NG-e3b2).
  import type { AccountClient } from '../account/client';
  import { type BoardChoice, type BoardWho, boardChoices, isBoardWho } from '../nuggets/wall';
  import NuggetBoardChooser from './NuggetBoardChooser.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    /** This week's Nugget, worked out on the phone (NG-16); null when there is none. */
    weekly?: string | null;
  }
  let { client, labels, classId, weekly = null }: Props = $props();
  const choices = boardChoices(weekly);
  const t = (key: string) => labels[key] ?? key;

  let who = $state<BoardWho>('staff');
  let ready = $state(false);
  let message = $state('');
  let busy = $state(false);
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const [row] = await client.select<{ nuggets_board: unknown }>(
        'classes',
        'nuggets_board',
        `id=eq.${classId}`
      );
      if (isBoardWho(row?.nuggets_board)) who = row.nuggets_board;
      ready = true;
    } catch (e) {
      loaded = false;
      message = /switched off/.test(String((e as Error)?.message))
        ? t('nuggets_wall_off')
        : t('account_error');
    }
  }

  const board = (choice: BoardChoice) =>
    choice.way === 'fastest'
      ? client.rpc('nuggets_class_fastest', { p_class: classId, p_nugget: weekly })
      : client.rpc('nuggets_class_board_by', {
          p_class: classId,
          p_way: choice.way,
          p_view: choice.time
        });

  async function choose(next: BoardWho) {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_nuggets_board', { p_class: classId, p_who: next });
      who = next;
      message = t('nuggets_wall_who_saved').replace(
        '{who}',
        t(next === 'class' ? 'nuggets_wall_who_class' : 'nuggets_wall_who_staff')
      );
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details
  class="class-nugget-board"
  data-testid="class-nugget-board"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_wall_who_title')}</summary>
  <p class="muted">{t('nuggets_wall_who_about')}</p>
  <fieldset disabled={busy}>
    <legend>{t('nuggets_wall_who_label')}</legend>
    {#each ['staff', 'class'] as const as option (option)}
      <label class="check">
        <input
          type="radio"
          name={`nugget-board-${classId}`}
          value={option}
          checked={who === option}
          data-testid={`nugget-board-who-${option}`}
          onchange={() => choose(option)}
        />
        {t(option === 'class' ? 'nuggets_wall_who_class' : 'nuggets_wall_who_staff')}
      </label>
    {/each}
  </fieldset>
  {#if ready}<NuggetBoardChooser id={classId} load={board} {t} {choices} />{/if}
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
    font-weight: 600;
    padding: 0;
  }
</style>
