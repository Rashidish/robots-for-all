<script lang="ts">
  // What a class handed in (submissions spec FR-S14, SUB-1d): who handed in each lesson's work,
  // on time or late, the run check, notes and answer-sheet code; the program opens in the code
  // editor. Feedback with buttons and an optional short comment; "Try again" lets the learner
  // hand in again. Row-level security shows only this teacher's own class's work.
  import { labOpenLink, readCircuitFile } from '../lab/evidence';
  import { readSerialFile } from '../lab/serial';
  import { saveFile } from '../account/download';
  import { readChallengeFile, snapshotLink } from '../tryit/handin';
  import type { AccountClient } from '../account/client';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    classId: string;
  }
  let { client, labels, classId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Item {
    type: 'code' | 'photo' | 'notes' | 'answer_sheet' | 'file';
    prompt: string | null;
    body: string | null;
    sheet_code: string | null;
    runs: boolean | null;
    object_key: string | null;
    description: string | null;
    face_check: 'passed' | 'blurred' | 'off' | null;
    /** Where it sits in the hand-in: a lab serial log is the file at 18 (EL-i3c). */
    position?: number;
  }
  interface Row {
    id: string;
    /** 'lesson', 'assignment' or 'challenge' (a solved Try it challenge, TI-c2c2). */
    context: string;
    context_ref: string;
    learner_ids: string[];
    version: number;
    handed_in_at: string;
    late: boolean;
    built_working: boolean | null;
    status: 'handed_in' | 'feedback' | 'changes_requested';
    submission_items: Item[];
    submission_feedback: { kind: string; comment: string | null; given_at: string }[];
    /** AI checks (submissions SUB-4a2): fixed values; none unless the learners' parents agreed. */
    submission_ai_checks?: {
      version: number;
      verdict: string;
      code_tip: string;
      notes_tip: string;
      photo_tip?: string;
      confidence: number;
      appealed_at?: string | null;
      answered_at?: string | null;
    }[];
  }

  let open = $state(false);
  let roster = $state<Map<string, string>>(new Map());
  let rows = $state<Row[] | null>(null);
  let comment = $state<Record<string, string>>({});
  /** Short-lived links to the photos (SUB-1c2), fetched in groups of 50 after the list loads. */
  let photoLinks = $state<Record<string, string>>({});
  let busy = $state(false);
  let error = $state('');

  const byLesson = $derived.by(() => {
    const out: Record<string, Row[]> = {};
    for (const r of rows ?? []) (out[r.context_ref] ??= []).push(r);
    return Object.entries(out);
  });
  /** A group's heading: the lesson id, or the challenge's name. */
  const heading = (list: Row[], ref: string) =>
    list[0]?.context === 'challenge' ? (labels[`tryit_ch_${ref}_name`] ?? ref) : ref;
  const names = (r: Row) => r.learner_ids.map((id) => roster.get(id) ?? '?').join(', ');
  const day = (iso: string) => new Date(iso).toLocaleDateString();

  async function load() {
    error = '';
    try {
      const learners = await client.select<{
        learner_id: string;
        learners: { nickname: string } | null;
      }>('class_learners', 'learner_id,learners(nickname)', `class_id=eq.${classId}`);
      roster = new Map(learners.map((l) => [l.learner_id, l.learners?.nickname ?? '']));
      if (roster.size === 0) {
        rows = [];
        return;
      }
      rows = await client.select<Row>(
        'submissions',
        'id,context,context_ref,learner_ids,version,handed_in_at,late,built_working,status,' +
          'submission_items(type,position,prompt,body,sheet_code,runs,object_key,description,face_check),' +
          'submission_feedback(kind,comment,given_at),' +
          'submission_ai_checks(version,verdict,code_tip,notes_tip,photo_tip,confidence,appealed_at,answered_at)',
        `learner_ids=ov.{${[...roster.keys()].join(',')}}&order=handed_in_at.desc&limit=200`
      );
      void loadPhotos(rows);
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    }
  }

  async function loadPhotos(list: Row[]) {
    const keys = list.flatMap((r) =>
      r.submission_items.flatMap((i) => (i.type === 'photo' && i.object_key ? [i.object_key] : []))
    );
    const links: Record<string, string> = {};
    try {
      for (let at = 0; at < keys.length; at += 50)
        Object.assign(links, await client.fileLinks(keys.slice(at, at + 50)));
    } catch {
      // Offline or refused: the photos show next time.
    }
    photoLinks = links;
  }

  function toggle(e: Event) {
    open = (e.currentTarget as HTMLDetailsElement).open;
    if (open && rows === null) void load();
  }

  async function feedback(r: Row, kind: 'well_done' | 'try_again' | 'see_me') {
    busy = true;
    error = '';
    try {
      await client.rpc('give_feedback', {
        p_submission: r.id,
        p_kind: kind,
        p_comment: (comment[r.id] ?? '').trim() || null,
        p_changes: kind === 'try_again'
      });
      comment[r.id] = '';
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  /** Opens the handed-in program in the code editor (as a lesson's starter program opens). */
  async function openProgram(key: string) {
    error = '';
    try {
      const link = (await client.fileLinks([key]))[key];
      if (!link) throw new Error(t('progress_handin_no_file'));
      const file = (await (await fetch(link)).json()) as { program?: unknown };
      const text = JSON.stringify(file.program);
      const bytes = new TextEncoder().encode(text);
      const b64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      window.open(`/code/#open=${b64}`, '_blank', 'noopener');
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    }
  }

  /** Opens a solved challenge as the machine drawn at its settings (TI-c2c2). */
  async function openChallenge(key: string) {
    error = '';
    try {
      const link = (await client.fileLinks([key]))[key];
      if (!link) throw new Error(t('progress_handin_no_file'));
      const solved = readChallengeFile(await (await fetch(link)).json());
      if (!solved) throw new Error(t('progress_handin_no_file'));
      window.open(snapshotLink(solved), '_blank', 'noopener');
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    }
  }

  /** Saves a handed-in serial log as CSV (EL-i3c). */
  async function saveSerial(key: string) {
    error = '';
    try {
      const link = (await client.fileLinks([key]))[key];
      if (!link) throw new Error(t('progress_handin_no_file'));
      const csv = readSerialFile(await (await fetch(link)).json());
      if (!csv) throw new Error(t('progress_handin_no_file'));
      saveFile(new Blob([csv], { type: 'text/csv' }), 'serial-log.csv');
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    }
  }

  /** Opens a handed-in circuit in the electronics lab (EL-d3), as a program opens in the editor. */
  async function openCircuit(key: string) {
    error = '';
    try {
      const link = (await client.fileLinks([key]))[key];
      if (!link) throw new Error(t('progress_handin_no_file'));
      const circuit = readCircuitFile(await (await fetch(link)).json());
      if (!circuit) throw new Error(t('progress_handin_not_circuit'));
      const file = JSON.stringify({ format: 'robot-for-all-circuit', version: 1, circuit });
      window.open(labOpenLink(file), '_blank', 'noopener');
    } catch (err) {
      error = err instanceof Error ? err.message : t('account_error');
    }
  }
</script>

<details class="hand-ins" ontoggle={toggle} data-guide="class-handins">
  <summary>{t('progress_handin_title')}</summary>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#if open && rows === null}
    <p>{t('progress_handin_loading')}</p>
  {:else if rows && rows.length === 0}
    <p class="muted">{t('progress_handin_none')}</p>
  {:else if rows}
    {#each byLesson as [lesson, list] (lesson)}
      <h4>{heading(list, lesson)}</h4>
      <ul class="list">
        {#each list as r (r.id)}
          {@const fb = r.submission_feedback.at(-1)}
          {@const ai = r.submission_ai_checks?.find((c) => c.version === r.version)}
          <li>
            <p class="who">
              <strong>{names(r)}</strong> · {t('progress_handin_version').replace(
                '{n}',
                String(r.version)
              )} · {day(r.handed_in_at)} · {r.late
                ? t('progress_handin_late')
                : t('progress_handin_on_time')}
            </p>
            {#if ai?.appealed_at && !ai.answered_at}
              <p class="note" data-testid="ai-appeal">{t('submit_ai_asked_teacher')}</p>
            {/if}
            {#if ai}
              <p data-testid="ai-checked">
                {t('submit_ai_checked').replace(
                  '{verdict}',
                  t(`submit_ai_${ai.verdict}`)
                )}{ai.confidence < 0.6 ? ` (${t('submit_ai_unsure')})` : ''}
                {#each [ai.code_tip, ai.notes_tip, ai.photo_tip ?? 'none'].filter((x) => x !== 'none') as tip (tip)}
                  <br />{t(`submit_ai_tip_${tip}`)}
                {/each}
              </p>
            {/if}
            {#if r.built_working !== null}
              <p>
                {r.built_working
                  ? `${t('progress_handin_built')} ✔`
                  : t('progress_handin_not_built')}
              </p>
            {/if}
            {#each r.submission_items as i, n (n)}
              {#if i.type === 'file' && i.object_key && r.context === 'challenge'}
                <p>
                  {t('progress_handin_challenge')}
                  <button
                    type="button"
                    class="plain"
                    onclick={() => i.object_key && openChallenge(i.object_key)}
                  >
                    {t('progress_handin_open_challenge')}
                  </button>
                </p>
              {:else if i.type === 'file' && i.object_key && i.position === 18}
                <p>
                  {t('progress_handin_serial')}
                  <button
                    type="button"
                    class="plain"
                    onclick={() => i.object_key && saveSerial(i.object_key)}
                  >
                    {t('progress_handin_save_serial')}
                  </button>
                </p>
              {:else if i.type === 'file' && i.object_key}
                <p>
                  {t('progress_handin_circuit')}
                  <button
                    type="button"
                    class="plain"
                    onclick={() => i.object_key && openCircuit(i.object_key)}
                  >
                    {t('progress_handin_open_circuit')}
                  </button>
                </p>
              {/if}
              {#if i.type === 'code' && i.object_key}
                <p>
                  {i.runs === true
                    ? `${t('progress_handin_runs')} ✔`
                    : i.runs === false
                      ? t('progress_handin_not_runs')
                      : t('progress_handin_not_run')}
                  <button
                    type="button"
                    class="plain"
                    onclick={() => i.object_key && openProgram(i.object_key)}
                  >
                    {t('progress_handin_open')}
                  </button>
                </p>
              {:else if i.type === 'photo' && i.object_key}
                {@const link = photoLinks[i.object_key]}
                <figure class="photo">
                  {#if link}
                    <a href={link} target="_blank" rel="noopener">
                      <img
                        src={link}
                        alt={i.description ?? t('progress_handin_photo')}
                        width="160"
                        height="120"
                        loading="lazy"
                      />
                    </a>
                  {/if}
                  <figcaption>
                    {i.description ?? t('progress_handin_photo')}{i.face_check === 'off'
                      ? ` · ${t('progress_handin_photo_unblurred')}`
                      : ''}
                  </figcaption>
                </figure>
              {:else if i.type === 'notes'}
                <p class="note"><em>{t(`progress_handin_prompt_${i.prompt}`)}</em> {i.body}</p>
              {:else if i.type === 'answer_sheet'}
                <p class="note">{t('progress_handin_sheet')} {i.sheet_code}</p>
              {/if}
            {/each}
            {#if fb}
              <p class="muted">
                {t(`progress_handin_fb_${fb.kind}`)}{fb.comment ? `: ${fb.comment}` : ''}
              </p>
            {/if}
            <label class="comment">
              <span>{t('progress_handin_comment')}</span>
              <input type="text" maxlength="280" bind:value={comment[r.id]} />
            </label>
            <div class="buttons">
              <button type="button" disabled={busy} onclick={() => feedback(r, 'well_done')}>
                {t('progress_handin_fb_well_done')}
              </button>
              <button type="button" disabled={busy} onclick={() => feedback(r, 'try_again')}>
                {t('progress_handin_fb_try_again')}
              </button>
              <button type="button" disabled={busy} onclick={() => feedback(r, 'see_me')}>
                {t('progress_handin_fb_see_me')}
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</details>

<style>
  .hand-ins {
    margin-block: var(--space-3);
  }
  .list {
    list-style: none;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .list li {
    border-block-end: 1px solid var(--color-border);
    padding-block-end: var(--space-2);
  }
  p {
    margin: var(--space-1) 0;
  }
  .note {
    overflow-wrap: anywhere;
  }
  .photo {
    display: inline-grid;
    gap: var(--space-1);
    margin: var(--space-1) var(--space-2) var(--space-1) 0;
    max-inline-size: 10rem;
  }
  .photo img {
    inline-size: 10rem;
    block-size: 7.5rem;
    object-fit: cover;
    border-radius: 4px;
    background: var(--color-border);
  }
  .photo figcaption {
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }
  .comment {
    display: grid;
    gap: var(--space-1);
  }
  .comment input {
    font: inherit;
    min-block-size: 2.75rem;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block-start: var(--space-2);
  }
  .buttons button {
    min-block-size: 2.75rem;
  }
</style>
