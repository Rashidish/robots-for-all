<script lang="ts">
  // A parent's approval of their child's project shares (project library spec PL-2, PL-a3): each
  // share waiting for them with its title, description and steps, and Yes, share it or Not yet.
  // Yes sends it on to the AI judge; Not yet sends it back to the child to change. Nothing shows
  // when no share is waiting (and none can be, until learners may share).
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';

  interface Waiting {
    id: string;
    nickname: string;
    title: string;
    description: string;
    steps: string[];
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let waiting = $state<Waiting[]>([]);
  let busy = $state(false);
  let error = $state('');
  let done = $state('');

  async function load() {
    try {
      const rows = await client.rpc<Waiting[] | null>('library_awaiting_approval');
      waiting = Array.isArray(rows) ? rows : [];
    } catch {
      // Offline or an older database: nothing to approve shows.
      waiting = [];
    }
  }
  onMount(load);

  async function decide(id: string, approve: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('library_parent_decide', { p_project: id, p_approve: approve });
      done = t(approve ? 'parent_project_approved' : 'parent_project_not_yet_done');
      await load();
    } catch {
      error = t('parent_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if waiting.length > 0 || done}
  <section aria-labelledby="parent-projects-title">
    <h2 id="parent-projects-title">{t('parent_project_title')}</h2>
    <p>{t('parent_project_intro')}</p>
    {#each waiting as p (p.id)}
      <article class="share">
        <p class="muted">{p.nickname}</p>
        <h3>{p.title}</h3>
        <p>{p.description}</p>
        {#if p.steps.length}
          <ol>
            {#each p.steps as step, i (i)}<li>{step}</li>{/each}
          </ol>
        {/if}
        <p class="muted">{t('parent_project_licence')}</p>
        <div class="buttons">
          <button type="button" class="button" disabled={busy} onclick={() => decide(p.id, true)}>
            {t('parent_project_yes')}
          </button>
          <button type="button" disabled={busy} onclick={() => decide(p.id, false)}>
            {t('parent_project_not_yet')}
          </button>
        </div>
      </article>
    {/each}
    {#if done}<p role="status">{done}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .share {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .buttons button {
    min-height: 44px;
  }
</style>
