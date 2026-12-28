<script lang="ts">
  // The learner's wall of fame on /nuggets/wall/ (nuggets NG-31, NG-35 to NG-38, NG-e2b): their
  // wall name, picked from our word list, and each class board their teacher opened to the class,
  // with their own session through /db/ (my_nuggets_wall, migration 0557; nuggets_class_board,
  // migration 0556). Nobody signed in on this phone: a sign-in link. Offline: a note.
  import { onMount } from 'svelte';
  import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
  import {
    learnerRpc,
    readMyWall,
    type BoardRow,
    type WallBoard,
    type WallName
  } from '../nuggets/wall';
  import NuggetsBoard from './NuggetsBoard.svelte';
  import NuggetsWallName from './NuggetsWallName.svelte';

  interface Props {
    labels: Record<string, string>;
    signInHref: string;
  }
  let { labels, signInHref }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let phase = $state<'loading' | 'signed-out' | 'off' | 'error' | 'ready'>('loading');
  let token = '';
  let learnerId = $state('');
  let name = $state<WallName | null>(null);
  let boards = $state<(WallBoard & { rows: BoardRow[] | null })[]>([]);

  async function loadBoards(list: WallBoard[]) {
    boards = list.map((b) => ({ ...b, rows: null }));
    for (const b of boards) {
      try {
        const rows = await learnerRpc(token, 'nuggets_class_board', { p_class: b.class }, fetch);
        b.rows = Array.isArray(rows) ? (rows as BoardRow[]) : [];
      } catch {
        b.rows = [];
      }
    }
  }

  onMount(async () => {
    try {
      const id = currentLearner(window.sessionStorage, Date.now());
      const live = id ? await liveSessions(browserStore(), Date.now() / 1000) : [];
      const me = live.find((s) => s.learnerId === id);
      if (!me) {
        phase = 'signed-out';
        return;
      }
      token = me.token;
      learnerId = me.learnerId;
      const wall = readMyWall(await learnerRpc(token, 'my_nuggets_wall', {}, fetch));
      if (!wall) {
        phase = 'off';
        return;
      }
      name = wall.name;
      phase = 'ready';
      await loadBoards(wall.boards);
    } catch {
      phase = 'error';
    }
  });

  async function save(next: WallName | null) {
    await learnerRpc(
      token,
      'set_nuggets_wall_name',
      {
        p_learner: learnerId,
        p_adjective: next?.adjective ?? null,
        p_animal: next?.animal ?? null,
        p_number: next?.number ?? null
      },
      fetch
    );
    name = next;
    const wall = readMyWall(await learnerRpc(token, 'my_nuggets_wall', {}, fetch));
    if (wall) await loadBoards(wall.boards);
  }
</script>

<div class="wall" data-testid="nuggets-wall" aria-live="polite">
  {#if phase === 'signed-out'}
    <p>{t('nuggets_wall_signin')}</p>
    <p><a class="button" href={signInHref}>{t('learner_sign_in')}</a></p>
  {:else if phase === 'off'}
    <p>{t('nuggets_wall_no_boards')}</p>
  {:else if phase === 'error'}
    <p role="status">{t('nuggets_wall_error')}</p>
  {:else if phase === 'ready'}
    <section class="card" aria-labelledby="wall-name-title">
      <h2 id="wall-name-title">{t('nuggets_wall_name_title')}</h2>
      <p class="muted">{t('nuggets_wall_name_about')}</p>
      <NuggetsWallName {labels} id="wall-me" value={name} {save} />
    </section>
    {#if boards.length === 0}
      <p data-testid="wall-no-boards">{t('nuggets_wall_no_boards')}</p>
    {/if}
    {#each boards as b (b.class)}
      <section aria-labelledby={`board-${b.class}`} data-testid="wall-board">
        <h2 id={`board-${b.class}`}>{b.name}</h2>
        {#if b.rows}<NuggetsBoard {labels} rows={b.rows} />{/if}
      </section>
    {/each}
  {/if}
</div>

<style>
  .wall {
    display: grid;
    gap: var(--space-4);
  }
  h2 {
    margin-top: 0;
  }
</style>
