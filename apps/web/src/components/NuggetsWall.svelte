<script lang="ts">
  // The wall of fame's class boards (nuggets NG-e2a; NG-31, NG-35, NG-36, NG-38) on /nuggets/wall/.
  // A signed-in learner picks a wall name from our word list and sees the boards of their classes
  // that the teacher shows to the class; a signed-in teacher or coach sees each of their classes'
  // boards and chooses who sees it. Nobody's real name or nickname is ever on a board, and a board
  // with fewer than 10 people shows no ranks (the database decides, migration 0537).
  import { browserClient } from '../account/client';
  import {
    browserStore,
    currentLearner,
    liveSessions,
    type LearnerSession
  } from '../learner/sessions';
  import {
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    fetchBoard,
    fetchMyBoards,
    fetchWallName,
    randomWallName,
    saveWallName,
    saveWhoSees,
    wallNameText,
    type Board,
    type WallName
  } from '../nuggets/wall';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  type Shown = { id: string; name: string; who?: 'staff' | 'class'; board: Board | null };
  let view = $state<'loading' | 'learner' | 'staff' | 'none' | 'offline'>('loading');
  let learner: LearnerSession | null = null;
  let adultToken = '';
  let kept = $state<WallName | null>(null);
  let pick = $state<WallName>(randomWallName());
  let saving = $state<'' | 'saved' | 'failed'>('');
  let boards = $state<Shown[]>([]);

  async function signedInLearner(): Promise<LearnerSession | null> {
    try {
      const id = currentLearner(window.sessionStorage, Date.now());
      if (!id) return null;
      const live = await liveSessions(browserStore(), Date.now() / 1000);
      return live.find((s) => s.learnerId === id) ?? null;
    } catch {
      return null;
    }
  }

  async function boardOrNull(token: string, id: string): Promise<Board | null> {
    try {
      return await fetchBoard(fetch, token, id);
    } catch {
      return null;
    }
  }

  async function load() {
    try {
      learner = await signedInLearner();
      if (learner) {
        const me = learner;
        kept = await fetchWallName(fetch, me.token, me.learnerId);
        if (kept) pick = { ...kept };
        const mine = await fetchMyBoards(fetch, me.token);
        boards = await Promise.all(
          mine.map(async (c) => ({ ...c, board: await boardOrNull(me.token, c.id) }))
        );
        view = 'learner';
        return;
      }
      const client = browserClient();
      const session = await client.session();
      if (!session) {
        view = 'none';
        return;
      }
      adultToken = session.accessToken;
      const rows = await client.select<{ id: string; name: string; nuggets_board: string }>(
        'classes',
        'id,name,nuggets_board',
        'order=name'
      );
      boards = await Promise.all(
        rows.map(async (c) => ({
          id: c.id,
          name: c.name,
          who: c.nuggets_board === 'class' ? ('class' as const) : ('staff' as const),
          board: await boardOrNull(adultToken, c.id)
        }))
      );
      view = 'staff';
    } catch {
      view = 'offline';
    }
  }
  $effect(() => {
    void load();
  });

  function shuffle() {
    pick = randomWallName();
    saving = '';
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!learner) return;
    const n = Math.round(Number(pick.number));
    if (!(n >= 1 && n <= 99)) {
      saving = 'failed';
      return;
    }
    try {
      await saveWallName(fetch, learner.token, learner.learnerId, { ...pick, number: n });
      kept = { ...pick, number: n };
      saving = 'saved';
    } catch {
      saving = 'failed';
    }
  }

  async function choose(c: Shown, who: 'staff' | 'class') {
    const before = c.who;
    c.who = who;
    try {
      await saveWhoSees(fetch, adultToken, c.id, who);
    } catch {
      c.who = before;
    }
  }
</script>

