<script lang="ts">
  // Set stories for a class or family group (junior-stories spec S-5): the stories its learners
  // see first, under "Set for you". Stored on the class only (migration 0033), never on a child.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import { storyChoices } from '../junior/story-index';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const choices = storyChoices();
  const key = (id: string) => `stories_story_${id.replace(/-/g, '_')}`;

  let picked = $state<Record<string, boolean>>({});
  let scene = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');

  onMount(async () => {
    try {
      const rows = await client.select<{ story_id: string; scene: string | null }>(
        'class_story_sets',
        'story_id,scene',
        `class_id=eq.${classId}`
      );
      picked = Object.fromEntries(rows.map((r) => [r.story_id, true]));
      scene = Object.fromEntries(rows.flatMap((r) => (r.scene ? [[r.story_id, r.scene]] : [])));
    } catch {
      // Offline: shown empty; saving needs a connection anyway.
    }
  });

  async function save() {
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_stories', {
        p_class: classId,
        p_stories: choices
          .filter((c) => picked[c.id])
          .map((c) => ({
            story: c.id,
            scene: c.scenes.length > 1 ? (scene[c.id] ?? c.scenes[0]) : null
          }))
      });
      message = t('stories_sets_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="story-sets">
  <summary>{t('stories_sets_title')}</summary>
  <p class="muted">{t('stories_sets_about')}</p>
  <ul>
    {#each choices as c, i (c.id)}
      <li>
        <label class="check">
          <input type="checkbox" bind:checked={picked[c.id]} />
          {i + 1}. {t(key(c.id))}
        </label>
        {#if picked[c.id] && c.scenes.length > 1}
          <label class="scene">
            {t('stories_scene')}
            <select bind:value={scene[c.id]}>
              {#each c.scenes as s (s)}<option value={s}>{t(`stories_scene_${s}`)}</option>{/each}
            </select>
          </label>
        {/if}
      </li>
    {/each}
  </ul>
  <button class="button" type="button" disabled={busy} onclick={save}>
    {t('stories_sets_save')}
  </button>
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .check,
  .scene {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .scene {
    margin-left: var(--space-5);
  }
  select {
    min-height: 44px;
  }
</style>
