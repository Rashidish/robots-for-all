<script lang="ts">
  // The teacher file (assessment §5.6, FR-F2, FR-F3, R7; ASM-6d): the class's assessment plan,
  // teaching plan, approved tasks with memos, evidence requirements and resources, each learner's
  // results, intervention notes, pre-moderation and moderation reports, and the school's opt-in
  // record, by Learner ID. Printed (or saved as a PDF) from the browser, so no new dependency;
  // kept on the phone from the last visit, so it prints offline. The record sheet with full names
  // is separate (the certificate service, named_records). The optional evidence appendix (photo
  // thumbnails and code listings per Learner ID) needs a connection.
  import { checklist, type Evidence } from '../account/allocation';
  import type { AccountClient } from '../account/client';
  import { countSchoolPrint, sheetsOf } from '../impact/school-prints';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
    learners: { learner_id: string; nickname: string }[];
  }
  let { client, labels, classId, learners }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const day = (iso: string | null | undefined) => (iso ?? '').slice(0, 10);

  interface Slot {
    id: string;
    term: number;
    type: string;
    share: number;
    title: string;
    week: number;
  }
  interface Result {
    learner_code: string;
    status: 'marked' | 'excused' | 'missing';
    percent: number | null;
  }
  interface Moderation {
    layer: string;
    outcome: string;
    report: string;
    staff_code: string | null;
    signer: string | null;
    signed_at: string;
    teacher_done_at: string | null;
    sample: {
      learner_code: string;
      percent: number | null;
      moderated: number | null;
      note: string | null;
    }[];
  }
  interface Task {
    allocation_id: string;
    slot_id: string;
    grade: number;
    year: number;
    title: string;
    version: number;
    topic: string;
    caps_codes: string[];
    marks: number | null;
    duration_minutes: number;
    brief: string;
    memo: string | null;
    rubric_id: string | null;
    lesson_id: string | null;
    evidence: Evidence;
    resources: string | null;
    opens_at: string;
    due_at: string;
    approved_by: string | null;
    approved_at: string | null;
    signed_by: string | null;
    signed_at: string | null;
    results: Result[];
    moderations: Moderation[];
  }
  interface File {
    school: string;
    emis: string | null;
    class: string;
    made_at: string;
    learners: string[];
    programmes: {
      year: number;
      grade: number;
      scheme_id: string;
      pack_version: string;
      status: string;
      slots: Slot[];
      approved_by: string | null;
      approved_at: string | null;
    }[];
    tasks: Task[];
    interventions: { learner_code: string; note: string; staff_code: string; written_at: string }[];
    opt_in: {
      statement_version: string;
      accepted_at: string;
      accepted_by: string | null;
      confirmed_year: number;
      formal: boolean;
      ai_moderation: boolean;
      scans: boolean;
      admission_numbers: boolean;
    } | null;
  }
  interface Note {
    id: string;
    nickname: string;
    note: string;
    staff_code: string;
    written_at: string;
    mine: boolean;
  }
  interface Item {
    allocation_id: string;
    learner_code: string;
    type: string;
    body: string | null;
    sheet_code: string | null;
    runs: boolean | null;
    object_key: string | null;
    description: string | null;
  }

  const CACHE = `rfa-teacher-file:${classId}`;
  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let file = $state<File | null>(null);
  let saved = $state('');
  let notes = $state<Note[]>([]);
  let who = $state('');
  let text = $state('');
  let busy = $state(false);
  let message = $state('');
  let appendix = $state(false);
  let items = $state<Item[] | null>(null);
  let photos = $state<Record<string, string>>({});
  let listings = $state<Record<string, string>>({});
  let appendixMessage = $state('');

  async function load() {
    try {
      const c = JSON.parse(local()?.getItem(CACHE) ?? 'null') as { file: File; at: string } | null;
      if (c) {
        file = c.file;
        saved = c.at;
      }
    } catch {
      // Nothing kept: needs a connection.
    }
    try {
      const [f, n] = await Promise.all([
        client.rpc<File>('teacher_file', { p_class: classId }),
        client.rpc<Note[] | null>('class_intervention_notes', { p_class: classId })
      ]);
      file = f;
      notes = n ?? [];
      saved = '';
      try {
        local()?.setItem(CACHE, JSON.stringify({ file: f, at: new Date().toISOString() }));
      } catch {
        // Full or blocked: opens online only.
      }
    } catch {
      if (!file) message = t('task_file_offline');
    }
  }

  async function addNote(e: Event) {
    e.preventDefault();
    busy = true;
    message = '';
    try {
      await client.rpc('add_intervention_note', {
        p_class: classId,
        p_learner: who,
        p_note: text.trim()
      });
      text = '';
      message = t('task_file_note_saved');
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function removeNote(id: string) {
    busy = true;
    message = '';
    try {
      await client.rpc('delete_intervention_note', { p_id: id });
      await load();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  /** The evidence appendix: items by Learner ID, photo links and programs as MicroPython. */
  async function loadAppendix() {
    if (items) return;
    appendixMessage = '';
    try {
      const rows =
        (await client.rpc<Item[] | null>('teacher_file_evidence', { p_class: classId })) ?? [];
      const keys = rows.flatMap((i) =>
        (i.type === 'photo' || i.type === 'code') && i.object_key ? [i.object_key] : []
      );
      const links: Record<string, string> = {};
      for (let i = 0; i < keys.length; i += 50)
        Object.assign(links, await client.fileLinks(keys.slice(i, i + 50)));
      const code = rows.filter((i) => i.type === 'code' && i.object_key);
      if (code.length) {
        const [{ toPython }, { parseProgram }] = await Promise.all([
          import('../../../../packages/blocks/src/python'),
          import('../../../../packages/blocks/src/program')
        ]);
        const out: Record<string, string> = {};
        for (const c of code) {
          const link = links[c.object_key as string];
          if (!link) continue;
          try {
            const f = (await (await fetch(link)).json()) as { program?: unknown };
            out[c.object_key as string] = toPython(parseProgram(f.program));
          } catch {
            out[c.object_key as string] = t('task_file_code_unreadable');
          }
        }
        listings = out;
      }
      photos = links;
      items = rows;
    } catch {
      appendixMessage = t('task_file_appendix_offline');
      appendix = false;
    }
  }

  function print() {
    document.body.classList.add('printing-file');
    const done = () => {
      document.body.classList.remove('printing-file');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    // Counted for the school's paper use (PU-1): the class, never who printed it.
    countSchoolPrint((fn, args) => client.rpc(fn, args), {
      item: 'teacher-file',
      kind: 'teacher_file',
      grades: [],
      sheets: sheetsOf(document.querySelector('.teacher-file .file')),
      copies: 1,
      class: classId
    });
    window.print();
  }

  const value = (r: { status: string | null; percent: number | null }) =>
    r.status === 'marked'
      ? `${Math.round(r.percent ?? 0)}%`
      : r.status
        ? t(`task_mark_status_${r.status}`)
        : '–';
  const terms = $derived.by(() => {
    const slots = (file?.programmes ?? []).flatMap((p) =>
      p.slots.map((s) => ({ ...s, grade: p.grade }))
    );
    return [1, 2, 3, 4].map((term) => ({
      term,
      slots: slots.filter((s) => s.term === term).sort((a, b) => a.week - b.week)
    }));
  });
  const taskFor = (slot: string, grade: number) =>
    file?.tasks.find((x) => x.slot_id === slot && x.grade === grade);
  const itemsFor = (alloc: string) => (items ?? []).filter((i) => i.allocation_id === alloc);
</script>

<details
  class="teacher-file"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !file && load()}
>
  <summary>{t('task_file_title')}</summary>
  <p class="muted">{t('task_file_about')}</p>
  {#if saved}<p class="muted">{fill(t('task_marks_saved_at'), { at: day(saved) })}</p>{/if}

  <section aria-labelledby="tf-notes-{classId}">
    <h4 id="tf-notes-{classId}">{t('task_file_notes')}</h4>
    <p class="muted">{t('task_file_notes_about')}</p>
    <form onsubmit={addNote}>
      <label>
        {t('task_file_note_learner')}
        <select bind:value={who} required>
          <option value="" disabled>{t('task_file_note_choose')}</option>
          {#each learners as l (l.learner_id)}<option value={l.learner_id}>
              {l.nickname}
            </option>{/each}
        </select>
      </label>
      <label>
        {t('task_file_note_text')}
        <textarea bind:value={text} required minlength="3" maxlength="500" rows="3"></textarea>
      </label>
      <button type="submit" class="button" disabled={busy || !who || text.trim().length < 3}>
        {t('task_file_note_save')}
      </button>
    </form>
    <ul class="rows">
      {#each notes as n (n.id)}
        <li>
          <strong>{n.nickname}</strong> · {day(n.written_at)} · {n.staff_code}<br />
          <span class="text">{n.note}</span>
          {#if n.mine}
            <button type="button" disabled={busy} onclick={() => removeNote(n.id)}>
              {t('task_file_note_remove')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>

  {#if file}
    <p class="print-row">
      <label>
        <input
          type="checkbox"
          bind:checked={appendix}
          onchange={() => appendix && loadAppendix()}
        />
        {t('task_file_appendix')}
      </label>
      <button type="button" class="button" onclick={print}>{t('task_file_print')}</button>
    </p>
    {#if appendixMessage}<p role="status">{appendixMessage}</p>{/if}

    <article class="file" aria-label={t('task_file_title')}>
      <header>
        <h2>{t('task_file_title')}</h2>
        <p>
          {file.school}{file.emis ? ` · ${file.emis}` : ''} · {file.class} ·
          {fill(t('task_file_made'), { date: day(file.made_at) })}
        </p>
        <p>{fill(t('task_file_learners'), { n: file.learners.length })}</p>
        <p class="muted">{t('task_file_record_note')}</p>
      </header>

      <h3>{t('task_file_opt_in')}</h3>
      {#if file.opt_in}
        <p>
          {fill(t('task_file_opt_in_line'), {
            version: file.opt_in.statement_version,
            date: day(file.opt_in.accepted_at),
            staff: file.opt_in.accepted_by ?? '',
            year: file.opt_in.confirmed_year
          })}
        </p>
        <ul>
          {#each ['formal', 'ai_moderation', 'scans', 'admission_numbers'] as const as k (k)}
            <li>
              {t(`task_file_opt_${k}`)}: {file.opt_in[k] ? t('task_file_yes') : t('task_file_no')}
            </li>
          {/each}
        </ul>
      {/if}

      <h3>{t('task_file_assessment_plan')}</h3>
      {#each file.programmes as p (`${p.year}:${p.grade}`)}
        <h4>
          {fill(t('task_marks_set'), { grade: p.grade, year: p.year })} · {p.scheme_id}
          {p.pack_version}
        </h4>
        {#if p.approved_at}<p>
            {fill(t('task_file_approved'), {
              staff: p.approved_by ?? '',
              date: day(p.approved_at)
            })}
          </p>{/if}
        <table>
          <thead>
            <tr>
              <th scope="col">{t('task_file_col_term')}</th>
              <th scope="col">{t('task_file_col_week')}</th>
              <th scope="col">{t('task_file_col_task')}</th>
              <th scope="col">{t('task_file_col_share')}</th>
            </tr>
          </thead>
          <tbody>
            {#each p.slots as s (s.id)}
              <tr>
                <td>{s.term}</td>
                <td>{s.week}</td>
                <td>{s.title} · {t(`programme_type_${s.type}`)}</td>
                <td>{s.share}%</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/each}

      <h3>{t('task_file_teaching_plan')}</h3>
      {#each terms as term (term.term)}
        {#if term.slots.length}
          <h4>{fill(t('programme_term'), { term: term.term })}</h4>
          <ul>
            {#each term.slots as s (`${s.grade}:${s.id}`)}
              {@const x = taskFor(s.id, s.grade)}
              <li>
                {fill(t('programme_week_n'), { week: s.week })} · {x?.title ?? s.title}
                {#if x}· {x.topic}{x.caps_codes.length ? ` · ${x.caps_codes.join(', ')}` : ''}
                  {#if x.lesson_id}· {fill(t('task_file_lesson'), { name: x.lesson_id })}{/if}{/if}
              </li>
            {/each}
          </ul>
        {/if}
      {/each}

      <h3>{t('task_file_tasks')}</h3>
      {#each file.tasks as x (x.allocation_id)}
        <section class="task">
          <h4>{x.title}</h4>
          <p>
            {fill(t('programme_grade'), { grade: x.grade })} · {x.slot_id} · {fill(
              t('task_version'),
              { version: x.version }
            )} ·
            {x.marks !== null ? `${fill(t('task_marks_n'), { marks: x.marks })} · ` : ''}{fill(
              t('task_minutes'),
              { minutes: x.duration_minutes }
            )}
          </p>
          <p>
            {fill(t('task_file_dates'), { opens: day(x.opens_at), due: day(x.due_at) })}
          </p>
          {#if x.approved_at}<p>
              {fill(t('task_file_pre_moderated'), {
                staff: x.approved_by ?? '',
                date: day(x.approved_at)
              })}
            </p>{/if}
          <h5>{t('task_print_brief')}</h5>
          <p class="text">{x.brief}</p>
          <h5>{t('task_print_hand_in')}</h5>
          {#if checklist(x.evidence).length === 0}
            <p>{t('task_print_paper')}</p>
          {:else}
            <ul>
              {#each checklist(x.evidence) as c (c.key)}
                <li>
                  {t(`task_print_need_${c.key}`)}{c.key === 'photos' ? ` (${c.min}–${c.max})` : ''} ·
                  {c.required ? t('task_print_required') : t('task_print_optional')}
                </li>
              {/each}
            </ul>
          {/if}
          {#if x.resources}<h5>{t('task_field_resources')}</h5>
            <p class="text">{x.resources}</p>{/if}
          {#if x.memo}<h5>{t('task_field_memo')}</h5>
            <p class="text">{x.memo}</p>{/if}

          <h5>{t('task_file_results')}</h5>
          {#if x.signed_at}<p>
              {fill(t('task_file_signed'), { staff: x.signed_by ?? '', date: day(x.signed_at) })}
            </p>{/if}
          <table>
            <thead>
              <tr>
                <th scope="col">{t('task_file_col_learner')}</th>
                <th scope="col">{t('task_file_col_result')}</th>
              </tr>
            </thead>
            <tbody>
              {#each x.results as r (r.learner_code)}
                <tr>
                  <td>{r.learner_code}</td>
                  <td>{value(r)}</td>
                </tr>
              {/each}
            </tbody>
          </table>

          {#each x.moderations as m (`${m.layer}:${m.signed_at}`)}
            <h5>
              {t(m.layer === 'school' ? 'task_file_school_moderation' : `modlink_layer_${m.layer}`)}
            </h5>
            <p>
              {fill(t('task_file_moderation_line'), {
                date: day(m.signed_at),
                name: m.signer ?? m.staff_code ?? ''
              })} · {t(`task_moderation_outcome_${m.outcome}`)}
            </p>
            <p class="text">{m.report}</p>
            {#if m.sample.length}
              <ul>
                {#each m.sample as s (s.learner_code)}
                  <li>
                    {s.learner_code} · {fill(t('task_file_side_by_side'), {
                      was: s.percent === null ? '–' : `${Math.round(s.percent)}%`,
                      now: s.moderated === null ? '–' : `${Math.round(s.moderated)}%`
                    })}{s.note ? ` · ${s.note}` : ''}
                  </li>
                {/each}
              </ul>
            {/if}
            {#if m.teacher_done_at}<p>
                {fill(t('task_file_changes_made'), { date: day(m.teacher_done_at) })}
              </p>{/if}
          {/each}

          {#if appendix && items}
            <h5>{t('task_file_appendix_title')}</h5>
            {#each itemsFor(x.allocation_id) as i, n (n)}
              <div class="evidence">
                <p><strong>{i.learner_code}</strong> · {t(`task_file_item_${i.type}`)}</p>
                {#if i.type === 'photo' && i.object_key && photos[i.object_key]}
                  <img src={photos[i.object_key]} alt={i.description ?? ''} loading="lazy" />
                {:else if i.type === 'code' && i.object_key}
                  <pre>{listings[i.object_key] ?? ''}</pre>
                  {#if i.runs}<p>{t('task_file_runs')}</p>{/if}
                {:else if i.type === 'answer_sheet'}
                  <p>{i.sheet_code}</p>
                {:else if i.body}
                  <p class="text">{i.body}</p>
                {/if}
              </div>
            {/each}
          {/if}
        </section>
      {/each}

      <h3>{t('task_file_notes')}</h3>
      {#if file.interventions.length === 0}<p>{t('task_file_notes_none')}</p>{/if}
      <ul>
        {#each file.interventions as n, i (i)}
          <li>
            {n.learner_code} · {day(n.written_at)} · {n.staff_code}:
            <span class="text">{n.note}</span>
          </li>
        {/each}
      </ul>
    </article>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  form {
    display: grid;
    gap: var(--space-1);
  }
  form label {
    display: grid;
  }
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-1);
    overflow-wrap: anywhere;
  }
  .print-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
  .file {
    border: 1px solid var(--color-border);
    padding: var(--space-1);
    overflow-wrap: anywhere;
  }
  .text {
    white-space: pre-line;
  }
  table {
    border-collapse: collapse;
    inline-size: 100%;
    font-size: 0.85rem;
  }
  th,
  td {
    border: 1px solid currentColor;
    padding: 0.25rem;
    vertical-align: top;
    text-align: start;
  }
  pre {
    white-space: pre-wrap;
    font-size: 0.75rem;
    overflow-wrap: anywhere;
  }
  .evidence img {
    max-inline-size: 8rem;
    max-block-size: 8rem;
  }
  /* Printing the file prints only the file, on A4, black on white. */
  @media print {
    :global(body.printing-file *) {
      visibility: hidden;
    }
    :global(body.printing-file .teacher-file .file),
    :global(body.printing-file .teacher-file .file *) {
      visibility: visible;
    }
    :global(body.printing-file .teacher-file .file) {
      position: absolute;
      inset: 0;
      border: 0;
      color: #000; /* real colour: printed ink */
      background: #fff; /* real colour: printed paper */
    }
    .task {
      break-inside: avoid-page;
    }
  }
</style>