{#snippet showBoard(c: Shown)}
  <section class="card board" aria-labelledby={`board-${c.id}`} data-testid="nuggets-board">
    <h2 id={`board-${c.id}`}>{c.name}</h2>
    {#if c.who}
      <fieldset class="who">
        <legend>{t('nuggets_wall_who_sees')}</legend>
        <label class="check">
          <input
            type="radio"
            name={`who-${c.id}`}
            checked={c.who === 'staff'}
            onchange={() => choose(c, 'staff')}
          />
          {t('nuggets_wall_who_staff')}
        </label>
        <label class="check">
          <input
            type="radio"
            name={`who-${c.id}`}
            checked={c.who === 'class'}
            onchange={() => choose(c, 'class')}
          />
          {t('nuggets_wall_who_class')}
        </label>
      </fieldset>
    {/if}
    {#if !c.board}
      <p class="muted">{t('nuggets_wall_board_off')}</p>
    {:else}
      <p><span class="chip">{t('nuggets_wall_taking_part', { n: c.board.takingPart })}</span></p>
      {#if c.board.ranked}
        <table>
          <thead>
            <tr>
              <th scope="col">{t('nuggets_wall_place')}</th>
              <th scope="col">{t('nuggets_wall_who')}</th>
              <th scope="col">{t('nuggets_wall_stars')}</th>
            </tr>
          </thead>
          <tbody>
            {#each c.board.top as r, i (i)}
              <tr>
                <td>{r.place}</td>
                <td>{r.name ? wallNameText(r.name, labels) : ''}</td>
                <td>{r.stars}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="muted">{t('nuggets_wall_small')}</p>
      {/if}
      {#if c.board.mine}
        <p class="mine">
          {#if c.board.mine.place !== null}{t('nuggets_wall_your_place', {
              n: c.board.mine.place
            })} ·
          {/if}{t('nuggets_wall_your_stars', { n: c.board.mine.stars })}
        </p>
      {/if}
    {/if}
  </section>
{/snippet}

{#if view === 'loading'}
  <p class="muted">{t('nuggets_wall_loading')}</p>
{:else if view === 'none'}
  <p data-testid="nuggets-wall-sign-in">{t('nuggets_wall_sign_in')}</p>
{:else if view === 'offline'}
  <p role="status">{t('nuggets_wall_offline')}</p>
{:else if view === 'learner'}
  <form class="card" onsubmit={save} data-testid="nuggets-wall-name">
    <h2>{t('nuggets_wall_name_heading')}</h2>
    <p>
      {kept
        ? t('nuggets_wall_name_now', { name: wallNameText(kept, labels) })
        : t('nuggets_wall_name_none')}
    </p>
    <label>
      {t('nuggets_wall_adjective')}
      <select bind:value={pick.adjective}>
        {#each WALL_ADJECTIVES as w (w)}
          <option value={w}>{t(`nuggets_wall_adjective_${w}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('nuggets_wall_animal')}
      <select bind:value={pick.animal}>
        {#each WALL_ANIMALS as w (w)}
          <option value={w}>{t(`nuggets_wall_animal_${w}`)}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('nuggets_wall_number')}
      <input type="number" min="1" max="99" step="1" inputmode="numeric" bind:value={pick.number} />
    </label>
    <p class="actions">
      <button type="button" class="button secondary" onclick={shuffle}>
        {t('nuggets_wall_shuffle')}
      </button>
      <button type="submit" class="button">{t('nuggets_wall_save')}</button>
    </p>
    <p role="status">
      {saving === 'saved'
        ? t('nuggets_wall_saved')
        : saving === 'failed'
          ? t('nuggets_wall_not_saved')
          : ''}
    </p>
  </form>
  {#if boards.length === 0}
    <p class="muted">{t('nuggets_wall_no_boards')}</p>
  {/if}
  {#each boards as c (c.id)}{@render showBoard(c)}{/each}
{:else}
  <h2>{t('nuggets_wall_staff_heading')}</h2>
  {#if boards.length === 0}
    <p class="muted">{t('nuggets_wall_staff_none')}</p>
  {/if}
  {#each boards as c (c.id)}{@render showBoard(c)}{/each}
{/if}

<style>
  form label {
    display: block;
    margin-block: 0.5rem;
  }
  form select,
  form input {
    display: block;
    min-height: 44px;
    width: 100%;
    max-width: 20rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .who {
    border: 0;
    padding: 0;
    margin-block: 0.5rem;
  }
  .who label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: start;
    padding: 0.35rem 0.25rem;
  }
  .mine {
    font-weight: 600;
  }
</style>
