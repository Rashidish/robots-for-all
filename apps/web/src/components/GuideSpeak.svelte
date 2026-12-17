<script lang="ts" module>
  import { voiceOffForMe } from '../voice/module';

  // Is voice switched off for the person using this phone (VO-11)? Asked once per page, shared
  // by every guide bubble and hint on it.
  let offForMe = $state(false);
  let asked = false;
  function askOff() {
    if (asked) return;
    asked = true;
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        offForMe = off;
      });
    } catch {
      // Storage blocked: nothing kept about the person, so the voice stays.
    }
  }
</script>

<script lang="ts">
  // Read aloud for a guide's words (guides spec GD-6, Voice VO-8, VO-9): one button that reads
  // the words in the page's language, from a reviewed recording of exactly those words when
  // there is one, else with the phone's voice; tapped again it stops. New words (the next step)
  // or the guide closing stop the reading. Hidden when voice is off or nothing can say them.
  import { untrack } from 'svelte';
  import { browserSpeaker } from '../junior/one-voice';
  import { clipSpeaker } from '../voice/clip-speaker';
  import { canPlayOpus } from '../voice/opus';
  import {
    canRead,
    type GuideVoice,
    hasSpeech,
    readBy,
    type StepReader,
    stepReader
  } from '../guides/read-aloud';

  interface Props {
    /** The words to read, already in the page's language. */
    text: string;
    voice: GuideVoice | null;
    /** Words for the button and the voice's label (guide_read_*, read_* keys). */
    words: Readonly<Record<string, string>>;
  }
  let { text, voice, words }: Props = $props();
  const t = (key: string) => words[key] ?? key;

  const speech = hasSpeech();
  if (voice?.on) askOff();
  const shown = $derived(canRead(voice, text, speech, offForMe));
  const by = $derived(readBy(voice, text));

  let speaking = $state(false);
  let reader: StepReader | null = null;

  function toggle() {
    if (!voice) return;
    if (speaking) {
      reader?.stop();
      speaking = false;
      return;
    }
    reader ??= stepReader(clipSpeaker(browserSpeaker(voice.lang), voice.phrases, canPlayOpus()));
    speaking = true;
    reader.read(text, () => (speaking = false));
  }

  // New words, or this bubble closing, stop the reading (only the words are watched).
  $effect(() => {
    void text;
    return () =>
      untrack(() => {
        reader?.stop();
        speaking = false;
      });
  });
</script>

{#if shown}
  <span class="read">
    <button
      type="button"
      class="speak"
      class:on={speaking}
      data-testid="guide-read-aloud"
      onclick={toggle}
    >
      <span aria-hidden="true">{speaking ? '⏹' : '🔊'}</span>
      {speaking ? t('guide_read_stop') : t('guide_read_aloud')}
    </button>
    {#if speaking && by !== 'recording'}
      <span class="by">{by === 'ai' ? t('read_voice_ai') : t('read_phone_voice')}</span>
    {/if}
  </span>
{/if}

<style>
  .read {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-2);
  }

  .speak {
    min-height: var(--tap);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .speak.on {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  .by {
    color: var(--color-muted);
    font-size: var(--text-sm);
  }
</style>
