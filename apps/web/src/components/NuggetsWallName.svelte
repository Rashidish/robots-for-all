<script lang="ts">
  // A wall name picker (nuggets NG-36, NG-e2b): an adjective and an animal from our word list and a
  // number 1–99, so the name on a board can't be a real name, a school, a place or a phone number.
  // Used by the learner on /nuggets/wall/ and by the parent for each child on Your account. The
  // server checks the list again (set_nuggets_wall_name, migration 0556).
  import {
    randomWallName,
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    wallNameWords,
    type WallName
  } from '../nuggets/wall';

  interface Props {
    labels: Record<string, string>;
    /** Tells the fields apart when there are several pickers on a page. */
    id: string;
    value: WallName | null;
    /** Saves the name (null takes it away); throws when it didn't work. */
    save: (name: WallName | null) => Promise<void>;
  }
  let { labels, id, value, save }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const start = value ?? randomWallName();
  let adjective = $state(start.adjective);
  let animal = $state(start.animal);
  let number = $state(String(start.number));
  let current = $state<WallName | null>(value);
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  function pick() {
    const r = randomWallName();
    adjective = r.adjective;
    animal = r.animal;
    number = String(r.number);
  }

  async function keep(name: WallName | null) {
    busy = true;
    message = '';
    error = '';
    try {
      await save(name);
      current = name;
      message = t('nuggets_wall_saved');
    } catch {
      error = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      error = t('nuggets_wall_bad_number');
      return;
    }
    void keep({ adjective, animal, number: n });
  }
</script>

<form class="wall-name" data-testid="wall-name" novalidate onsubmit={submit}>
  <p data-testid="wall-name-now">
    {current
      ? t('nuggets_wall_name_is').replace('{name}', wallNameWords(current, t))
      : t('nuggets_wall_name_none')}
  </p>
  <div class="fields">
    <label for={`${id}-adjective`}>{t('nuggets_wall_adjective')}</label>
    <select id={`${id}-adjective`} bind:value={adjective}>
      {#each WALL_ADJECTIVES as a (a)}
        <option value={a}>{t(`nuggets_wall_adjective_${a}`)}</option>
      {/each}
    </select>
    <label for={`${id}-animal`}>{t('nuggets_wall_animal')}</label>
    <select id={`${id}-animal`} bind:value={animal}>
      {#each WALL_ANIMALS as a (a)}
        <option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>
      {/each}
    </select>
    <label for={`${id}-number`}>{t('nuggets_wall_number')}</label>
    <input
      id={`${id}-number`}
      type="number"
      inputmode="numeric"
      min="1"
      max="99"
      step="1"
      bind:value={number}
    />
  </div>
  <p class="actions">
    <button type="submit" class="button" disabled={busy}>{t('nuggets_wall_save')}</button>
    <button type="button" class="plain" disabled={busy} onclick={pick}>
      {t('nuggets_wall_random')}
    </button>
    {#if current}
      <button type="button" class="plain" disabled={busy} onclick={() => keep(null)}>
        {t('nuggets_wall_remove')}
      </button>
    {/if}
  </p>
  {#if message}<p role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

<style>
  .fields {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-2);
    align-items: center;
    max-width: 22rem;
  }
  .fields select,
  .fields input {
    min-height: 44px;
    min-width: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  p {
    margin: var(--space-2) 0 0;
  }
</style>
