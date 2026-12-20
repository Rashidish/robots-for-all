<script lang="ts">
  // The sound trainer's microphone (docs/specs/ai-lab.md AI-12). The sound is turned into numbers
  // as it comes in: the page reads only the analyser's spectrum (how loud each pitch is), about 20
  // times a second, and keeps one sound's band levels at most. No audio is read, recorded, stored
  // or played back. The red *Microphone on* light shows while it listens, and listening stops
  // when the learner taps Stop, leaves the page or switches to another app or tab.
  import { onDestroy } from 'svelte';
  import { bandEdges, FRAME_MS, frameBands, SoundCatcher } from '../../ai/sound';

  interface Props {
    /** A sound's numbers: once per sound caught (or null when a new recording starts). */
    onsound: (features: number[] | null) => void;
    /** Bumped by the trainer after an example is added. */
    clear?: number;
    labels: Record<string, string>;
  }
  let { onsound, clear = 0, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  type Mode = 'off' | 'ready' | 'waiting' | 'caught' | 'live';
  let mode = $state<Mode>('off');
  let level = $state(0);
  let problem = $state('');
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const catcher = new SoundCatcher();

  async function start() {
    problem = '';
    try {
      // Echo cancelling and noise suppression would change the sounds the AI learns.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false
      });
    } catch {
      problem = t('ai_sound_denied');
      return;
    }
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0;
    // The analyser is not connected to the speakers: nothing is played back.
    context.createMediaStreamSource(stream).connect(analyser);
    const edges = bandEdges(context.sampleRate, analyser.fftSize);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    catcher.clear();
    mode = 'ready';
    timer = setInterval(() => {
      analyser.getFloatFrequencyData(spectrum);
      const frame = frameBands(spectrum, edges);
      const quiet = catcher.quiet ?? frame.loud;
      level = Math.max(0, Math.min(100, Math.round(((frame.loud - quiet) / 40) * 100)));
      if (mode !== 'waiting' && mode !== 'live') return;
      const features = catcher.add(frame);
      if (!features) return;
      onsound(features);
      if (mode === 'waiting') mode = 'caught';
    }, FRAME_MS);
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    void context?.close().catch(() => undefined);
    context = null;
    catcher.clear();
    level = 0;
    mode = 'off';
  }

  function record() {
    onsound(null);
    catcher.clear();
    mode = 'waiting';
  }

  function live() {
    catcher.clear();
    mode = 'live';
  }

  let seen = 0;
  $effect(() => {
    if (clear !== seen) {
      seen = clear;
      if (mode === 'caught') mode = 'ready';
    }
  });

  // Listening stops when the screen is left (AI-12).
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  });

  onDestroy(stop);
</script>

<div class="sound" data-testid="ai-sound-pad">
  {#if mode === 'off'}
    <button type="button" class="secondary" onclick={start}>{t('ai_sound_start')}</button>
  {:else}
    <p class="mic" role="status" data-testid="ai-sound-mic">
      <span class="dot" aria-hidden="true"></span>
      {t('ai_sound_mic_on')}
    </p>
    <label class="strength">
      {t('ai_sound_level')}
      <meter min="0" max="100" value={level}></meter>
    </label>
    <p class="say" role="status">
      {#if mode === 'waiting'}
        {t('ai_sound_waiting')}
      {:else if mode === 'caught'}
        {t('ai_sound_caught')}
      {:else if mode === 'live'}
        {t('ai_sound_listening')}
      {/if}
    </p>
    <div class="buttons">
      <button type="button" class="secondary" onclick={record} disabled={mode === 'waiting'}>
        {t('ai_sound_record')}
      </button>
      <button type="button" class="secondary" onclick={live} disabled={mode === 'live'}>
        {t('ai_sound_live')}
      </button>
      <button type="button" class="secondary" onclick={stop}>{t('ai_sound_stop')}</button>
    </div>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</div>

<style>
  .sound {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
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
  .secondary:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .mic {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-weight: 700;
  }
  .dot {
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    background: var(--color-error);
  }
  .strength {
    display: grid;
    gap: var(--space-1);
  }
  meter {
    width: min(100%, 300px);
    height: 1.25rem;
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
  .say {
    min-height: 1.5em;
    font-size: 1.25rem;
    font-weight: 600;
  }
</style>
