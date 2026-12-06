<script lang="ts">
  // The school's own rubrics and checklists (assessment spec §5.3, FR-T2; ASM-4b3): start from the
  // library (CAPS Annexure B, the observation checklist, the robotics project rubric) or from
  // nothing, and change the words. A rubric a submitted or approved task uses is locked: copy it
  // to change it.
  import type { AccountClient } from '../account/client';
  import {
    blankCriterion,
    fromLibrary,
    rubricProblems,
    type RubricChoice,
    type SchoolRubric
  } from '../account/task';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    library: RubricChoice[];
    mine: SchoolRubric[];
    /** Called after a save or delete, to load the school's rubrics again. */
    changed: () => Promise<void>;
  }
  let { client, labels, orgId, library, mine, changed }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';

  type Draft = Omit<SchoolRubric, 'locked'> & { id: string | null };
  let draft = $state<Draft | null>(null);
  let start = $state('');
  let busy = $state(false);
  let message = $state('');
  const wrong = $derived(draft ? rubricProblems(draft) : []);

  function begin() {
    if (start === 'rubric' || start === 'checklist') {
      draft = {
        id: null,
        kind: start,
        title: '',
        based_on: null,
        criteria: [blankCriterion(start), blankCriterion(start)],
        language: lang
      };
    } else {
      const choice = library.find((r) => r.id === start);
      if (choice) draft = { id: null, ...fromLibrary(choice, lang) };
    }
  }

  const open = (r: SchoolRubric, copy: boolean) =>
    (draft = {
      ...r,
      id: copy ? null : r.id,
      title: copy ? `${r.title} (2)` : r.title,
      criteria: r.criteria.map((c) => ({ name: c.name, levels: [...c.levels] }))
    });

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, args);
      await changed();
      message = t(done);
      return true;
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!draft || wrong.length) return;
    const ok = await act(
      'save_school_rubric',
      {
        p_org: orgId,
        p_id: draft.id,
        p_kind: draft.kind,
        p_title: draft.title.trim(),
        p_based_on: draft.based_on,
        p_criteria: draft.criteria.map((c) => ({
          name: c.name.trim(),
          levels: c.levels.map((l) => l.trim())
        })),
        p_language: draft.language
      },
      'task_rubric_saved'
    );
    if (ok) draft = null;
  }
</script>

<details class="rubrics">
  <summary>{t('task_rubric_title')}</summary>
  <p class="muted">{t('task_rubric_about')}</p>
  <ul class="list">
    {#each mine as r (r.id)}
      <li>
        <strong>{r.title}</strong> · {t(`task_rubric_kind_${r.kind}`)}
        {#if r.locked}· {t('task_rubric_locked')}{/if}
        <span class="actions">
          {#if !r.locked}
            <button type="button" class="plain" disabled={busy} onclick={() => open(r, false)}>
              {t('task_edit')}
            </button>
          {/if}
          <button type="button" class="plain" disabled={busy} onclick={() => open(r, true)}>
            {t('task_rubric_copy')}
          </button>
          {#if !r.locked}
            <button
              type="button"
              class="plain danger"
              disabled={busy}
              onclick={() => act('delete_school_rubric', { p_id: r.id }, 'task_rubric_deleted')}
            >
              {t('task_rubric_delete')}
            </button>
          {/if}
        </span>
      </li>
    {/each}
  </ul>

  {#if !draft}
    <label for={`rubric-start-${orgId}`}>{t('task_rubric_start')}</label>
    <select id={`rubric-start-${orgId}`} bind:value={start}>
      <option value="">–</option>
      {#each library as r (r.id)}
        <option value={r.id}>{r.titles[lang] ?? r.titles['en'] ?? r.id}</option>
      {/each}
      <option value="rubric">{t('task_rubric_blank_rubric')}</option>
      <option value="checklist">{t('task_rubric_blank_checklist')}</option>
    </select>
    <button type="button" class="button" disabled={!start} onclick={begin}>
      {t('task_rubric_new')}
    </button>
  {:else}
    <form onsubmit={save}>
      <label for={`rubric-title-${orgId}`}>{t('task_rubric_name')}</label>
      <input id={`rubric-title-${orgId}`} maxlength="120" bind:value={draft.title} />
      {#each draft.criteria as c, i (i)}
        <fieldset>
          <legend>{t('task_print_criterion')} {i + 1}</legend>
          <label for={`rubric-c-${orgId}-${i}`}>{t('task_rubric_criterion_name')}</label>
          <input id={`rubric-c-${orgId}-${i}`} maxlength="200" bind:value={c.name} />
          {#each [...c.levels.keys()] as j (j)}
            <label for={`rubric-l-${orgId}-${i}-${j}`}>{t('task_rubric_level')} {j + 1}</label>
            <textarea
              id={`rubric-l-${orgId}-${i}-${j}`}
              rows="2"
              maxlength="300"
              bind:value={c.levels[j]}></textarea>
          {/each}
          {#if draft.criteria.length > 2}
            <button
              type="button"
              class="plain danger"
              onclick={() => draft && draft.criteria.splice(i, 1)}
            >
              {t('task_rubric_remove_criterion')}
            </button>
          {/if}
        </fieldset>
      {/each}
      {#if draft.criteria.length < 8}
        <button
          type="button"
          class="plain"
          onclick={() => draft && draft.criteria.push(blankCriterion(draft.kind))}
        >
          {t('task_rubric_add_criterion')}
        </button>
      {/if}
      {#if wrong.length}<p class="muted">{wrong.map((w) => t(w)).join(' · ')}</p>{/if}
      <p class="actions">
        <button class="button" type="submit" disabled={busy || wrong.length > 0}>
          {t('task_rubric_save')}
        </button>
        <button type="button" class="plain" onclick={() => (draft = null)}>
          {t('task_cancel')}
        </button>
      </p>
    </form>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .list {
    list-style: none;
    padding: 0;
  }
  .list li {
    padding-block: 0.25rem;
  }
  form,
  fieldset {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.25rem;
    min-inline-size: 0;
  }
  textarea,
  input,
  select {
    inline-size: 100%;
  }
</style>
