<script lang="ts">
  // The parent's Wall of fame choices (nuggets NG-36, NG-37; migrations 0540, 0541): for each
  // child whose wall is on, a wall name picked from our word list (never their real name or
  // nickname) and whether they show on class boards. Hidden, the child still plays and sees their
  // own place, shown to no one else. Nothing shows while the wall is off for every child.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import {
    randomWallName,
    WALL_ADJECTIVES,
    WALL_ANIMALS,
    wallName,
    wallNameText,
    type WallName
  } from '../nuggets/wall';

  interface Child {
    learner: string;
    nickname: string;
    adjective: string | null;
    animal: string | null;
    number: number | null;
    hidden: boolean;
  }
  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
  }
  let { client, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, v: Record<string, string>) =>
    Object.entries(v).reduce((s, [k, x]) => s.replaceAll(`{${k}}`, x), t(key));
  const NUMBERS = Array.from({ length: 99 }, (_, i) => i + 1);

  let children = $state<Child[]>([]);
  // The name being picked for each child, started from their own or a random one.
  let picks = $state<Record<string, WallName>>({});
  let saved = $state<Record<string, string>>({});
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      const rows = await client.rpc<Child[] | null>('my_children_nuggets_wall');
      children = Array.isArray(rows) ? rows : [];
    } catch {
      // Offline or an older database: nothing to change shows.
      children = [];
    }
    picks = Object.fromEntries(children.map((c) => [c.learner, wallName(c) ?? randomWallName()]));
  });

  async function save(child: Child, name: WallName | null) {
    busy = true;
    error = '';
    try {
      await client.rpc('set_nuggets_wall_name', {
        p_learner: child.learner,
        p_adjective: name?.adjective ?? null,
        p_animal: name?.animal ?? null,
        p_number: name?.number ?? null
      });
      child.adjective = name?.adjective ?? null;
      child.animal = name?.animal ?? null;
      child.number = name?.number ?? null;
      saved[child.learner] = name ? fill('parent_wall_saved', { name: wallNameText(name, t) }) : '';
    } catch {
      error = t('parent_error');
    } finally {
      busy = false;
    }
  }

  async function show(child: Child, on: boolean) {
    busy = true;
    error = '';
    try {
      await client.rpc('set_nuggets_wall_hidden', { p_learner: child.learner, p_hidden: !on });
      child.hidden = !on;
    } catch {
      error = t('parent_error');
    } finally {
      busy = false;
    }
  }
</script>

{#if children.length > 0}
  <section aria-labelledby="parent-wall-title" data-testid="parent-wall">
    <h2 id="parent-wall-title">{t('parent_wall_title')}</h2>
    <p>{t('parent_wall_intro')}</p>
    <ul class="kids">
      {#each children as child (child.learner)}
        {@const pick = picks[child.learner]}
        {@const current = wallName(child)}
        <li>
          <fieldset>
            <legend>{fill('parent_wall_name', { nickname: child.nickname })}</legend>
            <p aria-live="polite">
              {current
                ? wallNameText(current, t)
                : fill('parent_wall_none', { nickname: child.nickname })}
            </p>
            {#if pick}
              <div class="pick">
                <label>
                  {t('parent_wall_adjective')}
                  <select bind:value={pick.adjective} disabled={busy}>
                    {#each WALL_ADJECTIVES as a (a)}
                      <option value={a}>{t(`nuggets_wall_adjective_${a}`)}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  {t('parent_wall_animal')}
                  <select bind:value={pick.animal} disabled={busy}>
                    {#each WALL_ANIMALS as a (a)}
                      <option value={a}>{t(`nuggets_wall_animal_${a}`)}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  {t('parent_wall_number')}
                  <select bind:value={pick.number} disabled={busy}>
                    {#each NUMBERS as n (n)}
                      <option value={n}>{n}</option>
                    {/each}
                  </select>
                </label>
              </div>
              <div class="actions">
                <button type="button" disabled={busy} onclick={() => save(child, { ...pick })}>
                  {t('parent_wall_save')}
                </button>
                {#if current}
                  <button
                    type="button"
                    class="secondary"
                    disabled={busy}
                    onclick={() => save(child, null)}
                  >
                    {t('parent_wall_remove')}
                  </button>
                {/if}
              </div>
              {#if saved[child.learner]}<p role="status">{saved[child.learner]}</p>{/if}
            {/if}
            <label class="tick">
              <input
                type="checkbox"
                checked={!child.hidden}
                disabled={busy}
                onchange={(e) => show(child, e.currentTarget.checked)}
              />
              {fill('parent_wall_show', { nickname: child.nickname })}
            </label>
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
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    padding: var(--space-3);
    margin: 0 0 var(--space-3);
    min-width: 0;
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .pick label {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  select,
  button {
    min-height: 44px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .tick {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
</style>
