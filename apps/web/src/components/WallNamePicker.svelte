<script lang="ts">
  // Picking a wall name (nuggets NG-36; NG-e2b): an adjective, an animal and a number 1–99, each
  // from a list, never typed, so a wall name can't be a real name, a school, a place or a phone
  // number. Used by the learner on /nuggets/wall/ and by the parent on the account page.
  import {
    randomWallName,
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    type WallAdjective,
    type WallAnimal,
    type WallName,
    wallNameWords
  } from '../nuggets/wall';

  interface Props {
    value: WallName | null;
    t: (key: string) => string;
    busy?: boolean;
    /** Saves a name, or null to take it away. */
    onsave: (name: WallName | null) => void;
  }
  let { value, t, busy = false, onsave }: Props = $props();

  // A new picker starts from the name kept, or a name picked at random to change.
  const start = value ?? randomWallName();
  let adjective = $state<WallAdjective>(start.adjective);
  let animal = $state<WallAnimal>(start.animal);
  let number = $state<number>(start.number);
  const id = `wall-${Math.random().toString(36).slice(2, 8)}`;
  const numbers = Array.from({ length: 99 }, (_, i) => i + 1);

  function pick() {
    const r = randomWallName();
    adjective = r.adjective;
    animal = r.animal;
    number = r.number;
  }
</script>

<div class="wall-name" data-testid="wall-name">
  <p data-testid="wall-name-now">
    {value
      ? t('nuggets_wall_name_now').replace('{name}', wallNameWords(value, t))
      : t('nuggets_wall_name_none')}
  </p>
  <div class="pickers">
    <label for={`${id}-a`}>{t('nuggets_wall_name_adjective')}</label>
    <select id={`${id}-a`} bind:value={adjective} disabled={busy} data-testid="wall-adjective">
      {#each WALL_ADJECTIVES as a (a)}<option value={a}>
          {t(`nuggets_wall_adjective_${a}`)}
        </option>{/each}
    </select>
    <label for={`${id}-b`}>{t('nuggets_wall_name_animal')}</label>
    <select id={`${id}-b`} bind:value={animal} disabled={busy} data-testid="wall-animal">
      {#each WALL_ANIMALS as a (a)}<option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>{/each}
    </select>
    <label for={`${id}-n`}>{t('nuggets_wall_name_number')}</label>
    <select id={`${id}-n`} bind:value={number} disabled={busy} data-testid="wall-number">
      {#each numbers as n (n)}<option value={n}>{n}</option>{/each}
    </select>
  </div>
  <div class="actions">
    <button type="button" class="secondary" disabled={busy} onclick={pick}>
      {t('nuggets_wall_name_pick')}
    </button>
    <button
      type="button"
      disabled={busy}
      data-testid="wall-name-save"
      onclick={() => onsave({ adjective, animal, number })}
    >
      {t('nuggets_wall_name_save')}
    </button>
    {#if value}
      <button
        type="button"
        class="secondary"
        disabled={busy}
        data-testid="wall-name-remove"
        onclick={() => onsave(null)}
      >
        {t('nuggets_wall_name_remove')}
      </button>
    {/if}
  </div>
</div>

<style>
  .wall-name {
    display: grid;
    gap: var(--space-2);
  }
  .pickers {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-2);
    align-items: center;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  p {
    margin: 0;
  }
</style>
