<script lang="ts">
  // Nuggets NG-e2b (docs/specs/nuggets.md NG-36, NG-37): on the parent's page, a child's wall of
  // fame: the parent's switch (hidden, the child is on no board anyone else sees, and still sees
  // their own place) and the child's wall name from our word list, picked or taken off by the
  // parent (migration 0526). Shown only while the page hands over the wall words (the wall is on).
  import type { AccountClient } from '../account/client';
  import {
    randomWallName,
    readWallName,
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    wallNameText,
    type WallName,
    type WallWords
  } from '../nuggets/wall-words';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    learner: string;
    name: WallName | null;
    hidden: boolean;
  }
  let { client, labels, learner, name, hidden }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const words: WallWords = {
    adjectives: Object.fromEntries(
      WALL_ADJECTIVES.map((id) => [id, labels[`nuggets_wall_adjective_${id}`] ?? id])
    ),
    animals: Object.fromEntries(
      WALL_ANIMALS.map((id) => [id, labels[`nuggets_wall_animal_${id}`] ?? id])
    ),
    pattern: labels['nuggets_wall_name_pattern'] ?? '{adjective} {animal} {number}'
  };

  let kept = $state<WallName | null>(name);
  let isHidden = $state(hidden);
  let adjective = $state<string>(name?.adjective ?? WALL_ADJECTIVES[0]);
  let animal = $state<string>(name?.animal ?? WALL_ANIMALS[0]);
  let number = $state<number>(name?.number ?? 1);
  let busy = $state(false);
  let said = $state('');

  async function run(job: () => Promise<void>) {
    busy = true;
    said = '';
    try {
      await job();
      said = t('children_wall_saved');
    } catch {
      said = t('account_error');
    } finally {
      busy = false;
    }
  }

  const save = (n: WallName | null) =>
    run(async () => {
      await client.rpc('set_nuggets_wall_name', {
        p_learner: learner,
        p_adjective: n?.adjective ?? null,
        p_animal: n?.animal ?? null,
        p_number: n?.number ?? null
      });
      kept = n;
    });

  const setHidden = (on: boolean) =>
    run(async () => {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: learner, p_hidden: on });
      isHidden = on;
    });

  function pick() {
    const n = randomWallName();
    adjective = n.adjective;
    animal = n.animal;
    number = n.number;
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const n = readWallName({ adjective, animal, number: Number(number) });
    if (n) void save(n);
    else said = t('account_error');
  }
</script>

<details class="helper-control" data-testid="child-wall">
  <summary>
    {t('children_wall_title')}:
    <strong>
      {isHidden
        ? t('children_wall_hidden')
        : kept
          ? wallNameText(kept, words)
          : t('children_wall_no_name')}
    </strong>
  </summary>
  <p class="muted">{t('children_wall_about')}</p>
  <label class="check">
    <input
      type="checkbox"
      checked={isHidden}
      disabled={busy}
      onchange={(e) => setHidden(e.currentTarget.checked)}
    />
    {t('children_wall_hide')}
  </label>
  <form class="wall-name" onsubmit={submit}>
    <label>
      {t('children_wall_adjective')}
      <select bind:value={adjective} disabled={busy}>
        {#each WALL_ADJECTIVES as id (id)}
          <option value={id}>{words.adjectives[id]}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('children_wall_animal')}
      <select bind:value={animal} disabled={busy}>
        {#each WALL_ANIMALS as id (id)}
          <option value={id}>{words.animals[id]}</option>
        {/each}
      </select>
    </label>
    <label>
      {t('children_wall_number')}
      <input type="number" min="1" max="99" step="1" required bind:value={number} disabled={busy} />
    </label>
    <p class="wall-buttons">
      <button type="button" class="plain" onclick={pick} disabled={busy}>
        {t('children_wall_pick')}
      </button>
      <button type="submit" class="button" disabled={busy}>{t('children_wall_save')}</button>
      {#if kept}
        <button type="button" class="plain" onclick={() => save(null)} disabled={busy}>
          {t('children_wall_remove')}
        </button>
      {/if}
    </p>
  </form>
  <p role="status">{said}</p>
</details>

<style>
  .wall-name {
    display: grid;
    gap: var(--space-2);
    max-width: 24rem;
  }

  .wall-name label {
    display: grid;
    gap: var(--space-1);
  }

  .wall-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
