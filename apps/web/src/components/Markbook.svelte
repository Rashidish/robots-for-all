<script lang="ts">
  // The markbook for one task in one class (assessment §5.4, FR-M1–M4; ASM-5c1): every learner
  // the task is given to, with their hand-in and mark. The teacher opens a learner, sees the
  // evidence side by side (notes, answer-sheet code, the program to open in the editor, photos),
  // and marks per question, rubric criterion or checklist criterion, or records a non-submission
  // (excused with a reason type, or missing), with feedback. Marks are saved on the phone first
  // and sent when there is a connection; the list and how the task is marked are kept on the
  // phone, so marking works offline after one visit (the evidence needs a connection). The %
  // shown is the engine's (packages/assess); the server works it out again. Release sends the
  // marks to the learners once every marked learner has feedback. Nicknames only.
  import { onMount } from 'svelte';
  import type { AccountClient } from '../account/client';
  import MarkingAiReport from './MarkingAiReport.svelte';
  import ScriptScans from './ScriptScans.svelte';
  import ModerationReport from './ModerationReport.svelte';
  import IrregularityReport from './IrregularityReport.svelte';
  import {
    blankScores,
    enqueue,
    type LibraryRubric,
    type Marking,
    type MarkSave,
    type MarkStatus,
    previewPercent,
    type Reason,
    REASONS,
    readQueue,
    type Scores,
    scoreProblems,
    type Scoring,
    scoringOf,
    sendQueue,
    writeQueue
  } from '../account/markbook';

  interface Props {
    client: AccountClient;
    labels: Record<string, string>;
    allocationId: string;
  }
  let { client, labels, allocationId }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (s: string, v: Record<string, string | number>) =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';

  interface Row {
    learner_id: string;
    nickname: string;
    status: MarkStatus | null;
    scores: Scores | null;
    percent: number | null;
    reason: Reason | null;
    feedback: string | null;
    version: number | null;
    released_at: string | null;
    hand_in_id: string | null;
    hand_in_locked: boolean | null;
  }
  interface Item {
    type: string;
    prompt: string | null;
    body: string | null;
    sheet_code: string | null;
    runs: boolean | null;
    object_key: string | null;
    description: string | null;
  }

  const local = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const CACHE = `rfa-markbook-task:${allocationId}`;
  const remember = (v: unknown) => {
    try {
      local()?.setItem(CACHE, JSON.stringify(v));
    } catch {
      // Full or blocked: the markbook needs a connection.
    }
  };

  let adult = $state('');
  let rows = $state<Row[] | null>(null);
  let marking = $state<Marking | null>(null);
  let library = $state<LibraryRubric[]>([]);
  let queue = $state<MarkSave[]>([]);
  let open = $state<string | null>(null);
  let status = $state<MarkStatus>('marked');
  let scores = $state<Scores | null>(null);
  let reason = $state<Reason>('illness');
  let feedback = $state('');
  let items = $state<Item[] | null>(null);
  let photos = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state('');
  // Signed off by a DH or the principal (ASM-6a): a change then needs why and their approval.
  let signedAt = $state<string | null>(null);
  let asked = $state<string[]>([]);
  let why = $state('');

  const scoring = $derived<Scoring | null>(marking ? scoringOf(marking, library) : null);
  const waiting = (id: string) => queue.find((q) => q.learner === id);
  const pct = $derived(scoring && scores ? previewPercent(scoring, scores) : null);
  const wrong = $derived(
    status === 'marked' && scoring && scores ? scoreProblems(scoring, scores) : []
  );

  async function load() {
    const cached = (() => {
      try {
        return JSON.parse(local()?.getItem(CACHE) ?? 'null') as {
          rows: Row[];
          marking: Marking;
          library: LibraryRubric[];
        } | null;
      } catch {
        return null;
      }
    })();
    if (cached) ({ rows, marking, library } = cached);
    try {
      adult = (await client.session())?.userId ?? '';
    } catch {
      // Offline with an old session: saves wait for the next visit.
    }
    queue = adult ? readQueue(local(), adult).filter((q) => q.allocation === allocationId) : [];
    try {
      const [list, how] = await Promise.all([
        client.rpc<Row[] | null>('task_marks_for', { p_allocation: allocationId }),
        client.rpc<Marking[] | null>('task_marking', { p_allocation: allocationId })
      ]);
      rows = list ?? [];
      marking = how?.[0] ?? null;
      if (marking?.rubric_id) {
        const packs = (await (await fetch('/assessment-packs.json')).json()) as {
          rubrics: {
            id: string;
            kind: 'rubric' | 'checklist';
            words: Record<string, { criteria: { name: string; levels: string[] }[] }>;
          }[];
        };
        library = packs.rubrics.map((r) => ({
          id: r.id,
          kind: r.kind,
          criteria: (r.words[lang] ?? r.words['en'])?.criteria ?? []
        }));
      }
      remember({ rows, marking, library });
      await loadSignoff();
      await loadHeld();
      await flush();
    } catch {
      if (!rows) message = t('task_mark_offline');
    }
  }

  /** Learners whose mark is held by an open irregularity (ASM-6e1). */
  let held = $state<string[]>([]);
  async function loadHeld() {
    try {
      held = (
        (await client.rpc<{ learner_id: string }[] | null>('held_marks', {
          p_allocation: allocationId
        })) ?? []
      ).map((h) => h.learner_id);
    } catch {
      // Offline: shown next time.
    }
  }

  async function flush() {
    if (!adult) return;
    const all = readQueue(local(), adult);
    const mine = all.filter((q) => q.allocation === allocationId);
    if (mine.length === 0 || !navigator.onLine) {
      queue = mine;
      return;
    }
    const r = await sendQueue((fn, args) => client.rpc(fn, args), mine);
    writeQueue(local(), adult, [...all.filter((q) => q.allocation !== allocationId), ...r.left]);
    queue = r.left;
    if (r.problems.length) message = r.problems.join(' · ');
    else if (r.left.some((q) => q.conflict)) message = t('task_mark_conflict');
    else if (r.sent > 0) message = fill(t('task_mark_sent'), { n: r.sent });
    if (r.sent > 0) {
      try {
        rows =
          (await client.rpc<Row[] | null>('task_marks_for', { p_allocation: allocationId })) ?? [];
        if (marking) remember({ rows, marking, library });
      } catch {
        // Shown next time.
      }
    }
  }

  async function openLearner(r: Row) {
    open = r.learner_id;
    message = '';
    const w = waiting(r.learner_id);
    status = w?.status ?? r.status ?? 'marked';
    scores = w?.scores ?? r.scores ?? (scoring ? blankScores(scoring) : null);
    reason = w?.reason ?? r.reason ?? 'illness';
    feedback = w?.feedback ?? r.feedback ?? '';
    items = null;
    photos = {};
    if (!r.hand_in_id || !navigator.onLine) return;
    try {
      const [sub] = await client.select<{ submission_items: Item[] }>(
        'submissions',
        'submission_items(type,prompt,body,sheet_code,runs,object_key,description)',
        `id=eq.${r.hand_in_id}`
      );
      items = sub?.submission_items ?? [];
      const keys = items.flatMap((i) => (i.type === 'photo' && i.object_key ? [i.object_key] : []));
      if (keys.length) photos = await client.fileLinks(keys);
    } catch {
      items = null;
    }
  }

  /** Opens the handed-in program in the code editor. */
  async function openProgram(key: string) {
    try {
      const link = (await client.fileLinks([key]))[key];
      if (!link) return;
      const file = (await (await fetch(link)).json()) as { program?: unknown };
      const bytes = new TextEncoder().encode(JSON.stringify(file.program));
      const b64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      window.open(`/code/#open=${b64}`, '_blank', 'noopener');
    } catch {
      message = t('account_error');
    }
  }

  async function loadSignoff() {
    const [st] =
      (await client.rpc<{ signed_at: string | null; waiting: string[] }[] | null>(
        'task_signoff_state',
        { p_allocation: allocationId }
      )) ?? [];
    signedAt = st?.signed_at ?? null;
    asked = st?.waiting ?? [];
  }

  /** After sign-off: the change goes to a DH or the principal, with why (online only). */
  async function askChange(r: Row) {
    busy = true;
    message = '';
    try {
      await client.rpc('request_mark_change', {
        p_allocation: allocationId,
        p_learner: r.learner_id,
        p_base: r.version ?? 0,
        p_status: status,
        p_scores: status === 'marked' ? scores : null,
        p_reason: status === 'excused' ? reason : null,
        p_feedback: feedback.trim() || null,
        p_why: why.trim()
      });
      message = t('task_mark_change_sent');
      open = null;
      why = '';
      await loadSignoff();
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  async function save(e: SubmitEvent, r: Row) {
    e.preventDefault();
    if (status === 'marked' && (!scores || wrong.length > 0)) return;
    if (signedAt) return askChange(r);
    const s: MarkSave = {
      allocation: allocationId,
      learner: r.learner_id,
      base: r.version ?? 0,
      status,
      scores: status === 'marked' ? (JSON.parse(JSON.stringify(scores)) as Scores) : null,
      reason: status === 'excused' ? reason : null,
      feedback: feedback.trim(),
      marked_at: new Date().toISOString()
    };
    const all = readQueue(local(), adult);
    const next = enqueue(all, s);
    writeQueue(local(), adult, next);
    queue = next.filter((q) => q.allocation === allocationId);
    message = t('task_mark_saved');
    open = null;
    await flush();
  }

  function discard(id: string) {
    const all = readQueue(local(), adult).filter(
      (q) => !(q.allocation === allocationId && q.learner === id)
    );
    writeQueue(local(), adult, all);
    queue = all.filter((q) => q.allocation === allocationId);
  }

  async function release() {
    busy = true;
    message = '';
    try {
      const n = await client.rpc<number>('release_marks', { p_allocation: allocationId });
      message = fill(t('task_mark_released'), { n });
      rows =
        (await client.rpc<Row[] | null>('task_marks_for', { p_allocation: allocationId })) ?? [];
    } catch (err) {
      message = err instanceof Error && err.message ? err.message : t('account_error');
    } finally {
      busy = false;
    }
  }

  function line(r: Row): string {
    const w = waiting(r.learner_id);
    const st = w?.status ?? r.status;
    const parts = [
      st === 'marked'
        ? w && scoring && w.scores
          ? `${previewPercent(scoring, w.scores) ?? '–'}%`
          : `${Math.round(r.percent ?? 0)}%`
        : st
          ? t(`task_mark_status_${st}`)
          : t('task_mark_not_yet'),
      r.hand_in_id && !r.hand_in_locked ? t('task_mark_needs_auth') : '',
      w ? (w.conflict ? t('task_mark_conflict_short') : t('task_mark_waiting')) : '',
      r.released_at ? t('task_mark_released_short') : '',
      asked.includes(r.learner_id) ? t('task_mark_change_waiting') : ''
    ];
    return parts.filter(Boolean).join(' · ');
  }

  onMount(() => {
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

<details
  class="markbook"
  ontoggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && load()}
>
  <summary>{t('task_mark_title')}</summary>
  <p class="muted">{t('task_mark_about')}</p>
  {#if marking && !scoring}<p class="muted">{t('task_mark_no_scoring')}</p>{/if}
  {#if signedAt}
    <p class="muted">{fill(t('task_mark_signed_off'), { date: signedAt.slice(0, 10) })}</p>
  {/if}
  {#if rows}<ModerationReport {client} {labels} {allocationId} />{/if}
  {#if rows}<MarkingAiReport
      {client}
      {labels}
      {allocationId}
      names={Object.fromEntries(rows.map((r) => [r.learner_id, r.nickname]))}
    />{/if}
  {#if rows}<ScriptScans
      {client}
      {labels}
      {allocationId}
      learners={rows.map((r) => ({ id: r.learner_id, name: r.nickname }))}
    />{/if}
  <ul class="rows">
    {#each rows ?? [] as r (r.learner_id)}
      <li>
        <p>
          <strong>{r.nickname}</strong> · {line(r)}
          {#if held.includes(r.learner_id)}· <strong>{t('task_irregularity_held')}</strong>{/if}
          {#if waiting(r.learner_id)?.conflict}
            <button type="button" class="plain" onclick={() => discard(r.learner_id)}>
              {t('task_mark_discard')}
            </button>
          {/if}
        </p>
        {#if open !== r.learner_id}
          <button type="button" class="plain" disabled={!scoring} onclick={() => openLearner(r)}>
            {t('task_mark_open')}
          </button>
        {:else}
          <section class="evidence" aria-label={t('task_mark_evidence')}>
            {#if !r.hand_in_id}
              <p class="muted">{t('task_mark_no_hand_in')}</p>
            {:else if items === null}
              <p class="muted">{t('task_mark_evidence_online')}</p>
            {:else}
              {#each items as i, n (n)}
                {#if i.type === 'notes'}
                  <p class="note">{i.body}</p>
                {:else if i.type === 'answer_sheet'}
                  <p>{t('task_mark_sheet')} <code>{i.sheet_code}</code></p>
                {:else if i.type === 'code' && i.object_key}
                  {@const key = i.object_key}
                  <p>
                    {i.runs ? t('task_mark_runs') : t('task_mark_program')}
                    <button type="button" class="plain" onclick={() => openProgram(key)}>
                      {t('task_mark_open_program')}
                    </button>
                  </p>
                {:else if i.type === 'photo' && i.object_key && photos[i.object_key]}
                  <img
                    src={photos[i.object_key]}
                    alt={i.description ?? ''}
                    width="160"
                    height="120"
                  />
                {/if}
              {/each}
            {/if}
          </section>
          <form onsubmit={(e) => save(e, r)}>
            <fieldset>
              <legend>{t('task_mark_status')}</legend>
              {#each ['marked', 'excused', 'missing'] as const as s (s)}
                <label class="pick">
                  <input type="radio" name={`st-${r.learner_id}`} value={s} bind:group={status} />
                  {t(`task_mark_status_${s}`)}
                </label>
              {/each}
            </fieldset>
            {#if status === 'excused'}
              <label for={`reason-${r.learner_id}`}>{t('task_mark_reason')}</label>
              <select id={`reason-${r.learner_id}`} bind:value={reason}>
                {#each REASONS as x (x)}<option value={x}>
                    {t(`task_handin_reason_${x}`)}
                  </option>{/each}
              </select>
            {:else if status === 'marked' && scoring && scores}
              {#if scoring.kind === 'marks' && scores.kind === 'marks'}
                {@const sc = scores}
                {#each [...sc.marks.keys()] as q (q)}
                  <label for={`q-${r.learner_id}-${q}`}>
                    {fill(t('task_mark_question'), { n: q + 1 })}
                  </label>
                  <input
                    id={`q-${r.learner_id}-${q}`}
                    type="number"
                    inputmode="decimal"
                    min="0"
                    step="0.5"
                    bind:value={sc.marks[q]}
                  />
                {/each}
                <p class="actions">
                  <button type="button" class="plain" onclick={() => sc.marks.push(0)}>
                    {t('task_mark_add_question')}
                  </button>
                  {#if sc.marks.length > 1}
                    <button type="button" class="plain" onclick={() => sc.marks.pop()}>
                      {t('task_mark_remove_question')}
                    </button>
                  {/if}
                </p>
                <p>
                  {fill(t('task_mark_total'), {
                    n: sc.marks.reduce((a, b) => a + (b || 0), 0),
                    of: scoring.total
                  })}
                </p>
              {:else if scoring.kind === 'rubric' && scores.kind === 'rubric'}
                {@const sc = scores}
                {#each scoring.criteria as c, k (k)}
                  <label for={`c-${r.learner_id}-${k}`}>{c.name}</label>
                  <select id={`c-${r.learner_id}-${k}`} bind:value={sc.levels[k]}>
                    <option value={0}>–</option>
                    {#each [1, 2, 3, 4] as l (l)}
                      <option value={l}>{l}{c.levels[l - 1] ? ` · ${c.levels[l - 1]}` : ''}</option>
                    {/each}
                  </select>
                {/each}
              {:else if scoring.kind === 'checklist' && scores.kind === 'checklist'}
                {@const sc = scores}
                {#each scoring.criteria as c, k (k)}
                  <label class="pick">
                    <input type="checkbox" bind:checked={sc.seen[k]} />
                    {c.name}
                  </label>
                {/each}
              {/if}
              <p class="result" aria-live="polite">
                {pct === null ? wrong.map((w) => t(w)).join(' · ') : `${pct}%`}
              </p>
            {/if}
            <label for={`fb-${r.learner_id}`}>{t('task_mark_feedback')}</label>
            <textarea id={`fb-${r.learner_id}`} rows="3" maxlength="1000" bind:value={feedback}
            ></textarea>
            {#if signedAt}
              <label for={`why-${r.learner_id}`}>{t('task_mark_change_why')}</label>
              <textarea
                id={`why-${r.learner_id}`}
                rows="2"
                minlength="10"
                maxlength="300"
                required
                bind:value={why}></textarea>
            {/if}
            <p class="actions">
              <button
                class="button"
                type="submit"
                disabled={busy || (status === 'marked' && pct === null)}
              >
                {signedAt ? t('task_mark_change_ask') : t('task_mark_save')}
              </button>
              <button type="button" class="plain" onclick={() => (open = null)}>
                {t('task_cancel')}
              </button>
            </p>
          </form>
          <IrregularityReport
            {client}
            {labels}
            {allocationId}
            learnerId={r.learner_id}
            held={held.includes(r.learner_id)}
            onrecorded={loadHeld}
          />
        {/if}
      </li>
    {/each}
  </ul>
  {#if rows && rows.some((r) => r.status && !r.released_at)}
    <button type="button" class="button" disabled={busy || queue.length > 0} onclick={release}>
      {t('task_mark_release')}
    </button>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</details>

<style>
  .rows {
    list-style: none;
    padding: 0;
  }
  .rows li {
    border-block-start: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  form,
  fieldset {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-1);
    min-inline-size: 0;
  }
  input:not([type='radio'], [type='checkbox']),
  select,
  textarea {
    inline-size: 100%;
    font: inherit;
  }
  .evidence img {
    display: block;
    inline-size: 10rem;
    block-size: auto;
  }
  .note {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .result {
    font-weight: 600;
  }
</style>
