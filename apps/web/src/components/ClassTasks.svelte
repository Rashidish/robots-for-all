<script lang="ts">
  // Formal tasks for one class (assessment spec §5.3, FR-T4–T6; ASM-4b2). The class's teacher
  // allocates the school's approved tasks: to every learner or some, in pairs or in groups, with
  // the day it opens and the day it is due. Learners see a task only once its brief is published
  // and the opening day has come. Per learner, the kind of attainment assessed (the type only)
  // and other evidence, such as photos instead of written notes; and whether the lab on the task's
  // lesson shows Build it step by step (EL-h4).
  import type { AccountClient } from '../account/client';
  import ClassMarks from './ClassMarks.svelte';
  import TeacherFile from './TeacherFile.svelte';
  import Markbook from './Markbook.svelte';
  import TaskHandIns from './TaskHandIns.svelte';
  import {
    assignmentFrom,
    dayOf,
    dueAt,
    fillGroups,
    groupProblem,
    groupsFrom,
    openAt,
    photosInsteadOfNotes,
    type Attainment,
    type ClassTask,
    type Mode
  } from '../account/allocation';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

  interface Learner {
    learner_id: string;
    nickname: string;
  }
  let tasks = $state<ClassTask[] | null>(null);
  let learners = $state<Learner[]>([]);
  let editing = $state<string | null>(null);
  let mode = $state<Mode>('individual');
  let everyone = $state(true);
  let chosen = $state<Record<string, boolean>>({});
  let assign = $state<Record<string, number>>({});
  let opens = $state('');
  let due = $state('');
  let busy = $state(false);
  let message = $state('');

  const ids = $derived(learners.map((l) => l.learner_id));
  const nick = (id: string) => learners.find((l) => l.learner_id === id)?.nickname ?? '';
  const groups = $derived(groupsFrom(assign, ids));
  const problem = $derived.by(() => {
    if (!opens || !due || due < opens) return 'task_alloc_problem_dates';
    if (mode === 'individual')
      return everyone || ids.some((id) => chosen[id]) ? null : 'task_alloc_problem_empty';
    return groupProblem(mode, groups);
  });

  async function load() {
    try {
      const [list, kids] = await Promise.all([
        client.rpc<ClassTask[] | null>('class_formal_tasks', { p_class: classId }),
        client.rpc<Learner[] | null>('class_learner_ids', { p_class: classId })
      ]);
      tasks = list ?? [];
      learners = kids ?? [];
    } catch {
      message = t('account_error');
    }
  }

  function edit(x: ClassTask) {
    editing = x.task_id;
    mode = x.mode ?? 'individual';
    everyone = !x.learners;
    chosen = Object.fromEntries((x.learners ?? []).map((id) => [id, true]));
    assign = x.groups ? assignmentFrom(x.groups) : fillGroups(ids, mode === 'groups' ? 4 : 2);
    opens = dayOf(x.opens_at) || dayOf(new Date().toISOString());
    due = dayOf(x.due_at);
  }

  function setMode(m: Mode) {
    mode = m;
    if (m !== 'individual') assign = fillGroups(ids, m === 'groups' ? 4 : 2);
  }

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, args);
      await load();
      message = t(done);
      return true;
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent, x: ClassTask) {
    e.preventDefault();
    if (problem) return;
    const ok = await act(
      'allocate_task',
      {
        p_task: x.task_id,
        p_class: classId,
        p_mode: mode,
        p_learners: mode === 'individual' && !everyone ? ids.filter((id) => chosen[id]) : null,
        p_groups: mode === 'individual' ? null : groups,
        // Once open, the opening time is sent back unchanged: only the due date moves.
        p_opens: x.is_open && x.opens_at ? x.opens_at : openAt(opens),
        p_due: dueAt(due)
      },
      'task_alloc_saved'
    );
    if (ok) editing = null;
  }

  /** The learners an allocation is for (the whole class when none are named). */
  function forWhom(x: ClassTask): string[] {
    if (x.groups) return x.groups.flat();
    return x.learners ?? ids;
  }
  const optionOf = (x: ClassTask, id: string) => x.options.find((o) => o.learner_id === id);

  function setOption(x: ClassTask, id: string, attainment: Attainment, other: boolean) {
    void act(
      'set_learner_option',
      {
        p_allocation: x.allocation_id,
        p_learner: id,
        p_attainment: attainment,
        p_evidence: other ? photosInsteadOfNotes(x.evidence) : null
      },
      'task_alloc_saved'
    );
  }

  function statusLine(x: ClassTask): string {
    if (!x.allocation_id) return t('task_alloc_none');
    const dates = { opens: dayOf(x.opens_at), due: dayOf(x.due_at) };
    if (x.is_open) return fill(t('task_alloc_open'), dates);
    return x.brief_published_at
      ? fill(t('task_alloc_waiting'), dates)
      : fill(t('task_alloc_needs_brief'), dates);
  }
  const whoLine = (x: ClassTask) =>
    x.mode === 'individual'
      ? x.learners
        ? fill(t('task_alloc_some'), { n: x.learners.length })
        : t('task_alloc_everyone')
      : fill(t(x.mode === 'pairs' ? 'task_alloc_in_pairs' : 'task_alloc_in_groups'), {
          n: x.groups?.length ?? 0
        });
