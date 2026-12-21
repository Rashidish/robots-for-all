<script lang="ts">
  // The lab's serial window (electronics lab EL-29): what the running program prints, from the
  // on-screen micro:bit (passed in by LabMicrobit) or a real micro:bit over USB. Text, a live
  // graph of up to 3 numbers per line, pause, clear and save as CSV on the phone. What it prints is
  // never sent anywhere; the last log stays on this phone for a hand-in (EL-31). With the use counts
  // on (IR-8b), a real board connected and its first readings each add one anonymous count.
  import { countAction } from '../impact/actions';
  import { countMicrobit } from '../impact/boards';
  import PanelHint from './PanelHint.svelte';
  import { onDestroy } from 'svelte';
  import { graphLines, serialCsv, type SerialLog } from '../lab/serial';

  interface Props {
    labels: Record<string, string>;
    log: SerialLog;
    paused: boolean;
    onpause: (paused: boolean) => void;
    onclear: () => void;
    /** Text printed by a real micro:bit over USB. */
    onchunk: (text: string) => void;
  }
  let { labels, log, paused, onpause, onclear, onchunk }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const W = 300;
  const H = 100;
  const graph = $derived(graphLines(log, W, H));
  const shown = $derived(log.lines.slice(-50));

  const usable = typeof navigator !== 'undefined' && 'usb' in navigator;
  interface Link {
    disconnect: () => Promise<void>;
  }
  let link: Link | null = null;
  let phase = $state<'off' | 'connecting' | 'on' | 'failed'>('off');

  async function connect() {
    phase = 'connecting';
    try {
      const { createUSBConnection } = await import('@microbit/microbit-connection/usb');
      const usb = createUSBConnection();
      let first = true;
      usb.addEventListener('serialdata', (e: { data: string }) => {
        // Impact reporting IR-8b: readings shown, once a connection.
        if (first) countAction('sensor_reading');
        first = false;
        onchunk(e.data);
      });
      await usb.connect();
      countAction('board_connect');
      countMicrobit('connect', usb);
      // The board register (EL-k1): only while its legal switch is on, never the person.
      void import('../lab/boards').then((b) => b.recordConnectedBoard(usb)).catch(() => undefined);
      link = usb;
      phase = 'on';
    } catch {
      phase = 'failed';
    }
  }
  async function disconnect() {
    await link?.disconnect().catch(() => undefined);
    link = null;
    phase = 'off';
  }
  onDestroy(() => void link?.disconnect().catch(() => undefined));

  function save() {
    const csv = serialCsv(log, { seconds: t('lab_serial_seconds'), line: t('lab_serial_line') });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'serial-log.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<section class="serial" aria-labelledby="lab-serial-title" data-guide="serial">
  <h3 id="lab-serial-title">{t('lab_serial_title')} <PanelHint at="serial" /></h3>
  <p class="muted">{t('lab_serial_about')}</p>
  {#if graph.lines.length}
    <svg
      viewBox={`-2 -2 ${String(W + 4)} ${String(H + 4)}`}
      role="img"
      aria-label={t('lab_serial_graph')
        .replace('{n}', String(graph.min))
        .replace('{m}', String(graph.max))}
    >
      <rect x="0" y="0" width={W} height={H} class="frame" />
      {#each graph.lines as points, i (i)}
        <polyline {points} class={`s${String(i)}`} />
      {/each}
    </svg>
  {/if}
  {#if shown.length}
    <pre role="log" aria-label={t('lab_serial_log')}>{shown.map((l) => l.text).join('\n')}</pre>
  {:else}
    <p>{t('lab_serial_empty')}</p>
  {/if}
  <div class="actions">
    <button type="button" aria-pressed={paused} onclick={() => onpause(!paused)}>
      {t(paused ? 'lab_serial_resume' : 'lab_serial_pause')}
    </button>
    <button type="button" disabled={!log.lines.length} onclick={onclear}>
      {t('lab_serial_clear')}
    </button>
    <button type="button" disabled={!log.lines.length} onclick={save}>
      {t('lab_serial_save')}
    </button>
  </div>
  {#if usable}
    <div class="actions">
      {#if phase === 'on'}
        <span>{t('lab_serial_usb_on')}</span>
        <button type="button" onclick={disconnect}>{t('lab_serial_usb_off')}</button>
      {:else}
        <button type="button" disabled={phase === 'connecting'} onclick={connect}>
          {t('lab_serial_usb')}
        </button>
      {/if}
    </div>
    {#if phase === 'failed'}
      <p class="problem" role="alert">{t('lab_serial_usb_failed')}</p>
    {/if}
  {/if}
</section>

<style>
  .serial {
    margin-top: var(--space-3);
  }

  h3 {
    margin: 0 0 var(--space-1);
    font-size: 1rem;
  }

  svg {
    display: block;
    width: 100%;
    max-width: 360px;
    height: auto;
  }

  .frame {
    fill: none;
    stroke: var(--color-border);
  }

  polyline {
    fill: none;
    stroke-width: 2;
  }

  /* Each line has its own colour and dash, so it doesn't rely on colour alone. */
  .s0 {
    stroke: var(--color-accent);
  }

  .s1 {
    stroke: var(--color-text);
    stroke-dasharray: 6 3;
  }

  .s2 {
    stroke: var(--color-error);
    stroke-dasharray: 2 3;
  }

  pre {
    max-height: 10rem;
    overflow: auto;
    margin: var(--space-2) 0;
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    font-size: 0.875rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  .problem {
    color: var(--color-error);
  }
</style>
