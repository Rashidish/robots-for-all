<script lang="ts">
  // My wall of fame (nuggets NG-31, NG-35 to NG-37; NG-e2b), on the learner's own page: pick a
  // wall name from our word list (never their own name), and see the class boards their teacher
  // opened to the class: the top 10 and their own place, no places under 10 people. A child whose
  // parent left them off still sees their own place, shown to no one else. Needs a connection.
  import { onMount } from 'svelte';
  import { readBoard, WALL_ADJECTIVES, WALL_ANIMALS, wallName, type Board } from '../nuggets/wall';

  interface Props {
    labels: Record<string, string>;
    learnerId: string;
    token: string;
  }
  let { labels, learnerId, token }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Mine {
    wall_adjective: string | null;
    wall_animal: string | null;
    wall_number: number | null;
    nuggets_wall_hidden: boolean;
  }

  let mine = $state<Mine | null>(null);
  let adjective = $state<string>(WALL_ADJECTIVES[0]);
  let animal = $state<string>(WALL_ANIMALS[0]);
  let number = $state(1);
  let boards = $state<{ id: string; name: string; board: Board }[] | null>(null);
  let busy = $state(false);
  let message = $state('');
  let offline = $state(false);

  const name = $derived(
    mine ? wallName(t, mine.wall_adjective, mine.wall_animal, mine.wall_number) : null
  );

  async function db(path: string, body?: unknown): Promise<Response> {
    return fetch(`/db/rest/v1/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }

  async function loadBoards() {
    const res = await db('rpc/my_nuggets_boards', {});
    if (!res.ok) throw new Error(String(res.status));
    const list = (await res.json()) as { class_id: string; class_name: string }[];
    const out: { id: string; name: string; board: Board }[] = [];
    for (const c of list) {
      const r = await db('rpc/nuggets_class_board', { p_class: c.class_id });
      if (r.ok)
        out.push({ id: c.class_id, name: c.class_name, board: readBoard(await r.json(), t) });
    }
    boards = out;
  }

  onMount(async () => {
    if (!navigator.onLine) {
      offline = true;
      return;
    }
    try {
      const res = await db(
        `learners?select=wall_adjective,wall_animal,wall_number,nuggets_wall_hidden&id=eq.${learnerId}`
      );
      if (!res.ok) throw new Error(String(res.status));
      const [row] = (await res.json()) as Mine[];
      mine = row ?? null;
      if (mine?.wall_adjective && mine.wall_animal && mine.wall_number) {
        adjective = mine.wall_adjective;
        animal = mine.wall_animal;
        number = mine.wall_number;
      }
      await loadBoards();
    } catch {
      offline = true;
    }
  });

  async function save(clear: boolean) {
    busy = true;
    message = '';
    try {
      const n = Math.round(Number(number));
      const res = await db('rpc/set_nuggets_wall_name', {
        p_learner: learnerId,
        p_adjective: clear ? null : adjective,
        p_animal: clear ? null : animal,
        p_number: clear ? null : n
      });
      if (!res.ok) throw new Error(String(res.status));
      if (mine) {
        mine.wall_adjective = clear ? null : adjective;
        mine.wall_animal = clear ? null : animal;
        mine.wall_number = clear ? null : n;
      }
      message = t('nuggets_wall_saved');
      await loadBoards();
    } catch {
      message = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }
</script>

<section aria-labelledby="my-wall-title" data-testid="my-wall">
  <h2 id="my-wall-title">{t('nuggets_wall_title')}</h2>
  {#if offline}
    <p class="muted" data-testid="my-wall-offline">{t('nuggets_wall_offline')}</p>
  {:else if mine}
    <p class="muted">{t('nuggets_wall_about')}</p>
    <p data-testid="my-wall-name">
      {name ? t('nuggets_wall_yours').replace('{name}', name) : t('nuggets_wall_none_yet')}
    </p>
    {#if mine.nuggets_wall_hidden}
      <p class="muted" data-testid="my-wall-hidden">{t('nuggets_wall_hidden')}</p>
    {/if}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <label>
        {t('nuggets_wall_adjective')}
        <select bind:value={adjective} data-testid="my-wall-adjective">
          {#each WALL_ADJECTIVES as a (a)}
            <option value={a}>{t(`nuggets_wall_adjective_${a}`)}</option>
          {/each}
        </select>
      </label>
      <label>
        {t('nuggets_wall_animal')}
        <select bind:value={animal} data-testid="my-wall-animal">
          {#each WALL_ANIMALS as a (a)}
            <option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>
          {/each}
        </select>
      </label>
      <label>
        {t('nuggets_wall_number')}
        <input
          type="number"
          min="1"
          max="99"
          step="1"
          inputmode="numeric"
          required
          bind:value={number}
          data-testid="my-wall-number"
        />
      </label>
      <p class="actions">
        <button class="button" type="submit" disabled={busy}>{t('nuggets_wall_save')}</button>
        {#if name}
          <button class="plain" type="button" disabled={busy} onclick={() => save(true)}>
            {t('nuggets_wall_remove')}
          </button>
        {/if}
      </p>
    </form>
    {#if message}<p role="status">{message}</p>{/if}

    {#if boards && boards.length === 0}
      <p class="muted" data-testid="my-wall-no-boards">{t('nuggets_wall_no_boards')}</p>
    {:else if boards}
      {#each boards as b (b.id)}
        <h3>{b.name}</h3>
        {#if b.board.small}
          <p class="muted">{t('nuggets_board_small')}</p>
        {/if}
        <ol class="board" data-testid="my-wall-board">
          {#each b.board.entries as e, i (i)}
            <li class:me={e.me} data-testid="my-wall-row">
              <span class="place">{e.place ?? ''}</span>
              <span class="who">
                {e.me && name ? `${e.name} (${t('nuggets_wall_you')})` : e.name}
              </span>
              <span class="stars">{t('nuggets_wall_stars').replace('{n}', String(e.stars))}</span>
            </li>
          {/each}
        </ol>
      {/each}
    {/if}
  {/if}
</section>

<style>
  form {
    display: grid;
    gap: var(--space-2);
    max-width: 22rem;
  }
  label {
    display: grid;
    gap: var(--space-1);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
  }
  .board {
    list-style: none;
    padding: 0;
    margin: var(--space-2) 0;
    display: grid;
    gap: var(--space-1);
  }
  .board li {
    display: grid;
    grid-template-columns: 2.5rem 1fr auto;
    gap: var(--space-2);
    padding: var(--space-1) 0;
    border-bottom: 1px solid var(--color-border, currentColor);
  }
  .board li.me {
    font-weight: 700;
  }
  .stars {
    text-align: right;
  }
</style>