</script>

<details
  class="class-tasks"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !tasks && load()}
>
  <summary>{t('task_alloc_title')}</summary>
  <p class="muted">{t('task_alloc_about')}</p>
  {#if tasks && tasks.length === 0}<p>{t('task_alloc_empty')}</p>{/if}
  {#each tasks ?? [] as x (x.task_id)}
    <div class="task">
      <p>
        <strong>{x.title}</strong><br />
        {fill(t('programme_grade'), { grade: x.grade })} · {x.year} · {statusLine(x)}
        {#if x.allocation_id}<br />{whoLine(x)}{/if}
      </p>
      <p class="actions">
        <button type="button" class="plain" disabled={busy} onclick={() => edit(x)}>
          {x.allocation_id
            ? x.is_open
              ? t('task_alloc_change_due')
              : t('task_alloc_change')
            : t('task_alloc_allocate')}
        </button>
        {#if x.allocation_id && !x.is_open}
          <button
            type="button"
            class="plain danger"
            disabled={busy}
            onclick={() =>
              act('remove_allocation', { p_id: x.allocation_id }, 'task_alloc_removed')}
          >
            {t('task_alloc_remove')}
          </button>
        {/if}
      </p>

      {#if editing === x.task_id}
        <form onsubmit={(e) => save(e, x)}>
          {#if !x.is_open}
            <fieldset>
              <legend>{t('task_alloc_who')}</legend>
              {#each ['individual', 'pairs', 'groups'] as const as m (m)}
                <p class="field">
                  <input
                    type="radio"
                    id={`alloc-${classId}-${x.task_id}-${m}`}
                    name={`alloc-${classId}-${x.task_id}`}
                    checked={mode === m}
                    onchange={() => setMode(m)}
                  />
                  <label for={`alloc-${classId}-${x.task_id}-${m}`}>
                    {t(`task_alloc_mode_${m}`)}
                  </label>
                </p>
              {/each}
            </fieldset>
            {#if mode === 'individual'}
              <p class="field">
                <input
                  type="checkbox"
                  id={`alloc-all-${classId}-${x.task_id}`}
                  bind:checked={everyone}
                />
                <label for={`alloc-all-${classId}-${x.task_id}`}>{t('task_alloc_everyone')}</label>
              </p>
              {#if !everyone}
                <ul class="learners">
                  {#each learners as l (l.learner_id)}
                    <li class="field">
                      <input
                        type="checkbox"
                        id={`alloc-l-${x.task_id}-${l.learner_id}`}
                        bind:checked={chosen[l.learner_id]}
                      />
                      <label for={`alloc-l-${x.task_id}-${l.learner_id}`}>{l.nickname}</label>
                    </li>
                  {/each}
                </ul>
              {/if}
            {:else}
              <p class="muted">{t('task_alloc_groups_about')}</p>
              <ul class="learners">
                {#each learners as l (l.learner_id)}
                  <li class="pick">
                    <label for={`alloc-g-${x.task_id}-${l.learner_id}`}>{l.nickname}</label>
                    <select
                      id={`alloc-g-${x.task_id}-${l.learner_id}`}
                      bind:value={assign[l.learner_id]}
                    >
                      <option value={0}>–</option>
                      {#each learners as g, i (g.learner_id)}
                        <option value={i + 1}>{i + 1}</option>
                      {/each}
                    </select>
                  </li>
                {/each}
              </ul>
            {/if}
            <label for={`alloc-opens-${x.task_id}`}>{t('task_alloc_opens')}</label>
            <input id={`alloc-opens-${x.task_id}`} type="date" bind:value={opens} />
          {/if}
          <label for={`alloc-due-${x.task_id}`}>{t('task_alloc_due')}</label>
          <input id={`alloc-due-${x.task_id}`} type="date" bind:value={due} />
          {#if problem}<p class="muted">{t(problem)}</p>{/if}
          <p class="actions">
            <button class="button" type="submit" disabled={busy || problem !== null}>
              {t('task_alloc_save')}
            </button>
            <button type="button" class="plain" onclick={() => (editing = null)}>
              {t('task_cancel')}
            </button>
          </p>
        </form>
      {/if}

      {#if x.allocation_id && x.is_open}
        <TaskHandIns {client} {labels} allocationId={x.allocation_id} />
        <Markbook {client} {labels} allocationId={x.allocation_id} />
      {/if}
      {#if x.allocation_id && x.lesson_id && editing !== x.task_id}
        <!-- The lab on the task's lesson leaves out Build it step by step (EL-h4). -->
        <p class="field">
          <input
            type="checkbox"
            id={`alloc-guide-${x.allocation_id}`}
            checked={x.lab_guide === false}
            disabled={busy}
            onchange={(e) =>
              act(
                'set_allocation_lab_guide',
                {
                  p_allocation: x.allocation_id,
                  p_on: !(e.currentTarget as HTMLInputElement).checked
                },
                'task_alloc_saved'
              )}
          />
          <label for={`alloc-guide-${x.allocation_id}`}>{t('task_alloc_lab_guide_off')}</label>
        </p>
      {/if}
      {#if x.allocation_id && editing !== x.task_id}
        <details class="options">
          <summary>{t('task_alloc_options')}</summary>
          <p class="muted">{t('task_alloc_options_about')}</p>
          <ul class="learners">
            {#each forWhom(x) as id (id)}
              {@const o = optionOf(x, id)}
              <li class="pick">
                <label for={`alloc-att-${x.allocation_id}-${id}`}>{nick(id)}</label>
                <select
                  id={`alloc-att-${x.allocation_id}-${id}`}
                  value={o?.attainment ?? 'grade'}
                  disabled={busy}
                  onchange={(e) =>
                    setOption(
                      x,
                      id,
                      (e.currentTarget as HTMLSelectElement).value as Attainment,
                      !!o?.evidence
                    )}
                >
                  <option value="grade">{t('task_alloc_att_grade')}</option>
                  <option value="modified">{t('task_alloc_att_modified')}</option>
                  <option value="alternate">{t('task_alloc_att_alternate')}</option>
                </select>
                <span class="field">
                  <input
                    type="checkbox"
                    id={`alloc-ev-${x.allocation_id}-${id}`}
                    checked={!!o?.evidence}
                    disabled={busy}
                    onchange={(e) =>
                      setOption(
                        x,
                        id,
                        o?.attainment ?? 'grade',
                        (e.currentTarget as HTMLInputElement).checked
                      )}
                  />
                  <label for={`alloc-ev-${x.allocation_id}-${id}`}>
                    {t('task_alloc_photos_not_notes')}
                  </label>
                </span>
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    </div>
  {/each}
  {#if tasks && tasks.some((x) => x.allocation_id)}<ClassMarks {client} {labels} {classId} />
    <TeacherFile {client} {labels} {classId} {learners} />{/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .task {
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.5rem;
  }
  .learners {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  .field {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
  }
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.25rem 0.5rem;
    align-items: center;
  }
  .pick .field {
    grid-column: 1 / -1;
  }
  form {
    display: grid;
    gap: 0.25rem;
  }
  fieldset {
    min-inline-size: 0;
  }
  input[type='date'] {
    inline-size: 100%;
  }
</style>
