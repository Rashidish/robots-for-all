<script module lang="ts">
  // One USB link for the whole page: the collect and test steps each show a pad, and the
  // micro:bit stays connected between them.
  import type { Reading } from '../../../../../packages/blocks/src/ai';

  type Listener = (r: Reading) => void;
  let listeners: Listener[] = [];
  let link: { disconnect(): Promise<void> } | null = null;
  let connected = $state({ on: false });

  async function connectOnce(): Promise<void> {
    if (link) return;
    const [{ createUSBConnection }, { readSensorLines }] = await Promise.all([
      import('@microbit/microbit-connection/usb'),
      import('../../../../../packages/blocks/src/ai')
    ]);
    const usb = createUSBConnection();
    let kept = '';
    usb.addEventListener('serialdata', (e: { data: string }) => {
      const r = readSensorLines(kept, e.data);
      kept = r.rest;
      for (const reading of r.readings) listeners.forEach((l) => l(reading));
    });
    await usb.connect();
    link = usb;
    connected.on = true;
  }
</script>

<script lang="ts">
  // The micro:bit as the trainer's sensor (docs/specs/ai-lab.md AI-7, AI-10): the micro:bit runs
  // the sensor sender (opened in the code editor from here) and prints its readings over USB;
  // half a second of them makes one example, the same six numbers the micro:bit works out when
  // it runs the model by itself. Works in Chrome or Edge (WebUSB). Readings stay in memory.
  import { onDestroy, onMount } from 'svelte';
  import {
    MOTION_STEP,
    MOTION_WINDOW,
    motionFeatures,
    sensorFeatures
  } from '../../../../../packages/blocks/src/ai';
  import { sendSenderToCode } from '../../ai/to-code';

  interface Props {
    kind: 'movement' | 'sensors';
    onfeatures: (features: number[] | null) => void;
    /** Bumped by the trainer after an example is added. */
    clear?: number;
    labels: Record<string, string>;
  }
  let { kind, onfeatures, clear = 0, labels }: Props = $props();
  const t = (key: string, n?: number) =>
    (labels[key] ?? key).replace('{n}', n === undefined ? '' : String(n));

  const usable = typeof navigator !== 'undefined' && typeof navigator.usb === 'object';
  type Mode = 'ready' | 'countdown' | 'recording' | 'recorded' | 'live';
  let mode = $state<Mode>('ready');
  let busy = $state(false);
  let count = $state(0);
  let problem = $state('');
  let latest = $state<Reading | null>(null);
  let buffer: Reading[] = [];
  let sinceGuess = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const features = (rs: Reading[]) =>
    kind === 'movement'
      ? motionFeatures(rs.map((r) => [r[0], r[1], r[2]] as const))
      : sensorFeatures(rs);

  function reading(r: Reading) {
    latest = r;
    buffer.push(r);
    if (buffer.length > MOTION_WINDOW) buffer.shift();
    if (buffer.length < MOTION_WINDOW) return;
    if (mode === 'recording') {
      mode = 'recorded';
      onfeatures(features(buffer));
    } else if (mode === 'live' && ++sinceGuess >= MOTION_STEP) {
      sinceGuess = 0;
      onfeatures(features(buffer));
    }
  }

  async function connect() {
    problem = '';
    busy = true;
    try {
      await connectOnce();
    } catch {
      problem = t('ai_microbit_failed');
    }
    busy = false;
  }

  function getSender() {
    let local: Storage | undefined;
    try {
      local = window.localStorage;
    } catch {
      local = undefined;
    }
    if (!sendSenderToCode(local, t('ai_microbit_sender'))) {
      problem = t('ai_use_in_code_failed');
      return;
    }
    const lang = /^\/[a-z]{2,3}(?=\/ai\/)/.exec(window.location.pathname)?.[0] ?? '';
    window.location.href = `${lang}/code/#ai`;
  }

  function record() {
    onfeatures(null);
    const go = () => {
      buffer = [];
      mode = 'recording';
    };
    // A move needs a moment to get ready; a sensor reading can be taken straight away.
    if (kind === 'sensors') return go();
    count = 3;
    mode = 'countdown';
    const tickDown = () => {
      count -= 1;
      if (count > 0) timers.push(setTimeout(tickDown, 700));
      else go();
    };
    timers.push(setTimeout(tickDown, 700));
  }

  function live() {
    buffer = [];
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
    listeners = [...listeners, reading];
  });
  onDestroy(() => {
    listeners = listeners.filter((l) => l !== reading);
    timers.forEach(clearTimeout);
  });
</script>

<div class="microbit" data-testid="ai-microbit-pad">
  {#if !usable}
    <p class="problem" role="alert">{t('ai_microbit_no_usb')}</p>
  {:else if !connected.on}
    <p>{t('ai_microbit_steps')}</p>
    <div class="buttons">
      <button type="button" class="secondary" onclick={getSender}>
        {t('ai_microbit_get_sender')}
      </button>
      <button type="button" class="secondary" onclick={connect} disabled={busy}>
        {t('ai_microbit_connect')}
      </button>
    </div>
  {:else}
    {#if latest}
      <dl class="readings" aria-live="off">
        {#if kind === 'sensors'}
          <div>
            <dt>{t('ai_sensors_light')}</dt>
            <dd>{latest[3]}</dd>
          </div>
          <div>
            <dt>{t('ai_sensors_temperature')}</dt>
            <dd>{latest[4]} °C</dd>
          </div>
          <div>
            <dt>{t('ai_sensors_loudness')}</dt>
            <dd>{latest[5]}</dd>
          </div>
          <div>
            <dt>{t('ai_sensors_magnet')}</dt>
            <dd>{Math.round(latest[6] / 1000)}</dd>
          </div>
          <div>
            <dt>{t('ai_sensors_buttons')}</dt>
            <dd>{latest[7] ? 'A' : ''} {latest[8] ? 'B' : ''}</dd>
          </div>
        {:else}
          <div>
            <dt>x</dt>
            <dd>{latest[0]}</dd>
          </div>
          <div>
            <dt>y</dt>
            <dd>{latest[1]}</dd>
          </div>
          <div>
            <dt>z</dt>
            <dd>{latest[2]}</dd>
          </div>
        {/if}
      </dl>
    {:else}
      <p class="muted">{t('ai_microbit_waiting')}</p>
    {/if}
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
        disabled={!latest || mode === 'countdown' || mode === 'recording'}
      >
        {kind === 'movement' ? t('ai_move_record') : t('ai_sensors_record')}
      </button>
      <button type="button" class="secondary" onclick={live} disabled={!latest || mode === 'live'}>
        {t('ai_move_live')}
      </button>
    </div>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</div>

<style>
  .microbit {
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
  .readings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0;
  }
  .readings div {
    display: grid;
  }
  dt {
    color: var(--color-muted);
  }
  dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .say {
    min-height: 1.5em;
    font-size: 1.25rem;
    font-weight: 600;
  }
  .muted {
    color: var(--color-muted);
  }
  .problem {
    font-weight: 600;
  }
</style>
