<script lang="ts">
  // The word trainer's pad (docs/specs/ai-lab.md AI-9): type a message, or pick one of the
  // example messages; each change gives the message's numbers (wordFeatures) to the trainer. The
  // text is kept only in this box, in memory, until it is cleared: it is never saved or sent.
  import { MAX_MESSAGE, wordFeatures } from '../../ai/words';

  interface Props {
    onwords: (features: number[] | null) => void;
    /** Bumped by the trainer to clear the box (after an example is added). */
    clear?: number;
    labels: Record<string, string>;
    /** Example message keys to pick from (in content/i18n). */
    examples: readonly string[];
  }
  let { onwords, clear = 0, labels, examples }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let text = $state('');
  let open = $state(false);
  let seen = 0;

  $effect(() => {
    if (clear !== seen) {
      seen = clear;
      text = '';
    }
  });

  $effect(() => {
    onwords(wordFeatures(text));
  });

  function pick(key: string) {
    text = t(key);
    open = false;
  }
</script>

<div class="words" data-testid="ai-word-pad">
  <label class="box">
    {t('ai_words_message')}
    <textarea
      bind:value={text}
      maxlength={MAX_MESSAGE}
      rows="3"
      autocomplete="off"
      spellcheck="false"
      data-testid="ai-word-text"></textarea>
  </label>
  {#if text}
    <button type="button" class="link" onclick={() => (text = '')}>{t('ai_words_clear')}</button>
  {/if}
  {#if examples.length}
    <details bind:open>
      <summary>{t('ai_words_examples')}</summary>
      <ul>
        {#each examples as key (key)}
          <li>
            <button type="button" class="example" onclick={() => pick(key)}>{t(key)}</button>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
  <p class="muted">{t('ai_words_private')}</p>
</div>

<style>
  .words {
    display: grid;
    gap: var(--space-2);
  }
  .box {
    display: grid;
    gap: var(--space-1);
    font-weight: 600;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-weight: 400;
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-bg);
    color: var(--color-text);
  }
  .link {
    justify-self: start;
    min-height: var(--tap);
    background: none;
    border: none;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  summary {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    cursor: pointer;
    font-weight: 600;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-1);
  }
  .example {
    width: 100%;
    min-height: var(--tap);
    text-align: left;
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface-2);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--color-muted);
    margin: 0;
  }
</style>
