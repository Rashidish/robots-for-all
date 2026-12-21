<script lang="ts">
  // Big screen CI v1.1 §2a: the organiser picks which events the screen shows (or all of today's
  // events) and whether it rotates. The address keeps the choice (?events=a,b,c&rotate=30), so
  // the screen can be bookmarked or opened again after a restart.
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import type { MyCompetition } from '../competitions/forms';
  import { screenAddress, todayEvents } from '../competitions/screen-data';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let list = $state<MyCompetition[] | null>(null);
  let chosen = $state<string[]>([]);
  let rotate = $state('off');
  let problem = $state('');
  const today = $derived(todayEvents(list ?? [], Date.now()));

  onMount(async () => {
    try {
      const client = browserClient();
      if (!(await client.session())) {
        problem = t('comp_event_which');
        return;
      }
      list = (await client.rpc<MyCompetition[]>('my_competitions')).filter(
        (c) => c.status !== 'cancelled'
      );
      chosen = today.map((c) => c.id).slice(0, 8);
    } catch {
      problem = t('comp_event_offline');
    }
  });

  function open(ids: string[]) {
    if (ids.length === 0) return;
    location.search =
      ids.length === 1
        ? `?c=${ids[0]}`
        : screenAddress(ids, rotate === 'off' ? null : Number(rotate));
  }
</script>

<section class="picker" data-testid="screen-picker">
  <h2>{t('comp_screen_pick_title')}</h2>
  {#if problem}
    <p role="alert">{problem}</p>
  {:else if list === null}
    <p>{t('comp_loading')}</p>
  {:else if list.length === 0}
    <p>{t('comp_screen_pick_none')}</p>
  {:else}
    <p>{t('comp_screen_pick_intro')}</p>
    <fieldset>
      <legend>{t('comp_screen_pick_events')}</legend>
      {#each list as c (c.id)}
        <label>
          <input
            type="checkbox"
            value={c.id}
            bind:group={chosen}
            disabled={!chosen.includes(c.id) && chosen.length >= 8}
          />
          {c.name}
        </label>
      {/each}
    </fieldset>
    <label class="rotate">
      {t('comp_screen_pick_rotate')}
      <select bind:value={rotate}>
        <option value="off">{t('comp_screen_pick_rotate_off')}</option>
        {#each [20, 30, 45, 60] as s (s)}
          <option value={String(s)}>{s} s</option>
        {/each}
      </select>
    </label>
    <div class="buttons">
      <button type="button" disabled={chosen.length === 0} onclick={() => open(chosen)}>
        {t('comp_screen_pick_open')}
      </button>
      {#if today.length > 0}
        <button
          type="button"
          class="secondary"
          onclick={() => open(today.map((c) => c.id).slice(0, 8))}
        >
          {t('comp_screen_pick_today')}
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .picker {
    max-width: 40rem;
  }
  .picker h2 {
    margin-top: 0;
    color: var(--color-screen-text);
  }
  fieldset {
    border: 2px solid var(--color-screen-edge);
    border-radius: var(--radius-card);
    padding: var(--space-2) var(--space-3);
    margin: 0 0 var(--space-3);
  }
  legend {
    font-weight: 700;
  }
  fieldset label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    overflow-wrap: anywhere;
  }
  .rotate {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  select {
    min-height: 44px;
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
