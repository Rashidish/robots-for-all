<script lang="ts">
  // A learning path for a group (learn your way LW-16, step LW-c3): a club leader, a parent with a
  // family group or a foundation centre picks a path instead of a grade; the group's learners see
  // its next lesson first on their page. School classes keep grades, so this is not shown there
  // (the database refuses it too, migration 0313). With `ages`, a club group also says the ages it
  // is for instead of a grade band (LW-19, migration 0314); a family group has no ages.
  import type { AccountClient } from '../account/client';
  import type { IndexPath } from '../paths/group';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    /** Show the group's ages (clubs and centres, not families). */
    ages?: boolean;
  }
  let { client, labels, classId, ages = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let paths = $state<IndexPath[] | null>(null);
  let chosen = $state('');
  let from = $state<number | null>(null);
  let to = $state<number | null>(null);
  let busy = $state(false);
  let message = $state('');
  let loaded = false;

  async function load() {
    try {
      const [index, [cls]] = await Promise.all([
        fetch('/paths.json').then((r) =>
          r.ok ? (r.json() as Promise<{ paths: IndexPath[] }>) : { paths: [] }
        ),
        client.select<{ path_id: string | null; age_from: number | null; age_to: number | null }>(
          'classes',
          'path_id,age_from,age_to',
          `id=eq.${classId}`
        )
      ]);
      paths = index.paths;
      chosen = cls?.path_id ?? '';
      from = cls?.age_from ?? null;
      to = cls?.age_to ?? null;
    } catch {
      paths = [];
      message = t('account_error');
    }
  }

  function toggle(e: Event) {
    if ((e.currentTarget as HTMLDetailsElement).open && !loaded) {
      loaded = true;
      void load();
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      await client.rpc('set_class_path', { p_class: classId, p_path: chosen || null });
      if (ages) {
        const a = from ?? null;
        const b = a === null ? null : Math.max(a, to ?? a);
        await client.rpc('set_class_ages', { p_class: classId, p_from: a, p_to: b });
      }
      message = t('account_class_path_saved');
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }
</script>

<details class="class-path" ontoggle={toggle} data-testid="class-path">
  <summary>{ages ? t('account_class_ages_path_title') : t('account_class_path_title')}</summary>
  <p class="muted">{t('account_class_path_about')}</p>
  {#if paths}
    <form onsubmit={save}>
      {#if ages}
        <fieldset class="ages">
          <legend>{t('account_class_ages')}</legend>
          <label for={`class-from-${classId}`}>{t('account_class_ages_from')}</label>
          <input
            id={`class-from-${classId}`}
            type="number"
            inputmode="numeric"
            min="5"
            max="99"
            bind:value={from}
          />
          <label for={`class-to-${classId}`}>{t('account_class_ages_to')}</label>
          <input
            id={`class-to-${classId}`}
            type="number"
            inputmode="numeric"
            min="5"
            max="99"
            bind:value={to}
          />
        </fieldset>
      {/if}
      <label for={`class-path-${classId}`}>{t('account_class_path_label')}</label>
      <select id={`class-path-${classId}`} bind:value={chosen} disabled={busy}>
        <option value="">{t('account_class_path_none')}</option>
        {#each paths as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
      <button type="submit" class="button" disabled={busy}>{t('account_class_path_save')}</button>
    </form>
    {#if chosen}
      <p><a href={`/paths/${chosen}/`}>{t('account_class_path_see')}</a></p>
    {/if}
  {/if}
  <p role="status">{message}</p>
</details>

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  select {
    max-width: 100%;
  }
  .ages {
    display: grid;
    grid-template-columns: auto 5rem;
    gap: var(--space-2);
    align-items: center;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .ages legend {
    grid-column: 1 / -1;
    padding: 0;
    font-weight: 600;
  }
</style>
