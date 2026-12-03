<script lang="ts">
  // A module's check or a course's final check (teacher PD spec PD-4, PD-5, TPD-1): marked on the
  // phone, 70% to pass, retries allowed; then the feedback form (content, method, pace,
  // usefulness, 1–5, and one optional comment). Progress is kept on the phone; for a signed-in
  // adult every step is also queued and sent to their account when online.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { sendObservations } from '../junior/observations';
  import { mark } from '../lessons/checks';
  import {
    courseOutbox,
    type CourseEvent,
    eventCall,
    eventId,
    giveFeedback,
    passModule,
    pickQuestions,
    readCourse,
    recordFinal,
    type Ratings
  } from '../courses/progress';
  import { passes, type Question } from '../courses/schema';

  interface Props {
    labels: Record<string, string>;
    course: string;
    /** The module's id, or null for the final check. */
    module: string | null;
    questions: Question[];
    /** Final check: how many questions to ask from the bank. */
    count: number;
    /** Where to go after passing (the next module or the course page). */
    next: string;
    nextLabel: string;
  }
  let { labels, course, module, questions, count, next, nextLabel }: Props = $props();
  const t = (key: string, holes: Record<string, string | number> = {}) =>
    Object.entries(holes).reduce(
      (text, [k, v]) => text.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const client = browserClient();
  const outbox = courseOutbox(storage);
  const about = module ?? 'course';
  const today = () => new Date().toISOString().slice(0, 10);

  let signedIn = $state(false);
  let asked = $state<Question[]>([]);
  let chosen = $state<(number | null)[]>([]);
  let result = $state<{ score: number; total: number } | null>(null);
  let problem = $state('');
  let already = $state(false);
  let feedbackDone = $state(false);
  let ratings = $state<Record<keyof Ratings, string>>({
    content: '',
    method: '',
    pace: '',
    usefulness: ''
  });
  let comment = $state('');
  let status = $state('');

  function start() {
    asked = module === null ? pickQuestions(questions, count) : [...questions];
    chosen = asked.map(() => null);
    result = null;
    problem = '';
  }

  async function flush() {
    if (!signedIn) return;
    const r = await sendObservations(outbox, async (e: CourseEvent) => {
      const { fn, args } = eventCall(e);
      try {
        await client.rpc(fn, args);
        return 'sent';
      } catch (err) {
        if (err instanceof AccountError) return err.status === 401 ? 'signed-out' : 'refused';
        return 'offline';
      }
    });
    if (r.left > 0) status = t('course_waiting', { n: r.left });
  }

  function queue(e: CourseEvent) {
    if (!signedIn) return;
    outbox.add(e);
    void flush();
  }

  function submit() {
    if (chosen.some((c) => c === null)) {
      problem = t('check_answer_all');
      return;
    }
    problem = '';
    const total = asked.length;
    const score = mark(
      asked.map((q) => q.answer),
      chosen
    );
    result = { score, total };
    const on = today();
    if (module === null) {
      recordFinal(storage, course, score, total, on);
      queue({ id: eventId(), kind: 'final', course, score, total, on });
    } else if (passes(score, total)) {
      const id = eventId();
      passModule(storage, course, module, on, id);
      queue({ id, kind: 'module', course, module, on });
    }
  }

  function sendFeedback() {
    const values = Object.values(ratings);
    if (values.some((v) => v === '')) {
      status = t('course_feedback_all');
      return;
    }
    const r: Ratings = {
      content: Number(ratings.content),
      method: Number(ratings.method),
      pace: Number(ratings.pace),
      usefulness: Number(ratings.usefulness)
    };
    giveFeedback(storage, course, about);
    queue({
      id: eventId(),
      kind: 'feedback',
      course,
      module,
      ratings: r,
      comment: comment.slice(0, 500),
      on: today()
    });
    feedbackDone = true;
    status = t('course_feedback_thanks');
  }

  onMount(() => {
    const state = readCourse(storage, course);
    already = module !== null && Boolean(state.modules[module]);
    feedbackDone = state.feedback.includes(about);
    start();
    void (async () => {
      signedIn = (await client.session()) !== null;
      await flush();
    })();
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });

  const passed = $derived(result !== null && passes(result.score, result.total));
  const QUESTIONS = ['content', 'method', 'pace', 'usefulness'] as const;
</script>

{#if already && result === null}
  <p class="done">{t('course_module_done')}</p>
{/if}
<form class="check" onsubmit={(e) => (e.preventDefault(), submit())}>
  {#each asked as q, i (i)}
    <fieldset>
      <legend>{i + 1}. {q.q}</legend>
      {#each q.choices as c, j (j)}
        <label>
          <input
            type="radio"
            name={`q${i}`}
            value={j}
            checked={chosen[i] === j}
            disabled={result !== null}
            onchange={() => (chosen[i] = j)}
          />
          {c}
        </label>
      {/each}
    </fieldset>
  {/each}
  {#if result === null}
    <button type="submit" class="button">{t('check_mark')}</button>
  {/if}
  <p class="error" role="alert">{problem}</p>
</form>

{#if result}
  <div class="result" role="status">
    <p>{t('check_score', { score: result.score, total: result.total })}</p>
    {#if passed}
      <p><strong>{t(module === null ? 'course_final_passed' : 'course_module_passed')}</strong></p>
    {:else}
      <p>{t('course_not_yet')}</p>
      <button type="button" class="button secondary" onclick={start}>
        {t('course_try_again')}
      </button>
    {/if}
  </div>
{/if}

{#if passed && !feedbackDone}
  <form class="feedback" onsubmit={(e) => (e.preventDefault(), sendFeedback())}>
    <h2>{t(module === null ? 'course_feedback_course' : 'course_feedback_module')}</h2>
    <p>{t('course_feedback_scale')}</p>
    {#each QUESTIONS as k (k)}
      <fieldset class="scale">
        <legend>{t(`course_feedback_${k}`)}</legend>
        {#each [1, 2, 3, 4, 5] as n (n)}
          <label>
            <input type="radio" name={k} value={String(n)} bind:group={ratings[k]} />
            {n}
          </label>
        {/each}
      </fieldset>
    {/each}
    <label class="comment">
      {t('course_feedback_comment')}
      <textarea bind:value={comment} maxlength="500" rows="3"></textarea>
    </label>
    <p class="muted">{t('course_feedback_no_names')}</p>
    <button type="submit" class="button">{t('course_feedback_send')}</button>
  </form>
{/if}

{#if passed && feedbackDone}
  <p><a class="button" href={next}>{nextLabel}</a></p>
{/if}

<p class="muted" aria-live="polite">{status}</p>
{#if !signedIn}
  <p class="muted">{t('course_on_phone')}</p>
{/if}

<style>
  fieldset {
    margin: 0 0 var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  label {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .scale {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .scale legend {
    flex-basis: 100%;
  }
  .scale label {
    min-width: 44px;
  }
  .comment {
    display: grid;
    gap: var(--space-1);
  }
  textarea {
    width: 100%;
    font: inherit;
  }
  .done {
    font-weight: 700;
  }
  button.button {
    border: 0;
    font: inherit;
    cursor: pointer;
  }
</style>
