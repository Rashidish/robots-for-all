<script lang="ts">
  // The Nugget builder in the class console (nuggets NG-7, NG-h1; migration 0544): the class's
  // teachers and coaches make a Nugget from the simulator template (a world, one or two other
  // maps, whether the robot must reach the world's goal, the short star and Bona's tip). Its
  // learners find it on /nuggets/ at once; nobody outside the class sees it. The words are
  // checked here (no links, emails or phone numbers; the automatic safety check) and again by
  // the database.
  import type { AccountClient } from '../account/client';
  import {
    builderProblems,
    readClassNuggets,
    TIP_MAX,
    TITLE_MAX,
    type BuilderWorld,
    type ClassNugget
  } from '../nuggets/builder';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let worlds = $state<BuilderWorld[]>([]);
  let mine = $state<ClassNugget[] | null>(null);
  let editing = $state<string | null>(null);
  let world = $state('');
  let mapOne = $state('');
  let mapTwo = $state('');
  let needsGoal = $state(true);
  let short = $state('8');
  let title = $state('');
  let tip = $state('');
  let problems = $state<string[]>([]);
  let message = $state('');
  let busy = $state(false);
  let loaded = false;

  const goalWorld = $derived(worlds.find((w) => w.id === world)?.goal ?? false);

  async function load() {
    if (loaded) return;
    loaded = true;
    message = '';
    try {
      const res = await fetch('/nuggets-worlds.json');
      if (res.ok) worlds = ((await res.json()) as { worlds: BuilderWorld[] }).worlds;
      await refresh();
    } catch {
      loaded = false;
      message = t('account_error');
    }
  }

  async function refresh() {
    const rows = await client.select<unknown>(
      'class_nuggets',
      'id,world,maps,needs_goal,short,title,tip',
      `class_id=eq.${classId}&order=made_at.desc`
    );
    mine = readClassNuggets(rows);
  }

  function clear() {
    editing = null;
    world = '';
    mapOne = '';
    mapTwo = '';
    needsGoal = true;
    short = '8';
    title = '';
    tip = '';
    problems = [];
  }

  function edit(n: ClassNugget) {
    editing = n.id;
    world = n.world;
    mapOne = n.maps[0] ?? '';
    mapTwo = n.maps[1] ?? '';
    needsGoal = n.needsGoal;
    short = String(n.short);
    title = n.title;
    tip = n.tip;
    problems = [];
    message = '';
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    message = '';
    const form = {
      world,
      maps: [mapOne, mapTwo].filter((m) => m !== ''),
      needsGoal: needsGoal && goalWorld,
      short: Number(short),
      title: title.trim(),
      tip: tip.trim()
    };
    problems = builderProblems(form, worlds);
    if (problems.length > 0) return;
    busy = true;
    try {
      await client.rpc('save_class_nugget', {
        p_class: classId,
        p_id: editing,
        p_world: form.world,
        p_maps: form.maps,
        p_needs_goal: form.needsGoal,
        p_short: form.short,
        p_title: form.title,
        p_tip: form.tip
      });
      clear();
      message = t('nuggets_builder_saved');
      await refresh();
    } catch (err) {
      message = (err as Error).message || t('account_error');
    } finally {
      busy = false;
    }
  }

  async function remove(n: ClassNugget) {
    if (!window.confirm(t('nuggets_builder_delete_sure'))) return;
    busy = true;
    message = '';
    try {
      await client.rpc('delete_class_nugget', { p_id: n.id });
      if (editing === n.id) clear();
      await refresh();
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  const worldWords = (id: string) => worlds.find((w) => w.id === id)?.words || id;
</script>

<details
  class="nugget-builder"
  data-testid="nugget-builder"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && load()}
>
  <summary>{t('nuggets_builder_title')}</summary>
  <p class="muted">{t('nuggets_builder_about')}</p>
  {#if mine && mine.length > 0}
    <ul>
      {#each mine as n (n.id)}
        <li data-testid="builder-nugget">
          <strong>{n.title}</strong>
          <span class="muted">{worldWords(n.world)}</span>
          <span class="buttons">
            <button type="button" disabled={busy} onclick={() => edit(n)}>
              {t('nuggets_builder_edit')}
            </button>
            <button type="button" disabled={busy} onclick={() => remove(n)}>
              {t('nuggets_builder_delete')}
            </button>
          </span>
        </li>
      {/each}
    </ul>
  {:else if mine}
    <p class="muted" data-testid="builder-none">{t('nuggets_builder_none')}</p>
  {/if}
  {#if mine}
    <form onsubmit={save} novalidate>
      <h3>{editing ? t('nuggets_builder_change') : t('nuggets_builder_new')}</h3>
      <label>
        {t('nuggets_builder_world')}
        <select bind:value={world} required>
          <option value="">{t('nuggets_builder_pick')}</option>
          {#each worlds as w (w.id)}<option value={w.id}>{w.words || w.id}</option>{/each}
        </select>
      </label>
      <label>
        {t('nuggets_builder_map')}
        <select bind:value={mapOne}>
          <option value="">{t('nuggets_builder_pick')}</option>
          {#each worlds.filter((w) => w.id !== world) as w (w.id)}
            <option value={w.id}>{w.words || w.id}</option>
          {/each}
        </select>
      </label>
      <label>
        {t('nuggets_builder_map_two')}
        <select bind:value={mapTwo}>
          <option value="">{t('nuggets_builder_none_map')}</option>
          {#each worlds.filter((w) => w.id !== world && w.id !== mapOne) as w (w.id)}
            <option value={w.id}>{w.words || w.id}</option>
          {/each}
        </select>
      </label>
      {#if goalWorld}
        <label class="tick">
          <input type="checkbox" bind:checked={needsGoal} />
          {t('nuggets_builder_goal')}
        </label>
      {/if}
      <label>
        {t('nuggets_builder_short')}
        <input type="number" inputmode="numeric" min="1" max="200" bind:value={short} />
      </label>
      <label>
        {t('nuggets_builder_name')}
        <input type="text" maxlength={TITLE_MAX} bind:value={title} />
      </label>
      <label>
        {t('nuggets_builder_tip')}
        <textarea maxlength={TIP_MAX} rows="3" bind:value={tip}></textarea>
      </label>
      {#if problems.length > 0}
        <ul class="problems" role="alert">
          {#each problems as p (p)}<li>{t(p)}</li>{/each}
        </ul>
      {/if}
      <p class="buttons">
        <button type="submit" disabled={busy}>{t('nuggets_builder_save')}</button>
        {#if editing}
          <button type="button" disabled={busy} onclick={clear}>
            {t('nuggets_builder_cancel')}
          </button>
        {/if}
      </p>
    </form>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  li {
    display: grid;
    gap: var(--space-1);
  }
  form {
    display: grid;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  label {
    display: grid;
    gap: var(--space-1);
  }
  label.tick {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  select,
  input[type='text'],
  input[type='number'],
  textarea {
    max-width: 100%;
    min-width: 0;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .problems {
    color: var(--color-error, inherit);
  }
  h3 {
    margin: 0;
  }
</style>
