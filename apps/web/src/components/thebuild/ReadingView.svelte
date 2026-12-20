<script lang="ts">
  // The reading view (docs/specs/the-build.md TB-12, TB-18): one story big, in the phone's own
  // colours (CI dark tokens at night, hand-off §3d), with A− A+, the Next box and Read to me.
  // Read to me uses the phone's own voice for the issue's language and highlights the part being
  // read; with no voice for the language the button is not shown. Nothing is recorded or sent.
  import { onMount, tick } from 'svelte';
  import type { Story } from '../../thebuild/stories';
  import { SIZES, loadSize, saveSize, voiceFor } from '../../thebuild/reading';

  interface Props {
    labels: Record<string, string>;
    lang: string;
    stories: Story[];
    at: number;
    onclose: () => void;
  }
  let { labels, lang, stories, at = $bindable(), onclose }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let size = $state(1);
  let voice = $state<SpeechSynthesisVoice | null>(null);
  let reading = $state(-1);
  const story = $derived(stories[at]);
  const next = $derived(stories[at + 1]);

  function store(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  onMount(() => {
    size = loadSize(store());
    dialog?.showModal();
    void tick().then(() => heading?.focus());
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    const pick = () => (voice = synth ? voiceFor(synth.getVoices(), lang) : null);
    pick();
    synth?.addEventListener('voiceschanged', pick);
    return () => {
      synth?.removeEventListener('voiceschanged', pick);
      synth?.cancel();
    };
  });

  function resize(step: number) {
    size = Math.max(0, Math.min(SIZES.length - 1, size + step));
    saveSize(store(), size);
  }

  function stop() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    reading = -1;
  }

  // Each part (the title, then each paragraph) is one utterance, so the highlight follows.
  function readAloud() {
    if (!voice || !story) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const parts = [story.title, ...story.paragraphs];
    parts.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice?.lang ?? lang;
      u.onstart = () => (reading = i);
      u.onend = () => {
        if (i === parts.length - 1) reading = -1;
      };
      u.onerror = () => (reading = -1);
      synth.speak(u);
    });
  }

  async function goNext() {
    stop();
    at += 1;
    await tick();
    heading?.focus();
  }

  function close() {
    stop();
    dialog?.close();
  }
</script>

<dialog
  bind:this={dialog}
  class={`reading size-${size}`}
  aria-labelledby="reading-title"
  {lang}
  onclose={() => {
    stop();
    onclose();
  }}
>
  <div class="tools">
    <button type="button" class="tool" onclick={close}>{t('build_read_close')}</button>
    <span class="sizes">
      <button
        type="button"
        class="tool"
        disabled={size === 0}
        onclick={() => resize(-1)}
        aria-label={`A− ${t('build_read_smaller')}`}
      >
        A−
      </button>
      <button
        type="button"
        class="tool"
        disabled={size === SIZES.length - 1}
        onclick={() => resize(1)}
        aria-label={`A+ ${t('build_read_bigger')}`}
      >
        A+
      </button>
    </span>
    {#if voice}
      {#if reading >= 0}
        <button type="button" class="tool" aria-pressed="true" onclick={stop}>
          {t('build_read_stop')}
        </button>
      {:else}
        <button type="button" class="tool" aria-pressed="false" onclick={readAloud}>
          {t('build_read_aloud')}
        </button>
      {/if}
    {/if}
  </div>
  <p class="visually-hidden" aria-live="polite">
    {fill('build_read_size', { n: size + 1, total: SIZES.length })}
  </p>
  {#if story}
    <article class="story">
      {#if story.kicker}<p class="kicker">{story.kicker}</p>{/if}
      <h2 id="reading-title" tabindex="-1" bind:this={heading} class:now={reading === 0}>
        {story.title}
      </h2>
      {#each story.paragraphs as p, i (i)}
        <p class:now={reading === i + 1}>{p}</p>
      {/each}
      {#if story.code}<pre><code>{story.code}</code></pre>{/if}
    </article>
    {#if next}
      <button type="button" class="next" onclick={goNext}>
        <span class="next-label">{t('build_read_next')}</span>
        <span class="next-title">{next.title}</span>
      </button>
    {:else}
      <p class="end">{t('build_read_end')}</p>
    {/if}
  {/if}
</dialog>

<style>
  /* The phone's own colours: the site tokens switch to the CI dark set at night (hand-off §3d). */
  .reading {
    inline-size: min(100vw, 42rem);
    max-inline-size: 100vw;
    block-size: 100dvh;
    max-block-size: 100dvh;
    margin: 0 auto;
    padding: 1rem;
    box-sizing: border-box;
    border: 0;
    background: var(--color-bg);
    color: var(--color-text);
    overflow-y: auto;
    font-size: var(--reading-size);
    line-height: 1.6;
  }
  .reading::backdrop {
    background: var(--color-bg);
  }
  .size-0 {
    --reading-size: 1rem;
  }
  .size-1 {
    --reading-size: 1.2rem;
  }
  .size-2 {
    --reading-size: 1.45rem;
  }
  .size-3 {
    --reading-size: 1.75rem;
  }
  .size-4 {
    --reading-size: 2.1rem;
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
    font-size: 1rem;
  }
  .sizes {
    display: inline-flex;
    gap: 0.5rem;
  }
  .tool {
    min-block-size: var(--tap);
    min-inline-size: var(--tap);
    padding-inline: 0.75rem;
    border-radius: 999px;
    border: 2px solid var(--color-link);
    background: var(--color-surface);
    color: var(--color-link);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .tool:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .tool:focus-visible,
  .next:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .kicker {
    margin: 1.25rem 0 0;
    font-size: 0.8em;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-muted);
  }
  h2 {
    margin: 0.25rem 0 0.75rem;
    font-family: var(--font-serif);
    font-size: 1.5em;
    line-height: 1.2;
    color: var(--color-text);
  }
  h2:focus {
    outline: none;
  }
  .story p {
    margin: 0 0 0.85em;
  }
  .now {
    background: var(--color-build-read-mark);
    border-radius: 4px;
    box-shadow: 0 0 0 4px var(--color-build-read-mark);
  }
  pre {
    font-size: 0.85em;
    padding: 0.75rem;
    border-radius: 8px;
    background: var(--color-surface-2, var(--color-surface));
    overflow-x: auto;
  }
  .next {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    inline-size: 100%;
    margin-block: 1.5rem 1rem;
    padding: 0.75rem 1rem;
    border: 0;
    border-radius: 12px;
    background: var(--color-build-next);
    color: var(--color-build-on-next);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .next-label {
    font-size: 0.8em;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .next-title {
    font-weight: 700;
  }
  .end {
    margin-block: 1.5rem;
    color: var(--color-muted);
  }
</style>
