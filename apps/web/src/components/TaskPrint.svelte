<script lang="ts">
  // A printable formal task (assessment spec §5.3, FR-T1; ASM-4b3): the learner brief with what to
  // hand in and the rubric, on A4. The staff copy adds the memo; the learners' copy never has it.
  // Learners write their Learner ID, never a name (§4.6).
  import { checklist, type Evidence } from '../account/allocation';
  import type { Criterion, TaskRow } from '../account/task';

  interface Props {
    labels: Record<string, string>;
    task: TaskRow;
    /** The staff copy, with the memo. */
    staff: boolean;
    grade: number;
    term: number;
    rubric: { title: string; kind: 'rubric' | 'checklist'; criteria: Criterion[] } | null;
  }
  let { labels, task, staff, grade, term, rubric }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const items = $derived(checklist(task.evidence as Evidence));
</script>

<article class="print-task" aria-label={task.title}>
  <header>
    <h2>{task.title}</h2>
    <p>
      {fill(t('programme_grade'), { grade })} · {fill(t('programme_term'), { term })} ·
      {task.topic}{task.caps_codes.length ? ` · ${task.caps_codes.join(', ')}` : ''}
    </p>
    <p>
      {task.marks !== null ? `${fill(t('task_marks_n'), { marks: task.marks })} · ` : ''}{fill(
        t('task_minutes'),
        { minutes: task.duration_minutes }
      )} · {fill(t('task_version'), { version: task.version })}
      {#if staff}· <strong>{t('task_print_staff_copy')}</strong>{/if}
    </p>
    {#if !staff}<p class="write-in">{t('task_print_learner_id')} ____________________</p>{/if}
  </header>

  <h3>{t('task_print_brief')}</h3>
  <p class="brief">{task.brief}</p>

  <h3>{t('task_print_hand_in')}</h3>
  {#if items.length === 0}
    <p>{t('task_print_paper')}</p>
  {:else}
    <ul>
      {#each items as c (c.key)}
        <li>
          {t(`task_print_need_${c.key}`)}{c.key === 'photos' ? ` (${c.min}–${c.max})` : ''} ·
          {c.required ? t('task_print_required') : t('task_print_optional')}
        </li>
      {/each}
    </ul>
  {/if}

  {#if task.resources}
    <h3>{t('task_field_resources')}</h3>
    <p>{task.resources}</p>
  {/if}

  {#if rubric}
    <h3>{rubric.title}</h3>
    <table>
      <thead>
        <tr>
          <th scope="col">{t('task_print_criterion')}</th>
          {#if rubric.kind === 'rubric'}
            {#each [1, 2, 3, 4] as n (n)}<th scope="col">{n}</th>{/each}
          {:else}
            <th scope="col">{t('task_print_seen')}</th>
            <th scope="col">{t('task_print_not_yet')}</th>
          {/if}
        </tr>
      </thead>
      <tbody>
        {#each rubric.criteria as c, i (i)}
          <tr>
            <th scope="row">{c.name}</th>
            {#if rubric.kind === 'rubric'}
              {#each c.levels as l, j (j)}<td>{l}</td>{/each}
            {:else}
              <td>☐</td>
              <td>☐</td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  {#if staff && task.memo}
    <h3>{t('task_field_memo')}</h3>
    <p class="brief">{task.memo}</p>
  {/if}
</article>

<style>
  .print-task {
    display: none;
  }
  .brief {
    white-space: pre-line;
  }
  table {
    border-collapse: collapse;
    inline-size: 100%;
    font-size: 0.85rem;
  }
  th,
  td {
    border: 1px solid var(--color-text);
    padding: 0.25rem;
    vertical-align: top;
    text-align: start;
  }
  .write-in {
    margin-block: 1rem;
  }
  /* Printing a task prints only the task, on A4, black on white. */
  @media print {
    :global(body.printing-task *) {
      visibility: hidden;
    }
    :global(body.printing-task .print-task),
    :global(body.printing-task .print-task *) {
      visibility: visible;
    }
    :global(body.printing-task .print-task) {
      display: block;
      position: absolute;
      inset: 0;
      color: #000; /* real colour: printed black on white */
      background: #fff; /* real colour: printed black on white */
    }
  }
</style>
