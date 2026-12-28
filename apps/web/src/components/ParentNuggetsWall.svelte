<script lang="ts">
  // The wall of fame on the parent's page (nuggets NG-36, NG-37, NG-e2b): each child's wall name,
  // picked from our word list with them, and the parent's switch that keeps the child off every
  // board others see (the child still sees their own stars). From my_children_nuggets_wall
  // (migration 0557); set_nuggets_wall_name and set_nuggets_wall_hidden check it's their child.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { readChildrenWall, type WallChild, type WallName } from '../nuggets/wall';
  import NuggetsWallName from './NuggetsWallName.svelte';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let children = $state<WallChild[]>([]);
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      children = readChildrenWall(await client.rpc('my_children_nuggets_wall'));
    } catch {
      // Offline or an older database: nothing to change shows.
      children = [];
    }
  });

  const saveName = (child: WallChild) => async (name: WallName | null) => {
    await client.rpc('set_nuggets_wall_name', {
      p_learner: child.learner,
      p_adjective: name?.adjective ?? null,
      p_animal: name?.animal ?? null,
      p_number: name?.number ?? null
    });
  };

  async function show(child: WallChild, on: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: child.learner, p_hidden: !on });
      child.hidden = !on;
    } catch {
      error = t('nuggets_wall_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if children.length > 0}
  <section aria-labelledby="parent-wall-title" data-testid="parent-nuggets-wall">
    <h2 id="parent-wall-title">{t('nuggets_wall_parent_title')}</h2>
    <p>{t('nuggets_wall_parent_about')}</p>
    <ul class="kids">
      {#each children as child (child.learner)}
        <li data-testid="parent-wall-child">
          <h3>{child.nickname}</h3>
          <label class="show">
            <input
              type="checkbox"
              checked={!child.hidden}
              disabled={busy}
              onchange={(e) => show(child, e.currentTarget.checked)}
            />
            {t('nuggets_wall_parent_show')}
          </label>
          <NuggetsWallName
            {labels}
            id={`wall-${child.learner}`}
            value={child.name}
            save={saveName(child)}
          />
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
    gap: var(--space-4);
  }
  h3 {
    margin: 0;
  }
  .show {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
</style>
