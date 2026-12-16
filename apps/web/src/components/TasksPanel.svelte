<script lang="ts">
  // Formal tasks for one approved programme (assessment spec §5.3, FR-T1, FR-T3, FR-T7; ASM-4b1):
  // a task per slot, with its learner brief, memo (staff only), rubric and the evidence it asks
  // for. The teacher submits it for pre-moderation; the principal or a DH who didn't write it
  // approves it (locked, this version kept) or returns it. Changing an approved task starts the
  // next version, approved again before it counts. ASM-4b3: the school's own rubrics (FR-T2) and
  // a printable task, for learners or for staff with the memo. ASM-8a: the AI's first moderation
  // findings beside each task waiting for the SMT (advice only; the DH decides and says whether
  // they agree with each finding). Nothing shows while the `ai_moderation` switch is off.
  import type { AccountClient } from '../account/client';
  import type { PlanSlot } from '../account/programme';
  import RubricsPanel from './RubricsPanel.svelte';
  import TaskPrint from './TaskPrint.svelte';
  import { countingOn, countSchoolPrint, sheetsOf } from '../impact/school-prints';
  import {
    emptyTask,
    SCHOOL,
    type SchoolRubric,
    formFrom,
    type Need,
    problems,
    type RubricChoice,
    type TaskForm,
    type TaskRow,
    toArgs
  } from '../account/task';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    orgId: string;
    programmeId: string;
    grade: number;
    slots: PlanSlot[];
    rubrics: RubricChoice[];
    languages: { code: string; native: string }[];
    smt: boolean;
  }
  let { client, labels, orgId, programmeId, grade, slots, rubrics, languages, smt }: Props =
    $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const day = (iso: string | null) => (iso ?? '').slice(0, 10);
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';
  const NEEDS: Need[] = ['off', 'optional', 'required'];

  let tasks = $state<TaskRow[]>([]);
  let mine = $state<SchoolRubric[]>([]);
  let printing = $state<{ task: TaskRow; staff: boolean } | null>(null);
  // Copies of the learners' copy the teacher will make, for the paper count (paper use PU-1).
  const counting = countingOn();
  let copies = $state(1);
  let editing = $state<string | null>(null);
  let form = $state<TaskForm>(emptyTask('', 'en'));
  let note = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');
  let loadedFor = '';
  interface AiFinding {
    area: string;
    level: 'blocking' | 'advisory' | 'ok';
    finding: string;
    fix: string | null;
    agreed: boolean | null;
    /** The task type's mode (ASM-8c1): below the owner's agreement floor, advisory only. */
    mode: 'live' | 'advisory' | 'off';
  }
  let aiFindings = $state<Record<string, AiFinding[]>>({});

  const forGrade = $derived(rubrics.filter((r) => r.grades.includes(grade)));
  const wrong = $derived(problems(form));
  const toModerate = $derived(tasks.filter((x) => x.status === 'submitted' && !x.i_saved));

  async function load() {
    try {
      const [list] = await Promise.all([
        client.rpc<TaskRow[]>('programme_tasks', { p_programme: programmeId }),
        loadRubrics()
      ]);
      tasks = list ?? [];
      if (smt) await loadFindings();
    } catch {
      message = t('account_error');
    }
  }
  $effect(() => {
    if (loadedFor !== programmeId) {
      loadedFor = programmeId;
      editing = null;
      void load();
    }
  });

  async function loadFindings() {
    const waiting = tasks.filter((x) => x.status === 'submitted' && !x.i_saved);
    const found = await Promise.all(
      waiting.map((x) =>
        client
          .rpc<AiFinding[]>('task_ai_findings_for', { p_task: x.id })
          .then((rows) => [x.id, rows ?? []] as const)
          .catch(() => [x.id, []] as const)
      )
    );
    aiFindings = Object.fromEntries(found);
  }

  async function agree(task: string, area: string, on: boolean) {
    busy = true;
    try {
      await client.rpc('agree_ai_finding', { p_task: task, p_area: area, p_agree: on });
      await loadFindings();
    } catch {
      message = t('account_error');
    } finally {
      busy = false;
    }
  }

  async function loadRubrics() {
    mine = (await client.rpc<SchoolRubric[]>('school_rubrics', { p_org: orgId })) ?? [];
  }

  const taskFor = (slot: string) => tasks.find((x) => x.slot_id === slot);

  /** The task's rubric in words: the school's own, or the library's in this page's language. */
  function rubricOf(x: TaskRow) {
    if (x.school_rubric_id) {
      const r = mine.find((m) => m.id === x.school_rubric_id);
      return r ? { title: r.title, kind: r.kind, criteria: r.criteria } : null;
    }
    const lib = rubrics.find((r) => r.id === x.rubric_id);
    const w = lib?.words?.[lang] ?? lib?.words?.['en'];
    return lib && w ? { title: w.title, kind: lib.kind, criteria: w.criteria } : null;
  }
  const rubricName = (x: TaskRow) => rubricOf(x)?.title ?? x.rubric_id ?? '';

  /** Prints one task: the staff copy (with the memo) or the learners' copy. */
  function printTask(task: TaskRow, staff: boolean) {
    printing = { task, staff };
    document.body.classList.add('printing-task');
    const done = () => {
      document.body.classList.remove('printing-task');
      printing = null;
      removeEventListener('afterprint', done);
    };
    addEventListener('afterprint', done);
    // Let the print copy render before the print dialog opens.
    requestAnimationFrame(() => {
      countSchoolPrint((fn, args) => client.rpc(fn, args), {
        item: 'formal-task',
        kind: staff ? 'task_staff' : 'task_brief',
        grades: [grade],
        sheets: sheetsOf(document.querySelector('.print-task')),
        copies: staff ? 1 : Math.min(200, Math.max(1, Math.floor(copies) || 1)),
        org: orgId
      });
      print();
    });
  }

  function edit(s: PlanSlot) {
    const row = taskFor(s.id);
    form = row ? formFrom(row) : emptyTask(s.title, languages[0]?.code ?? 'en');
    editing = s.id;
  }

  async function act(fn: string, args: Record<string, unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await client.rpc(fn, args);
      await load();
      message = t(done);
      return true;
    } catch {
      message = t('account_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!editing || wrong.length) return;
    if (await act('save_task', toArgs(programmeId, editing, form), 'task_saved')) editing = null;
  }

  function statusLine(x: TaskRow): string {
    if (x.status === 'draft') return fill(t('task_status_draft'), { version: x.version });
    if (x.status === 'submitted')
      return fill(t('task_status_submitted'), { date: day(x.submitted_at) });
    return fill(t('task_status_approved'), {
      version: x.version,
      date: day(x.approved_at),
      staff: x.approved_by_code ?? ''
    });
  }
</script>

<h4>{t('task_title_list')}</h4>
<p class="muted">{t('task_about')}</p>
{#if counting}
  <label class="copies">
    {t('task_print_copies')}
    <input type="number" min="1" max="200" inputmode="numeric" bind:value={copies} />
  </label>
{/if}
<ul class="tasks">
  {#each slots as s (s.id)}
    {@const x = taskFor(s.id)}
    <li>
      <p>
        <strong>{fill(t('programme_term'), { term: s.term })} · {s.title}</strong><br />
        {x ? `${x.title} · ${statusLine(x)}` : t('task_none')}
      </p>
      {#if x && x.approved_versions > 0}
        <p class="muted">
          {x.brief_published_at
            ? fill(t('task_brief_published'), { date: day(x.brief_published_at) })
            : t('task_brief_not_published')}
        </p>
      {/if}
      {#if x?.return_note}<p class="note">
          {fill(t('programme_returned'), { note: x.return_note })}
        </p>{/if}
      <p class="actions">
        <button type="button" class="plain" disabled={busy} onclick={() => edit(s)}>
          {x ? t('task_edit') : t('task_write')}
        </button>
        {#if x}
          <button type="button" class="plain" onclick={() => printTask(x, false)}>
            {t('task_print_learners')}
          </button>
          <button type="button" class="plain" onclick={() => printTask(x, true)}>
            {t('task_print_staff')}
          </button>
        {/if}
        {#if x && x.approved_versions > 0 && !x.brief_published_at}
          <button
            type="button"
            class="button"
            disabled={busy}
            onclick={() => act('publish_task_brief', { p_id: x.id }, 'task_brief_done')}
          >
            {t('task_brief_publish')}
          </button>
        {/if}
        {#if x?.status === 'draft'}
          <button
            type="button"
            class="button"
            disabled={busy}
            onclick={() => act('submit_task', { p_id: x.id }, 'task_submitted')}
          >
            {t('task_submit')}
          </button>
        {/if}
      </p>
      {#if x?.status === 'approved' && editing === s.id}
        <p class="muted">{t('task_new_version')}</p>
      {/if}
      {#if editing === s.id}
        <form onsubmit={save}>
          <label for={`task-title-${s.id}`}>{t('task_field_title')}</label>
          <input id={`task-title-${s.id}`} maxlength="120" bind:value={form.title} />
          <label for={`task-topic-${s.id}`}>{t('task_field_topic')}</label>
          <input id={`task-topic-${s.id}`} maxlength="120" bind:value={form.topic} />
          <label for={`task-codes-${s.id}`}>{t('task_field_codes')}</label>
          <input id={`task-codes-${s.id}`} maxlength="80" bind:value={form.codes} />
          <label for={`task-marks-${s.id}`}>{t('task_field_marks')}</label>
          <input id={`task-marks-${s.id}`} inputmode="numeric" bind:value={form.marks} />
          <label for={`task-rubric-${s.id}`}>{t('task_field_rubric')}</label>
          <select id={`task-rubric-${s.id}`} bind:value={form.rubric}>
            <option value="">–</option>
            {#each forGrade as r (r.id)}
              <option value={r.id}>{r.titles[lang] ?? r.titles['en'] ?? r.id}</option>
            {/each}
            {#if mine.length}
              <optgroup label={t('task_rubric_ours')}>
                {#each mine as r (r.id)}
                  <option value={`${SCHOOL}${r.id}`}>{r.title}</option>
                {/each}
              </optgroup>
            {/if}
          </select>
          <label for={`task-duration-${s.id}`}>{t('task_field_duration')}</label>
          <input id={`task-duration-${s.id}`} inputmode="numeric" bind:value={form.duration} />
          <label for={`task-language-${s.id}`}>{t('task_field_language')}</label>
          <select id={`task-language-${s.id}`} bind:value={form.language}>
            {#each languages as l (l.code)}<option value={l.code}>{l.native}</option>{/each}
          </select>
          <label for={`task-brief-${s.id}`}>{t('task_field_brief')}</label>
          <textarea id={`task-brief-${s.id}`} rows="5" maxlength="3000" bind:value={form.brief}
          ></textarea>
          <label for={`task-memo-${s.id}`}>{t('task_field_memo')}</label>
          <textarea id={`task-memo-${s.id}`} rows="4" maxlength="6000" bind:value={form.memo}
          ></textarea>
          <label for={`task-lesson-${s.id}`}>{t('task_field_lesson')}</label>
          <input id={`task-lesson-${s.id}`} maxlength="20" bind:value={form.lesson} />
          <label for={`task-resources-${s.id}`}>{t('task_field_resources')}</label>
          <textarea
            id={`task-resources-${s.id}`}
            rows="2"
            maxlength="1000"
            bind:value={form.resources}></textarea>
          <fieldset>
            <legend>{t('task_evidence')}</legend>
            <label for={`task-code-${s.id}`}>{t('task_evidence_code')}</label>
            <select id={`task-code-${s.id}`} bind:value={form.code}>
              {#each NEEDS as n (n)}<option value={n}>{t(`task_need_${n}`)}</option>{/each}
            </select>
            <label for={`task-pmax-${s.id}`}>{t('task_evidence_photos_max')}</label>
            <select id={`task-pmax-${s.id}`} bind:value={form.photosMax}>
              {#each [0, 1, 2, 3, 4, 5] as n (n)}<option value={n}>{n}</option>{/each}
            </select>
            {#if form.photosMax > 0}
              <label for={`task-pmin-${s.id}`}>{t('task_evidence_photos_min')}</label>
              <select id={`task-pmin-${s.id}`} bind:value={form.photosMin}>
                {#each [0, 1, 2, 3, 4, 5] as n (n)}<option value={n}>{n}</option>{/each}
              </select>
            {/if}
            <label for={`task-video-${s.id}`}>{t('task_evidence_video')}</label>
            <select id={`task-video-${s.id}`} bind:value={form.video}>
              <option value="none">{t('task_video_none')}</option>
              <option value="silent">{t('task_video_silent')}</option>
              <option value="sound">{t('task_video_sound')}</option>
            </select>
            <label for={`task-notes-${s.id}`}>{t('task_evidence_notes')}</label>
            <select id={`task-notes-${s.id}`} bind:value={form.notes}>
              {#each NEEDS as n (n)}<option value={n}>{t(`task_need_${n}`)}</option>{/each}
            </select>
            <label for={`task-sheet-${s.id}`}>{t('task_evidence_sheet')}</label>
            <select id={`task-sheet-${s.id}`} bind:value={form.answerSheet}>
              <option value="off">{t('task_need_off')}</option>
              <option value="optional">{t('task_need_optional')}</option>
            </select>
          </fieldset>
          {#if wrong.length}
            <p class="muted">
              {t('task_fix')}
              {wrong.map((w) => t(`task_problem_${w}`)).join(' · ')}
            </p>
          {/if}
          <p class="actions">
            <button class="button" type="submit" disabled={busy || wrong.length > 0}>
              {t('task_save')}
            </button>
            <button type="button" class="plain" onclick={() => (editing = null)}>
              {t('task_cancel')}
            </button>
          </p>
        </form>
      {/if}
    </li>
  {/each}
</ul>

{#if smt}
  <h4>{t('task_moderate_title')}</h4>
  {#if toModerate.length === 0}<p class="muted">{t('task_moderate_none')}</p>{/if}
  {#each toModerate as x (x.id)}
    <div class="review">
      <p>
        <strong>{x.title}</strong> · {x.saved_by_code ?? ''} · {fill(t('task_version'), {
          version: x.version
        })}
      </p>
      <p>
        {x.topic} · {x.caps_codes.join(', ')} · {x.marks === null
          ? rubricName(x)
          : fill(t('task_marks_n'), { marks: x.marks })} · {fill(t('task_minutes'), {
          minutes: x.duration_minutes
        })}
      </p>
      <p class="brief">{x.brief}</p>
      {#if x.memo}<p class="memo"><strong>{t('task_field_memo')}:</strong> {x.memo}</p>{/if}
      {#if aiFindings[x.id]?.length}
        <section class="ai card" data-testid="task-ai-findings" aria-label={t('task_ai_title')}>
          <h5>{t('task_ai_title')}</h5>
          <p class="muted">{t('task_ai_note')}</p>
          {#if (aiFindings[x.id]?.[0]?.mode ?? 'live') !== 'live'}
            <p class="mode" role="note">
              {t(`task_ai_mode_${aiFindings[x.id]?.[0]?.mode}`)}
            </p>
          {/if}
          <ul>
            {#each aiFindings[x.id] ?? [] as f (f.area)}
              <li class={f.level}>
                <span class="chip">{t(`task_ai_level_${f.level}`)}</span>
                <strong>{t(`task_ai_area_${f.area}`)}:</strong>
                {f.finding}
                {#if f.fix}<br />{fill(t('task_ai_fix'), { fix: f.fix })}{/if}
                <span class="agree">
                  {#if f.agreed !== null}
                    <span class="muted">
                      {t(f.agreed ? 'task_ai_agreed' : 'task_ai_disagreed')}
                    </span>
                  {/if}
                  <button
                    type="button"
                    class="plain"
                    disabled={busy || f.agreed === true}
                    onclick={() => agree(x.id, f.area, true)}
                  >
                    {t('task_ai_agree')}
                  </button>
                  <button
                    type="button"
                    class="plain"
                    disabled={busy || f.agreed === false}
                    onclick={() => agree(x.id, f.area, false)}
                  >
                    {t('task_ai_disagree')}
                  </button>
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      <p class="actions">
        <button
          type="button"
          class="button"
          disabled={busy}
          onclick={() =>
            act('moderate_task', { p_id: x.id, p_approve: true, p_note: null }, 'task_approved')}
        >
          {t('task_approve')}
        </button>
      </p>
      <label for={`task-note-${x.id}`}>{t('programme_return_note')}</label>
      <input id={`task-note-${x.id}`} maxlength="300" bind:value={note[x.id]} />
      <button
        type="button"
        class="plain"
        disabled={busy || (note[x.id] ?? '').trim().length < 3}
        onclick={() =>
          act(
            'moderate_task',
            { p_id: x.id, p_approve: false, p_note: note[x.id] },
            'programme_returned_done'
          )}
      >
        {t('programme_return')}
      </button>
    </div>
  {/each}
{/if}
<RubricsPanel {client} {labels} {orgId} library={forGrade} {mine} changed={loadRubrics} />
{#if printing}
  <TaskPrint
    {labels}
    task={printing.task}
    staff={printing.staff}
    {grade}
    term={slots.find((s) => s.id === printing?.task.slot_id)?.term ?? 1}
    rubric={rubricOf(printing.task)}
  />
{/if}
{#if message}<p role="status">{message}</p>{/if}

<style>
  .copies input {
    width: 5rem;
    margin-inline-start: 0.5rem;
  }
  .tasks {
    list-style: none;
    padding: 0;
  }
  .tasks > li {
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.5rem;
  }
  form,
  fieldset {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.25rem;
    min-inline-size: 0;
  }
  input,
  select,
  textarea {
    inline-size: 100%;
  }
  .brief,
  .memo {
    white-space: pre-line;
  }
  .note {
    font-style: italic;
  }
  .review {
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.5rem;
  }
  .ai {
    margin-block: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }
  .ai .mode {
    border-inline-start: 4px solid var(--color-accent);
    padding-inline-start: 0.5rem;
  }
  .ai h5 {
    margin: 0 0 0.25rem;
    font-size: 1rem;
  }
  .ai ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .ai li {
    padding-block: 0.4rem;
    border-block-start: 1px solid var(--color-border);
  }
  .ai li.blocking {
    border-inline-start: 4px solid var(--color-error);
    padding-inline-start: 0.5rem;
  }
  .chip {
    display: inline-block;
    padding: 0 0.5rem;
    border-radius: 999px;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .agree {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin-block-start: 0.25rem;
  }
</style>
