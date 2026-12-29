<script lang="ts">
  // The learner's wall of fame (nuggets NG-31, NG-35 to NG-38; NG-e2b) on /nuggets/wall/: their
  // wall name, picked from the word list, and the boards of their classes whose teacher or coach
  // shows the board to the whole class. Everything goes with the learner's own session through
  // /db/ (ADR-0013, ADR-0017); nobody signed in on this phone sees only how to sign in.
  import { onMount } from 'svelte';
  import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
  import {
    type BoardChoice,
    boardChoices,
    type MyBoard,
    readMyBoards,
    readWallName,
    type WallName
  } from '../nuggets/wall';
  import NuggetBoardChooser from './NuggetBoardChooser.svelte';
  import WallNamePicker from './WallNamePicker.svelte';

  interface Props {
    labels: Record<string, string>;
    /** This week's Nugget, worked out on the phone (NG-16); null when there is none. */
    weekly?: string | null;
  }
  let { labels, weekly = null }: Props = $props();
  const choices = boardChoices(weekly);
  const t = (key: string) => labels[key] ?? key;

  type Stage = 'loading' | 'signin' | 'offline' | 'ready' | 'off' | 'error';
  let stage = $state<Stage>('loading');
  let learner = '';
  let token = '';
  let name = $state<WallName | null>(null);
  let hidden = $state(false);
  let boards = $state<MyBoard[]>([]);
  let busy = $state(false);
  let message = $state('');

  async function db<T>(path: string, init: { method?: string; body?: string } = {}): Promise<T> {
    const res = await fetch(`/db/rest/v1/${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json'
      }
    });
    if (!res.ok) throw new Error((await res.text().catch(() => '')) || String(res.status));
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  const rpc = <T,>(fn: string, args: Record<string, unknown> = {}) =>
    db<T>(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });

  async function load() {
    const [me] = await db<Record<string, unknown>[]>(
      `learners?select=wall_adjective,wall_animal,wall_number,nuggets_wall_hidden&id=eq.${learner}`,
      { method: 'GET' }
    );
    name = readWallName(me?.['wall_adjective'], me?.['wall_animal'], me?.['wall_number']);
    hidden = me?.['nuggets_wall_hidden'] === true;
    boards = readMyBoards(await rpc('my_nuggets_boards'));
  }

  const boardOf = (classId: string) => (choice: BoardChoice) =>
    choice.way === 'fastest'
      ? rpc('nuggets_class_fastest', { p_class: classId, p_nugget: weekly })
      : rpc('nuggets_class_board_by', { p_class: classId, p_way: choice.way, p_view: choice.time });

  onMount(async () => {
    const id = currentLearner(window.sessionStorage, Date.now());
    if (!id) return void (stage = 'signin');
    if (!navigator.onLine) return void (stage = 'offline');
    const live = await liveSessions(browserStore(), Date.now() / 1000);
    const session = live.find((s) => s.learnerId === id);
    if (!session) return void (stage = 'signin');
    learner = id;
    token = session.token;
    try {
      await load();
      stage = 'ready';
    } catch (e) {
      stage = /switched off/.test(String((e as Error)?.message)) ? 'off' : 'error';
    }
  });

  async function save(next: WallName | null) {
    busy = true;
    message = '';
    try {
      await rpc('set_nuggets_wall_name', {
        p_learner: learner,
        p_adjective: next?.adjective ?? null,
        p_animal: next?.animal ?? null,
        p_number: next?.number ?? null
      });
      await load();
      message = next ? t('nuggets_wall_name_saved') : t('nuggets_wall_name_removed');
    } catch {
      message = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }
</script>

<div class="nugget-wall" data-testid="nugget-wall" data-stage={stage}>
  {#if stage === 'loading'}
    <p class="muted">…</p>
  {:else if stage === 'signin'}
    <p data-testid="nugget-wall-signin">{t('nuggets_wall_signin')}</p>
  {:else if stage === 'offline'}
    <p>{t('nuggets_wall_offline')}</p>
  {:else if stage === 'off'}
    <p>{t('nuggets_wall_off')}</p>
  {:else if stage === 'error'}
    <p role="status">{t('nuggets_wall_error')}</p>
  {:else}
    <section class="card" aria-labelledby="wall-name-title">
      <h2 id="wall-name-title">{t('nuggets_wall_name_title')}</h2>
      <p class="muted">{t('nuggets_wall_name_about')}</p>
      {#key name}
        <WallNamePicker value={name} {t} {busy} onsave={save} />
      {/key}
      {#if hidden}<p class="muted" data-testid="nugget-wall-hidden">
          {t('nuggets_wall_board_hidden')}
        </p>{/if}
      {#if message}<p role="status">{message}</p>{/if}
    </section>
    {#if boards.length === 0}
      <p data-testid="nugget-wall-none">{t('nuggets_wall_none')}</p>
    {:else}
      {#each boards as board (board.class_id)}
        <section class="card" aria-labelledby={`board-${board.class_id}`}>
          <h2 id={`board-${board.class_id}`}>{board.class_name}</h2>
          {#key name}
            <NuggetBoardChooser id={board.class_id} load={boardOf(board.class_id)} {t} {choices} />
          {/key}
        </section>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .nugget-wall {
    display: grid;
    gap: var(--space-4);
  }
  .card {
    display: grid;
    gap: var(--space-2);
  }
  h2,
  p {
    margin: 0;
  }
</style>
