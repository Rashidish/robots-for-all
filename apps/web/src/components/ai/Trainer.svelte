<script lang="ts">
  // The shared trainer screens (docs/specs/ai-lab.md §4, AI-6, AI-15): choose what to teach
  // (2–6 groups, each a name and a micro:bit picture), collect examples (at least five each),
  // train on this phone, test with a certainty bar per group and the *sure enough at* slider, and
  // improve. Every trainer brings its own way of making examples (the `source` snippet: a drawing
  // pad, later a motion sensor); the rest is the same. Saved on this phone only, per learner.
  import { onMount, type Snippet } from 'svelte';
  import {
    DEFAULT_SURE,
    MAX_CLASSES,
    MAX_NAME,
    MIN_CLASSES,
    MIN_SAMPLES,
    guess,
    modelCard,
    train,
    trainingProblems,
    type AiClass,
    type AiModel,
    type Sample
  } from '../../ai/model';
  import { AI_PICTURES, pictureKey } from '../../ai/pictures';
  import {
    DEVICE,
    MAX_SAMPLES,
    browserStore,
    clearSamples,
    projectsOf,
    saveProject,
    type AiProject
  } from '../../ai/store';
  import type { AiTrainer } from '../../ai/trainers';
  import { currentLearner } from '../../learner/sessions';
  import LedPicture from './LedPicture.svelte';
  import { sendToCode } from '../../ai/to-code';
  import { countAiModel } from '../../ai/counts';
  import GuessLink from './GuessLink.svelte';
  import { AI_ON_MICROBIT } from '../../../../../packages/blocks/src/ai';

  interface Props {
    trainer: AiTrainer;
    labels: Record<string, string>;
    /** The trainer's own way of making an example: it calls `take` as the example changes. */
    source: Snippet<[{ take: (features: number[] | null) => void; clear: number }]>;
    /** Groups to start with, e.g. circle and zig-zag for drawing. */
    starter: AiClass[];
    /** The name of the program *Use it in code* opens, e.g. "My drawing AI". */
    programName: string;
    /** What to do on the test step, e.g. "draw a shape". */
    testHint?: string;
    /** Where the *sure enough at* slider starts; word models are less sure, so they start lower. */
    startSure?: number;
  }
  let { trainer, labels, source, starter, programName, testHint, startSure }: Props = $props();

  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  type Step = 'classes' | 'collect' | 'test';
  let step = $state<Step>('classes');
  let classes = $state<AiClass[]>([]);
  let samples = $state<Sample[]>([]);
  let model = $state<AiModel | null>(null);
  let current = $state<number[] | null>(null);
  let active = $state('c1');
  // svelte-ignore state_referenced_locally
  let sure = $state(startSure ?? DEFAULT_SURE);
  let clear = $state(0);
  let note = $state('');
  let project: AiProject | null = null;
  let owner = DEVICE;
  const store = browserStore();

  const counts = $derived(
    Object.fromEntries(classes.map((c) => [c.id, samples.filter((s) => s.classId === c.id).length]))
  );
  const problems = $derived(trainingProblems(classes, samples));
  const classProblems = $derived(
    trainingProblems(
      classes,
      classes.flatMap((c) =>
        Array.from({ length: MIN_SAMPLES }, () => ({ classId: c.id, features: [0] }))
      )
    )
  );
  const result = $derived(model && current ? guess(model, current, sure) : null);
  const card = $derived(model ? modelCard(model) : null);
  // The best match whatever *sure enough* says: the micro:bit applies its own (AI-14).
  const bestSure = $derived(result ? Math.max(...result.certainty) : 0);
  const bestIndex = $derived(result ? result.certainty.indexOf(bestSure) : -1);
  const guessed = $derived(classes.find((c) => c.id === result?.classId) ?? null);

  onMount(() => {
    try {
      owner = currentLearner(sessionStorage, Date.now()) ?? DEVICE;
    } catch {
      owner = DEVICE;
    }
    void projectsOf(store, owner)
      .then((list) => {
        project = list.find((p) => p.trainer === trainer) ?? null;
        if (project) {
          classes = project.classes;
          samples = project.samples;
          model = project.model;
          if (model) step = 'test';
        } else classes = starter.map((c) => ({ ...c }));
      })
      .catch(() => {
        classes = starter.map((c) => ({ ...c }));
      });
  });

  async function save() {
    const at = Date.now();
    project = {
      id: project?.id ?? `${trainer}-${at.toString(36)}`,
      owner,
      trainer,
      classes: $state.snapshot(classes),
      samples: $state.snapshot(samples),
      model: model ? $state.snapshot(model) : null,
      at
    };
    try {
      await saveProject(store, project);
    } catch {
      // Storage blocked: the trainer still works until the page closes.
    }
  }

  function addClass() {
    if (classes.length >= MAX_CLASSES) return;
    const used = new Set(classes.map((c) => c.id));
    const id = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].find((x) => !used.has(x)) ?? 'c6';
    const picture = AI_PICTURES.find((p) => !classes.some((c) => c.picture === p)) ?? 'HEART';
    classes.push({ id, name: '', picture });
  }
  function removeClass(id: string) {
    if (classes.length <= MIN_CLASSES) return;
    classes = classes.filter((c) => c.id !== id);
    samples = samples.filter((s) => s.classId !== id);
    model = null;
    void save();
  }

  function toCollect() {
    if (classProblems.length) return;
    if (!classes.some((c) => c.id === active)) active = classes[0]?.id ?? 'c1';
    step = 'collect';
    void save();
  }

  function addExample() {
    if (!current || (counts[active] ?? 0) >= MAX_SAMPLES) return;
    samples.push({ classId: active, features: [...current] });
    clear += 1;
    note = '';
    void save();
  }
  function removeLast(id: string) {
    const i = samples.map((s) => s.classId).lastIndexOf(id);
    if (i >= 0) samples.splice(i, 1);
    void save();
  }

  function doTrain() {
    if (problems.length) return;
    model = train(trainer, $state.snapshot(classes), $state.snapshot(samples));
    countAiModel(trainer, 'trained');
    step = 'test';
    clear += 1;
    note = t('ai_trained');
    void save();
  }

  function testedOnOthers(on: boolean) {
    if (!model) return;
    model.testedOnOthers = on;
    void save();
  }

  async function forgetSamples() {
    if (!project) return;
    try {
      project = await clearSamples(store, { ...project, samples: [] }, Date.now());
    } catch {
      // Storage blocked: nothing kept to clear.
    }
    samples = [];
    note = t('ai_cleared');
  }

  const take = (features: number[] | null) => {
    current = features;
  };

  /** *Use it in code* (AI-4): the model goes to the block editor on this phone, then opens it. */
  function useInCode() {
    if (!model) return;
    let local: Storage | undefined;
    try {
      local = window.localStorage;
    } catch {
      local = undefined;
    }
    if (!sendToCode(local, $state.snapshot(model) as AiModel, programName)) {
      note = t('ai_use_in_code_failed');
      return;
    }
    countAiModel(trainer, 'to_code');
    const lang = /^\/[a-z]{2,3}(?=\/ai\/)/.exec(window.location.pathname)?.[0] ?? '';
    window.location.href = `${lang}/code/#ai`;
  }
