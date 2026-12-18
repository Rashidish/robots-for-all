<script module lang="ts">
  /** Once allowed on this page, the next step's pad starts without asking again. */
  let allowed = false;
</script>

<script lang="ts">
  // The movement trainer's sensor (docs/specs/ai-lab.md AI-7): the phone's own motion sensor,
  // no board needed. *Record a move* counts down, then takes half a second of readings as one
  // example; *Watch live* keeps guessing as the phone moves (for testing). Readings stay in
  // memory: only the six numbers of an example are kept, on this phone.
  import { onDestroy, onMount } from 'svelte';
  import { MotionWindow, toMicrobit } from '../../ai/motion';

  interface Props {
    /** The move's numbers: once per recording, or every tenth of a second when live. */
    onmove: (features: number[] | null) => void;
    /** Bumped by the trainer after an example is added. */
    clear?: number;
    labels: Record<string, string>;
  }
  let { onmove, clear = 0, labels }: Props = $props();
  const t = (key: string, n?: number) =>
    (labels[key] ?? key).replace('{n}', n === undefined ? '' : String(n));

  type Mode = 'off' | 'ready' | 'countdown' | 'recording' | 'recorded' | 'live';
  let mode = $state<Mode>('off');
  let count = $state(0);
  let strength = $state(0);
  let problem = $state('');
  const window_ = new MotionWindow();
  let sinceGuess = 0;
  let heard = false;
  let timers: ReturnType<typeof setTimeout>[] = [];

  function reading(e: DeviceMotionEvent) {
    const a = e.accelerationIncludingGravity;
    if (a?.x == null || a.y == null || a.z == null) return;
    heard = true;
    if (!window_.add(toMicrobit(a.x, a.y, a.z), e.timeStamp)) return;
    const f = window_.features();
    if (!f) return;
    // How much it moves: the wobble of x, y and z added up, as a 0–100 bar.
    strength = Math.min(100, Math.round(((f[3] ?? 0) + (f[4] ?? 0) + (f[5] ?? 0)) * 50));
    if (mode === 'recording') {
      mode = 'recorded';
      onmove(f);
    } else if (mode === 'live' && ++sinceGuess >= 5) {
      sinceGuess = 0;
      onmove(f);
    }
  }

  async function start() {
    problem = '';
    // iPhones ask first, and only after a tap.
    const motion = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof motion.requestPermission === 'function') {
      try {
        if ((await motion.requestPermission()) !== 'granted') {
          problem = t('ai_move_denied');
          return;
        }
      } catch {
        problem = t('ai_move_denied');
        return;
      }
    }
    listen();
  }

  function listen() {
    allowed = true;
    window.addEventListener('devicemotion', reading);
    mode = 'ready';
    timers.push(
      setTimeout(() => {
        if (!heard) problem = t('ai_move_no_sensor');
      }, 1500)
    );
  }

  function record() {
    onmove(null);
    count = 3;
    mode = 'countdown';
    const tickDown = () => {
      count -= 1;
      if (count > 0) {
        timers.push(setTimeout(tickDown, 700));
        return;
      }
      window_.clear();
      mode = 'recording';
    };
    timers.push(setTimeout(tickDown, 700));
  }

  function live() {
    window_.clear();
    sinceGuess = 0;
    mode = 'live';
  }

  let seen = 0;
  $effect(() => {
    if (clear !== seen) {
      seen = clear;
      if (mode === 'recorded') mode = 'ready';
    }
  });

  onMount(() => {
    if (allowed) listen();
  });

  onDestroy(() => {
    window.removeEventListener('devicemotion', reading);
    timers.forEach(clearTimeout);
  });
</script>

<div class="move" data-testid="ai-move-pad">
  {#if mode === 'off'}
    <button type="button" class="secondary" onclick={start}>{t('ai_move_start')}</button>
  {:else}
    <label class="strength">
      {t('ai_move_strength')}
      <meter min="0" max="100" value={strength}></meter>
    </label>
    <p class="say" role="status">
      {#if mode === 'countdown'}
        {t('ai_move_get_ready', count)}
      {:else if mode === 'recording'}
        {t('ai_move_recording')}
      {:else if mode === 'recorded'}
        {t('ai_move_recorded')}
      {:else if mode === 'live'}
        {t('ai_move_watching')}
      {/if}
    </p>
    <div class="buttons">
      <button
        type="button"
        class="secondary"
        onclick={record}
        disabled={mode === 'countdown' || mode === 'recording'}
      >
        {t('ai_move_record')}
      </button>
      <button type="button" class="secondary" onclick={live} disabled={mode === 'live'}>
        {t('ai_move_live')}
      </button>
    </div>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</div>

<style>
  .move {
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
