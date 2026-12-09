<script lang="ts">
  // A parent hides their child from the top makers boards, or shows them again (project library
  // PL-16). The child's projects stay shared and their own card is not affected. Nothing shows
  // while children's projects aren't public.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Child {
    learner: string;
    nickname: string;
    hidden: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let children = $state<Child[]>([]);
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      const rows = await client.rpc<Child[] | null>('my_children_boards');
      children = Array.isArray(rows) ? rows : [];
    } catch {
      // Offline or an older database: nothing to change shows.
      children = [];
    }
  });

  async function toggle(child: Child, show: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('library_board_hide', { p_learner: child.learner, p_hidden: !show });
      child.hidden = !show;
    } catch {
      error = t('parent_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if children.length > 0}
  <section aria-labelledby="parent-boards-title">
    <h2 id="parent-boards-title">{t('parent_boards_title')}</h2>
    <p>{t('parent_boards_intro')}</p>
    <ul class="kids">
      {#each children as child (child.learner)}
        <li>
          <label>
            <input
              type="checkbox"
              checked={!child.hidden}
              disabled={busy}
              onchange={(e) => toggle(child, e.currentTarget.checked)}
            />
            {child.nickname}
          </label>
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
  }
  .kids label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
</style>