</script>

<div class="trainer" data-testid="ai-trainer">
  <ol class="steps">
    <li aria-current={step === 'classes' ? 'step' : undefined}>{t('ai_step_classes')}</li>
    <li aria-current={step === 'collect' ? 'step' : undefined}>{t('ai_step_collect')}</li>
    <li aria-current={step === 'test' ? 'step' : undefined}>{t('ai_step_test')}</li>
  </ol>

  {#if step === 'classes'}
    <section aria-labelledby="ai-classes">
      <h2 id="ai-classes">{t('ai_step_classes')}</h2>
      <p>{t('ai_classes_about')}</p>
      {#each classes as c, i (c.id)}
        <fieldset class="group">
          <legend>{t('ai_group', { n: i + 1 })}</legend>
          <label>
            {t('ai_class_name')}
            <input type="text" maxlength={MAX_NAME} bind:value={c.name} autocomplete="off" />
          </label>
          <label>
            {t('ai_class_picture')}
            <select bind:value={c.picture}>
              {#each AI_PICTURES as p (p)}
                <option value={p}>{t(pictureKey(p))}</option>
              {/each}
            </select>
          </label>
          <LedPicture icon={c.picture} label={t(pictureKey(c.picture))} />
          {#if classes.length > MIN_CLASSES}
            <button type="button" class="link" onclick={() => removeClass(c.id)}>
              {t('ai_remove_class', { name: c.name || t('ai_group', { n: i + 1 }) })}
            </button>
          {/if}
        </fieldset>
      {/each}
      {#if classes.length < MAX_CLASSES}
        <button type="button" class="secondary" onclick={addClass}>{t('ai_add_class')}</button>
      {/if}
      {#each classProblems as p (p)}
        <p class="problem">{t(p)}</p>
      {/each}
      <button type="button" class="button" disabled={classProblems.length > 0} onclick={toCollect}>
        {t('ai_next')}
      </button>
    </section>
  {:else if step === 'collect'}
    <section aria-labelledby="ai-collect">
      <h2 id="ai-collect">{t('ai_step_collect')}</h2>
      <p>{t('ai_collect_about', { n: MIN_SAMPLES })}</p>
      <div class="choose" role="radiogroup" aria-label={t('ai_choose_group')}>
        {#each classes as c (c.id)}
          <label class="choice">
            <input type="radio" name="ai-group" value={c.id} bind:group={active} />
            <LedPicture icon={c.picture} label={t(pictureKey(c.picture))} />
            <span>{c.name}</span>
            <span class="count">{t('ai_examples', { n: counts[c.id] ?? 0 })}</span>
          </label>
        {/each}
      </div>
      {@render source({ take, clear })}
      <div class="row">
        <button type="button" class="button" disabled={!current} onclick={addExample}>
          {t('ai_add_example', { name: classes.find((c) => c.id === active)?.name ?? '' })}
        </button>
        {#if (counts[active] ?? 0) > 0}
          <button type="button" class="link" onclick={() => removeLast(active)}>
            {t('ai_remove_last')}
          </button>
        {/if}
      </div>
      {#if problems.includes('ai_need_samples')}
        <p class="muted">{t('ai_need_samples')}</p>
      {/if}
      <div class="row">
        <button type="button" class="secondary" onclick={() => (step = 'classes')}>
          {t('ai_back')}
        </button>
        <button type="button" class="button" disabled={problems.length > 0} onclick={doTrain}>
          {t('ai_train')}
        </button>
      </div>
    </section>
  {:else if model}
    <section aria-labelledby="ai-test">
      <h2 id="ai-test">{t('ai_step_test')}</h2>
      <p>{t('ai_test_about')}</p>
      {@render source({ take, clear })}
      <p class="guess" aria-live="polite" data-testid="ai-guess">
        {t('ai_guess')}:
        {#if !result}
          <span class="muted">{testHint ?? t('ai_draw_to_test')}</span>
        {:else if guessed}
          <LedPicture icon={guessed.picture} label={t(pictureKey(guessed.picture))} />
          <strong>{guessed.name}</strong>
        {:else}
          <strong>{t('ai_not_sure')}</strong>
        {/if}
      </p>
      <ul class="bars">
        {#each classes as c, i (c.id)}
          <li>
            <span class="bar-name">{c.name}</span>
            <meter min="0" max="100" value={result?.certainty[i] ?? 0} aria-label={c.name}></meter>
            <span class="bar-value">{result?.certainty[i] ?? 0}%</span>
          </li>
        {/each}
      </ul>
      <label class="sure">
        {t('ai_sure_enough', { n: sure })}
        <input type="range" min="0" max="100" step="5" bind:value={sure} />
      </label>
      <div class="row">
        <button
          type="button"
          class="secondary"
          onclick={() => {
            step = 'collect';
            note = '';
          }}
        >
          {t('ai_improve')}
        </button>
      </div>

      {#if card}
        <section class="card" aria-labelledby="ai-card" data-testid="ai-model-card">
          <h3 id="ai-card">{t('ai_card_title')}</h3>
          <p>{t('ai_card_trained', { n: card.total })}</p>
          <ul>
            {#each card.classes as c (c.name)}
              <li>
                <LedPicture icon={c.picture} label={t(pictureKey(c.picture))} />
                {c.name}: {t('ai_examples', { n: c.samples })}
              </li>
            {/each}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={card.testedOnOthers}
              onchange={(e) => testedOnOthers(e.currentTarget.checked)}
            />
            {t('ai_card_tested')}
          </label>
          <p class="reminder">{t('ai_card_reminder')}</p>
        </section>
      {/if}
    </section>
  {/if}

  {#if model && step === 'test'}
    <p>
      <button type="button" class="secondary" onclick={useInCode} data-testid="ai-use-in-code">
        {t('ai_use_in_code')}
      </button>
    </p>
    {#if !AI_ON_MICROBIT.includes(trainer)}
      <GuessLink index={bestIndex} sure={bestSure} {labels} />
    {/if}
  {/if}
  {#if note}
    <p class="note" role="status">{note}</p>
  {/if}
  {#if samples.length > 0}
    <button type="button" class="link" onclick={forgetSamples}>{t('ai_clear_samples')}</button>
  {/if}
  <p class="muted small">{t('ai_device_only_short')}</p>
</div>

<style>
  .secondary {
    min-height: var(--tap);
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .link {
    min-height: var(--tap);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-link);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
    justify-self: start;
  }
  .button {
    border: 0;
    font: inherit;
    cursor: pointer;
    justify-self: start;
  }
  .button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .trainer {
    display: grid;
    gap: var(--space-3);
  }
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: 0;
    list-style: none;
    margin: 0;
  }
  .steps li {
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius);
    border: 1px solid var(--color-border);
  }
  .steps li[aria-current='step'] {
    border-color: var(--color-accent);
    font-weight: 600;
  }
  section {
    display: grid;
    gap: var(--space-3);
  }
  .group {
    display: grid;
    gap: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3);
  }
  .group label,
  .sure {
    display: grid;
    gap: var(--space-1);
  }
  input[type='text'],
  select {
    min-height: var(--tap);
    font: inherit;
    max-width: 100%;
  }
  .choose {
    display: grid;
    gap: var(--space-2);
  }
  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap);
    flex-wrap: wrap;
  }
  .count {
    color: var(--color-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .guess {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 1.25rem;
    margin: 0;
  }
  .bars {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-2);
  }
  .bars li {
    display: grid;
    grid-template-columns: minmax(0, 7rem) minmax(0, 1fr) 3.5rem;
    gap: var(--space-2);
    align-items: center;
  }
  .bar-name {
    overflow-wrap: anywhere;
  }
  meter {
    width: 100%;
    height: 1.25rem;
  }
  .bar-value {
    text-align: right;
  }
  .card {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3);
    background: var(--color-surface-2);
  }
  .card ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-1);
  }
  .card li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .reminder {
    font-weight: 600;
  }
  .problem {
    color: var(--color-text);
    font-weight: 600;
  }
  .small {
    font-size: 0.875rem;
  }
</style>
