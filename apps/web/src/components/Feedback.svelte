<script lang="ts">
  // Event builder EV-58 (EV-k3c; migration 0298): an event's feedback survey on
  // /competitions/feedback/?c=<id>. People who were at the event answer it once (and may change
  // their answers while it is open); a child never gets a text question. The organiser writes the
  // questions, opens and closes the survey, and sees the results: counts, averages and the adults'
  // texts, never who answered. The database checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { hasCardNumber } from '../security/card-numbers';
  import {
    answerForm,
    answerPayload,
    emptyQuestionForm,
    formFromQuestion,
    type Question,
    type QuestionForm,
    questionPayload,
    questionProblems,
    shares,
    type Survey
  } from '../competitions/feedback';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const STARS = [1, 2, 3, 4, 5] as const;

  let id = $state('');
  let survey = $state<Survey | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let answers = $state<Record<string, string>>({});
  let form = $state<QuestionForm>(emptyQuestionForm());
  let problems = $state<string[]>([]);

  async function load() {
    try {
      if ((await client.session().catch(() => null)) === null) {
        error = t('comp_fb_sign_in');
        return;
      }
      survey = await client.rpc<Survey | null>('event_feedback', { p_comp: id });
      if (!survey) error = t('comp_fb_not_there');
      else answers = answerForm(survey);
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
      return true;
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!survey) return;
    const p = answerPayload(answers, survey.questions);
    if (Object.keys(p).length === 0) {
      error = t('comp_fb_answer_one');
      return;
    }
    // No card numbers in free text (EV-PAY-e1); the database refuses them too.
    if (Object.values(p).some((a) => typeof a === 'string' && hasCardNumber(a))) {
      error = t('card_number_refused');
      return;
    }
    await run(
      () => client.rpc('answer_feedback', { p_comp: id, p_answers: p }),
      t('comp_fb_thanks')
    );
  }

  async function saveQuestion(e: SubmitEvent) {
    e.preventDefault();
    problems = questionProblems(form);
    if (problems.length) return;
    const ok = await run(
      () =>
        client.rpc('save_feedback_question', {
          p_comp: id,
          p_id: form.id,
          p: questionPayload(form)
        }),
      t('comp_fb_question_saved')
    );
    if (ok) form = emptyQuestionForm();
  }

  const kindLabel = (q: Question) => t(`comp_fb_kind_${q.kind}`);

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="feedback">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if survey}
    <h2>{survey.name}</h2>
    {#if !survey.on}
      <p class="muted">{t('comp_fb_off')}</p>
    {:else}
      {#if survey.answerer}
        {#if !survey.open}
          <p class="muted">{t('comp_fb_closed')}</p>
        {:else}
          <form class="card" onsubmit={send} aria-labelledby="fb-form-title" data-testid="fb-form">
            <h3 id="fb-form-title">{t('comp_fb_your_answers')}</h3>
            <p class="muted">{t('comp_fb_anonymous')}</p>
            {#each survey.questions as q (q.id)}
              {#if q.kind === 'text'}
                <label class="field">
                  {q.prompt}
                  <textarea bind:value={answers[q.id]} maxlength="300" rows="3"></textarea>
                </label>
              {:else}
                <fieldset>
                  <legend>{q.prompt}</legend>
                  <div class="choices">
                    {#if q.kind === 'stars'}
                      {#each STARS as n (n)}
                        <label class="choice">
                          <input
                            type="radio"
                            name={q.id}
                            value={String(n)}
                            bind:group={answers[q.id]}
                          />
                          {n === 1 ? t('comp_fb_star_one') : `${n} ${t('comp_fb_stars')}`}
                        </label>
                      {/each}
                    {:else}
                      {#each q.choices as c, i (i)}
                        <label class="choice">
                          <input
                            type="radio"
                            name={q.id}
                            value={String(i)}
                            bind:group={answers[q.id]}
                          />
                          {c}
                        </label>
                      {/each}
                    {/if}
                  </div>
                </fieldset>
              {/if}
            {/each}
            <button type="submit" disabled={busy}>
              {survey.mine ? t('comp_fb_send_again') : t('comp_fb_send')}
            </button>
          </form>
        {/if}
      {/if}

      {#if survey.can_edit}
        <section class="card" aria-labelledby="fb-run-title">
          <h3 id="fb-run-title">{t('comp_fb_run')}</h3>
          <p>{survey.open ? t('comp_fb_is_open') : t('comp_fb_is_closed')}</p>
          <button
            type="button"
            disabled={busy || survey.questions.length === 0}
            onclick={() =>
              run(
                () => client.rpc('set_feedback_open', { p_comp: id, p_open: !survey?.open }),
                survey?.open ? t('comp_fb_closed_now') : t('comp_fb_opened_now')
              )}
          >
            {survey.open ? t('comp_fb_close') : t('comp_fb_open')}
          </button>
        </section>

        <section class="card" aria-labelledby="fb-results-title" data-testid="fb-results">
          <h3 id="fb-results-title">{t('comp_fb_results')}</h3>
          <p>{t('comp_fb_responses')}: {survey.responses ?? 0}</p>
          {#if survey.questions.length === 0}
            <p class="muted">{t('comp_fb_none')}</p>
          {/if}
          {#each survey.questions as q (q.id)}
            {@const r = survey.results?.[q.id]}
            <article class="result">
              <h4>{q.prompt}</h4>
              <p class="muted">
                {kindLabel(q)} · {t('comp_fb_answers')}: {r?.count ?? 0}{r?.average !== null &&
                r?.average !== undefined
                  ? ` · ${t('comp_fb_average')}: ${r.average}`
                  : ''}
              </p>
              {#if r?.counts}
                {@const pct = shares(r.counts)}
                <ul class="plain">
                  {#each r.counts as n, i (i)}
                    {@const name = q.kind === 'stars' ? `${i + 1} ★` : (q.choices[i] ?? '')}
                    <li class="bar">
                      <span>{name}: {n} ({pct[i]}%)</span>
                      <progress max="100" value={pct[i]} aria-label={name}></progress>
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if r?.texts?.length}
                <ul>
                  {#each r.texts as text, i (i)}<li>{text}</li>{/each}
                </ul>
              {/if}
              <div class="actions">
                <button type="button" disabled={busy} onclick={() => (form = formFromQuestion(q))}>
                  {t('comp_prog_edit')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onclick={() =>
                    run(
                      () => client.rpc('delete_feedback_question', { p_comp: id, p_id: q.id }),
                      t('comp_prog_deleted')
                    )}
                >
                  {t('comp_prog_delete')}
                </button>
              </div>
            </article>
          {/each}
        </section>

        <form class="card" onsubmit={saveQuestion} aria-labelledby="fb-q-title">
          <h3 id="fb-q-title">{form.id ? t('comp_fb_change') : t('comp_fb_add')}</h3>
          <p class="muted">{t('comp_fb_children_note')}</p>
          <label class="field">
            {t('comp_fb_kind')}
            <select bind:value={form.kind}>
              <option value="stars">{t('comp_fb_kind_stars')}</option>
              <option value="choice">{t('comp_fb_kind_choice')}</option>
              <option value="text">{t('comp_fb_kind_text')}</option>
            </select>
          </label>
          <label class="field">
            {t('comp_fb_prompt')}
            <input bind:value={form.prompt} maxlength="120" required />
          </label>
          {#if form.kind === 'choice'}
            <label class="field">
              {t('comp_fb_choices')}
              <textarea bind:value={form.choices} rows="4"></textarea>
            </label>
          {/if}
          {#if problems.length}
            <ul class="error" role="alert">
              {#each problems as p (p)}<li>{t(p)}</li>{/each}
            </ul>
          {/if}
          <div class="actions">
            <button type="submit" disabled={busy}>{t('comp_fb_save')}</button>
            {#if form.id}
              <button type="button" onclick={() => (form = emptyQuestionForm())}>
                {t('comp_prog_cancel')}
              </button>
            {/if}
          </div>
        </form>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .choice {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 44px;
  }
  .choice input {
    width: 1.5rem;
    min-height: 1.5rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin: var(--space-2) 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  .result h4 {
    margin-block: var(--space-2) 0.25rem;
  }
  .bar {
    display: grid;
    gap: 0.25rem;
    margin-block: 0.5rem;
  }
  progress {
    width: 100%;
    height: 0.75rem;
    accent-color: var(--color-accent);
  }
  input,
  select,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  .field input,
  select,
  textarea {
    width: 100%;
  }
</style>
