<script lang="ts">
  // Guess the next word (docs/specs/ai-lab.md AI-20): the class types sentences, the tiny model
  // counts which word follows which, then guesses the next word and writes on one word at a time,
  // the way a chatbot does (with far more text and far more words looked at). Nothing is saved or
  // sent: the sentences stay in this page.
  import { END, MAX_SENTENCE, MAX_SENTENCES, NextWord, tokens } from '../../ai/next-word';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  const EXAMPLES = Object.keys(labels)
    .filter((k) => k.startsWith('ai_next_example_'))
    .sort()
    .map((k) => labels[k] ?? '');

  let text = $state('');
  let model = $state.raw<NextWord | null>(null);
  let start = $state('');
  let seed = $state(1);
  let written = $state<string[]>([]);

  const lines = $derived(
    text
      .split('\n')
      .map((l) => l.slice(0, MAX_SENTENCE))
      .filter((l) => tokens(l).length > 0)
  );
  const guesses = $derived(model ? model.guessAfter(start) : []);

  function teach() {
    model = new NextWord(lines.slice(0, MAX_SENTENCES));
    written = [];
  }

  function useExamples() {
    text = EXAMPLES.join('\n');
    teach();
  }

  function add(word: string) {
    start = `${start.trimEnd()} ${word}`.trimStart();
    written = [];
  }

  function writeOn(byChance: boolean) {
    if (!model) return;
    written = model.writeOn(start, 12, byChance ? seed : undefined);
    if (byChance) seed += 1;
  }

  function forget() {
    model = null;
    text = '';
    start = '';
    written = [];
  }
</script>

<div class="lab" data-testid="ai-next">
  <h2>{t('ai_next_step_teach')}</h2>
  <label class="field">
    {t('ai_next_sentences')}
    <textarea
      bind:value={text}
      rows="6"
      autocomplete="off"
      spellcheck="false"
      maxlength={MAX_SENTENCES * MAX_SENTENCE}></textarea>
  </label>
  <p class="muted">{t('ai_next_sentences_hint', { n: MAX_SENTENCES })}</p>
  <div class="buttons">
    <button type="button" class="button" disabled={!lines.length} onclick={teach}>
      {t('ai_next_teach')}
    </button>
    <button type="button" class="secondary" onclick={useExamples}>
      {t('ai_next_use_examples')}
    </button>
    {#if model}
      <button type="button" class="link" onclick={forget}>{t('ai_next_forget')}</button>
    {/if}
  </div>

  {#if model}
    <p aria-live="polite" data-testid="ai-next-learnt">
      {t('ai_next_learnt', { n: model.sentences, words: model.vocabulary })}
    </p>

    <h2>{t('ai_next_step_guess')}</h2>
    <label class="field">
      {t('ai_next_start')}
      <input type="text" bind:value={start} autocomplete="off" spellcheck="false" />
    </label>

    {#if guesses.length}
      <p>{t('ai_next_guesses')}</p>
      <ul class="guesses" data-testid="ai-next-guesses">
        {#each guesses as g (g.word)}
          <li>
            {#if g.word === END}
              <span class="word">{t('ai_next_end')}</span>
            {:else}
              <button type="button" class="word-button" onclick={() => add(g.word)}>
                {g.word}
              </button>
            {/if}
            <meter min="0" max="1" value={g.share} aria-hidden="true"></meter>
            <span>{t('ai_next_share', { n: Math.round(g.share * 100) })}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p>{t('ai_next_no_idea')}</p>
    {/if}

    <div class="buttons">
      <button type="button" class="button" onclick={() => writeOn(false)}>
        {t('ai_next_write_top')}
      </button>
      <button type="button" class="secondary" onclick={() => writeOn(true)}>
        {t('ai_next_write_chance')}
      </button>
    </div>
    {#if written.length}
      <p class="said" aria-live="polite" data-testid="ai-next-written">
        {start}
        <strong>{written.join(' ')}</strong>
      </p>
    {/if}
    <p class="muted">{t('ai_next_like_chatbot')}</p>
  {/if}
</div>

<style>
  .lab {
    display: grid;
    gap: var(--space-3);
  }
  h2 {
    font-size: 1.1rem;
    margin: var(--space-2) 0 0;
  }
  .field {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }
  textarea,
  input {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-weight: 400;
    padding: var(--space-2);
    min-height: var(--tap);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-bg);
    color: var(--color-text);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .button {
    min-height: var(--tap);
  }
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
    background: none;
    border: none;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  .guesses {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .guesses li {
    display: grid;
    grid-template-columns: minmax(6rem, max-content) 4.5rem auto;
    align-items: center;
    gap: var(--space-2);
  }
  .word,
  .word-button {
    min-width: 6rem;
    font-weight: 700;
  }
  .word-button {
    min-height: var(--tap);
    padding: var(--space-1) var(--space-3);
    border: 2px solid var(--color-accent);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  meter {
    width: 100%;
    height: 1rem;
    appearance: none;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface-2);
  }
  meter::-webkit-meter-bar {
    background: var(--color-surface-2);
    border: none;
  }
  meter::-webkit-meter-optimum-value {
    background: var(--color-accent);
  }
  meter::-moz-meter-bar {
    background: var(--color-accent);
  }
  .said {
    font-size: 1.15rem;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
