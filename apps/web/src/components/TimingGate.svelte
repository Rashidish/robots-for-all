<script lang="ts">
  // Competitions CPT-4e (spec CP-29, CP-30): connects the finish gate micro:bit by USB and passes
  // each time it prints to the judge app. Works in Chrome or Edge (WebUSB); elsewhere, and
  // whenever the gate misbehaves, the judge uses the stopwatch or types the time.
  import { onDestroy } from 'svelte';
  import { canUseGate, readTimes } from '../competitions/timing';

  interface Props {
    labels: Record<string, string>;
    /** The editor link that opens the timing program (both gates). */
    program?: string | undefined;
    ontime: (ms: number) => void;
  }
  let { labels, program, ontime }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const usable = canUseGate(typeof navigator === 'undefined' ? undefined : navigator);

  interface Link {
    disconnect(): Promise<void>;
  }
  let link: Link | null = null;
  let phase = $state<'off' | 'connecting' | 'on' | 'failed'>('off');
  let last = $state<number | null>(null);
  let kept = '';

  async function connect() {
    phase = 'connecting';
    try {
      const { createUSBConnection } = await import('@microbit/microbit-connection/usb');
      const usb = createUSBConnection();
      usb.addEventListener('serialdata', (e: { data: string }) => {
        const r = readTimes(kept, e.data);
        kept = r.rest;
        for (const ms of r.times) {
          last = ms;
          ontime(ms);
        }
      });
      await usb.connect();
      link = usb;
      phase = 'on';
      // The board register (EL-k2b): only while its legal switch is on, never the person.
      void import('../lab/boards').then((b) => b.recordConnectedBoard(usb)).catch(() => undefined);
    } catch {
      phase = 'failed';
    }
  }
  async function disconnect() {
    await link?.disconnect().catch(() => undefined);
    link = null;
    kept = '';
    phase = 'off';
  }
  onDestroy(() => void link?.disconnect().catch(() => undefined));
</script>

<details class="gate">
  <summary>{t('comp_gate_title')}</summary>
  <p class="muted">{t('comp_gate_about')}</p>
  {#if program}<p><a href={program}>{t('comp_gate_program')}</a></p>{/if}
  <p><a href="/electronics/timing-gate/">{t('comp_gate_setup')}</a></p>
  {#if !usable}
    <p class="muted">{t('comp_gate_no_usb')}</p>
  {:else if phase === 'on'}
    <p role="status">
      {t('comp_gate_on')}{#if last !== null}
        · {t('comp_gate_last')} {(last / 1000).toFixed(2)} s{/if}
    </p>
    <button type="button" onclick={disconnect}>{t('comp_gate_disconnect')}</button>
  {:else}
    <button type="button" onclick={connect} disabled={phase === 'connecting'}>
      {t('comp_gate_connect')}
    </button>
    {#if phase === 'failed'}<p role="alert" class="error">{t('comp_gate_failed')}</p>{/if}
  {/if}
</details>

<style>
  .gate {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
</style>
