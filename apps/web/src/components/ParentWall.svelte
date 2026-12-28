<script lang="ts">
  // The parent's part of the Nuggets wall of fame (nuggets NG-e2b; NG-36, NG-37): for each child,
  // the wall name they show by on class boards (picked from our word list, never typed) and the
  // switch that takes them off every board anyone else sees. Nothing shows without children.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import {
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    randomWallName,
    readWallName,
    type WallName
  } from '../nuggets/wall';

  interface Child {
    learner: string;
    nickname: string;
    name: WallName | null;
    pick: WallName;
    hidden: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const numbers = Array.from({ length: 99 }, (_, i) => i + 1);

  let children = $state<Child[]>([]);
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      const rows = await client.rpc<
        { learner: string; nickname: string; hidden: boolean }[] | null
      >('my_children_walls');
      children = (Array.isArray(rows) ? rows : []).map((r) => {
        const name = readWallName(r);
        return {
          learner: r.learner,
          nickname: r.nickname,
          name,
          pick: name ?? randomWallName(),
          hidden: r.hidden === true
        };
      });
    } catch {
      // Offline or an older database: nothing to change shows.
      children = [];
    }
  });

  async function run(job: () => Promise<unknown>) {
    busy = true;
    error = '';
    try {
      await job();
    } catch {
      error = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }

  const keepName = (child: Child) =>
    run(async () => {
      await client.rpc('set_nuggets_wall_name', {
        p_learner: child.learner,
        p_adjective: child.pick.adjective,
        p_animal: child.pick.animal,
        p_number: child.pick.number
      });
      child.name = { ...child.pick };
    });

  const removeName = (child: Child) =>
    run(async () => {
      await client.rpc('set_nuggets_wall_name', {
        p_learner: child.learner,
        p_adjective: null,
        p_animal: null,
        p_number: null
      });
      child.name = null;
    });

  const show = (child: Child, on: boolean) =>
    run(async () => {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: child.learner, p_hidden: !on });
      child.hidden = !on;
    });
</script>

{#if children.length > 0}
  <section aria-labelledby="parent-wall-title" data-testid="parent-wall">
    <h2 id="parent-wall-title">{t('nuggets_wall_parent_title')}</h2>
    <p>{t('nuggets_wall_parent_about')}</p>
    <ul class="kids">
      {#each children as child (child.learner)}
        <li data-testid="parent-wall-child">
          <strong>{child.nickname}</strong>
          <label class="tick">
            <input
              type="checkbox"
              checked={!child.hidden}
              disabled={busy}
              onchange={(e) => show(child, e.currentTarget.checked)}
              data-testid="parent-wall-show"
            />
            {t('nuggets_wall_parent_show')}
          </label>
          <fieldset>
            <legend>{t('nuggets_wall_parent_name')}</legend>
            <label>
              {t('nuggets_wall_adjective')}
              <select bind:value={child.pick.adjective} disabled={busy}>
                {#each WALL_ADJECTIVES as a (a)}
                  <option value={a}>{t(`nuggets_wall_adjective_${a}`)}</option>
                {/each}
              </select>
            </label>
            <label>
              {t('nuggets_wall_animal')}
              <select bind:value={child.pick.animal} disabled={busy}>
                {#each WALL_ANIMALS as a (a)}
                  <option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>
                {/each}
              </select>
            </label>
            <label>
              {t('nuggets_wall_number')}
              <select bind:value={child.pick.number} disabled={busy}>
                {#each numbers as n (n)}
                  <option value={n}>{n}</option>
                {/each}
              </select>
            </label>
            <div class="buttons">
              <button
                type="button"
                class="button"
                disabled={busy}
                onclick={() => keepName(child)}
                data-testid="parent-wall-keep"
              >
                {t('nuggets_wall_save')}
              </button>
              {#if child.name}
                <button
                  type="button"
                  class="button secondary"
                  disabled={busy}
                  onclick={() => removeName(child)}
                >
                  {t('nuggets_wall_parent_remove')}
                </button>
              {/if}
            </div>
          </fieldset>
        </li>
      {/each}
    </ul>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .kids {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .tick {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  fieldset label {
    display: grid;
    gap: var(--space-1);
  }
  select {
    min-height: 44px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    width: 100%;
  }
</style>
