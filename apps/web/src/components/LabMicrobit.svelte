<script lang="ts">
  // The micro:bit in the lab (electronics lab EL-7): choose a program saved in the code editor on
  // this phone and run it in the on-screen micro:bit (ADR-0006, the same simulator as the
  // editor). The pins it sets (P0, P1, P2) drive the circuit on the breadboard. The simulator
  // loads only when Run is pressed, so the lab stays light until then.
  import PanelHint from './PanelHint.svelte';
  import { onMount, tick } from 'svelte';
  import simulatorBuild from '../../simulator.json';
  import LabSerial from './LabSerial.svelte';
  import SimSensors from './SimSensors.svelte';
  import { type Sensor, sensorsFrom } from '../sim-sensors';
  import { addSerial, emptyLog, SERIAL_KEY, serialCsv } from '../lab/serial';
  import {
    editorProgram,
    labPrograms,
    openInEditor,
    type Outputs,
    type PinInput,
    pinLevel,
    pinName,
    PROGRAMS_KEY,
    programFiles
  } from '../lab/program';

  interface Props {
    labels: Record<string, string>;
    /** The pins the running program set, or null when it stops. */
    onoutputs: (outputs: Outputs | null) => void;
    /** What the circuit puts on the pins the program doesn't set (EL-c3b), for it to read. */
    inputs?: PinInput[];
    /** The chosen program's id (kept with a saved circuit, EL-9). */
    chosen?: string;
    /** The serial window shows from the lab's stage 3 (guides GD-7). */
    serial?: boolean;
  }
  let { labels, onoutputs, inputs = [], chosen = $bindable(''), serial = true }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  const src = `/simulator/${simulatorBuild.upstream}-${simulatorBuild.build}/simulator.html?color=%233454D1`;

  let programs = $state<ReturnType<typeof labPrograms>>([]);
  let running = $state(false);
  let wanted = $state(false);
  let problem = $state('');
  let outputs: Outputs = {};
  let frame: HTMLIFrameElement | undefined = $state();

  /** The micro:bit's own sensors to play with while it runs (EL-28): light, tilt and the rest. */
  let sensors = $state<Sensor[]>([]);
  let gestureTimer: ReturnType<typeof setTimeout> | undefined;
  function setSensor(id: string, value: number | string) {
    post({ kind: 'set_value', id, value });
    sensors = sensors.map((s) => (s.id === id ? ({ ...s, value } as Sensor) : s));
  }
  /** A gesture for 600 ms, like the code editor's. */
  function gesture(name: string) {
    clearTimeout(gestureTimer);
    post({ kind: 'set_value', id: 'gesture', value: name });
    gestureTimer = setTimeout(() => post({ kind: 'set_value', id: 'gesture', value: 'none' }), 600);
  }

  /** The serial window (EL-29): what the program prints, kept on this phone only. */
  let log = $state(emptyLog());
  let paused = $state(false);
  let started = 0;
  function onchunk(text: string) {
    if (paused) return;
    if (!started) started = performance.now();
    log = addSerial(log, text, (performance.now() - started) / 1000);
    try {
      store()?.setItem(
        SERIAL_KEY,
        serialCsv(log, { seconds: t('lab_serial_seconds'), line: t('lab_serial_line') })
      );
    } catch {
      // Storage full or blocked: the window still shows the log.
    }
  }
  function clearLog() {
    log = emptyLog();
    started = 0;
    try {
      store()?.removeItem(SERIAL_KEY);
    } catch {
      // As above.
    }
  }

  function store(): Storage | undefined {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }

  onMount(() => {
    programs = labPrograms(store());
    if (!programs.some((p) => p.id === chosen)) chosen = programs[0]?.id ?? '';
    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('keydown', onKey);
      onoutputs(null);
    };
  });

  /** The code panel (EL-27): the code editor under the circuit, with one large Start/Stop. */
  let codeOpen = $state(false);
  let starting = $state(false);
  let startButton: HTMLButtonElement | undefined = $state();

  /** The editor in the panel saves to this phone; the lab keeps its list in step. */
  function onStorage(event: StorageEvent) {
    if (event.key !== PROGRAMS_KEY) return;
    programs = labPrograms(store());
    const open = codeOpen ? editorProgram(store()) : null;
    if (open && !running) chosen = open;
  }

  async function openCode() {
    if (chosen) openInEditor(store(), chosen);
    codeOpen = true;
    window.addEventListener('keydown', onKey);
    await tick();
    startButton?.focus();
  }

  function closeCode() {
    codeOpen = false;
    window.removeEventListener('keydown', onKey);
    programs = labPrograms(store());
    const open = editorProgram(store());
    if (open && !running) chosen = open;
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') closeCode();
  }

  /** Start runs the program the editor has open; the editor saves 0.4 s after a change. */
  function startFromPanel() {
    if (running) {
      stop();
      return;
    }
    starting = true;
    setTimeout(() => {
      programs = labPrograms(store());
      chosen = editorProgram(store()) ?? chosen;
      starting = false;
      if (programs.some((p) => p.id === chosen)) run();
      else problem = t('lab_program_broken');
    }, 500);
  }

  function post(message: Record<string, unknown>) {
    frame?.contentWindow?.postMessage(message, window.location.origin);
  }

  /** Puts the circuit's voltage on each input pin, so read_digital and read_analog see it. */
  function sendInputs() {
    for (const q of inputs) post({ kind: 'pin_input', ...q });
  }

  // Whenever the circuit changes while a program runs (a button pressed, the light changed).
  $effect(() => {
    if (running) sendInputs();
  });

  function flash() {
    const program = programs.find((p) => p.id === chosen)?.program;
    const files = program ? programFiles(program) : null;
    if (!files) {
      problem = t('lab_program_broken');
      return;
    }
    problem = '';
    const encoder = new TextEncoder();
    outputs = {};
    onoutputs({});
    sendInputs();
    post({
      kind: 'flash',
      filesystem: Object.fromEntries(
        Object.entries(files).map(([name, text]) => [name, encoder.encode(text)])
      )
    });
    running = true;
  }

  function run() {
    // The simulator says when it has loaded ("ready"); the program goes to it then.
    if (!wanted) {
      wanted = true;
      running = true;
      return;
    }
    flash();
  }

  function stop() {
    post({ kind: 'stop' });
    running = false;
    outputs = {};
    onoutputs(null);
  }

  function onMessage(event: MessageEvent) {
    if (event.source !== frame?.contentWindow || event.origin !== window.location.origin) return;
    const data = event.data as Record<string, unknown>;
    if (data['kind'] === 'ready' || data['kind'] === 'request_flash') {
      if (data['kind'] === 'ready') sensors = sensorsFrom(data['state']);
      if (running) flash();
    } else if (data['kind'] === 'pin_output' && running) {
      const name = pinName(Number(data['pin']));
      if (!name) return;
      outputs = { ...outputs, [name]: pinLevel(Number(data['value']), Boolean(data['analog'])) };
      onoutputs(outputs);
    } else if (data['kind'] === 'serial_output' && running) {
      onchunk(String(data['data'] ?? ''));
    } else if (data['kind'] === 'internal_error') {
      running = false;
      onoutputs(null);
    }
  }
</script>

<section class="panel microbit" aria-labelledby="lab-program-title" data-guide="run">
  <h2 id="lab-program-title">{t('lab_program')} <PanelHint at="run" /></h2>
  {#if programs.length}
    <p>{t('lab_program_about')}</p>
    <label>
      {t('lab_program_choose')}
      <select bind:value={chosen} disabled={running}>
        {#each programs as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </label>
    <div class="actions">
      {#if running}
        <button type="button" onclick={stop}>{t('lab_program_stop')}</button>
      {:else}
        <button type="button" class="primary" onclick={run}>{t('lab_program_run')}</button>
      {/if}
    </div>
    {#if problem}
      <p class="problem" role="alert">{problem}</p>
    {/if}
  {:else}
    <p>{t('lab_program_none')}</p>
  {/if}
  <p class="code-links">
    <button type="button" onclick={openCode} aria-expanded={codeOpen}>{t('lab_code_open')}</button>
    <a href="/code/">{t('lab_program_editor')}</a>
  </p>
  {#if codeOpen}
    <div class="code-panel" role="region" aria-label={t('lab_code_title')}>
      <div class="code-bar">
        <button
          bind:this={startButton}
          type="button"
          class={running ? 'start stop' : 'start primary'}
          disabled={starting}
          onclick={startFromPanel}
        >
          {running ? t('lab_code_stop') : t('lab_code_start')}
        </button>
        <button type="button" class="close" onclick={closeCode}>{t('lab_code_close')}</button>
      </div>
      <iframe class="editor" src="/code/lab/" title={t('lab_code_title')}></iframe>
    </div>
  {/if}
  {#if wanted}
    <iframe bind:this={frame} {src} title={t('lab_part_microbit')} allow="autoplay"></iframe>
    {#if running && sensors.length}
      <p class="sensors-about">{t('lab_sensors_about')}</p>
      <SimSensors {labels} {sensors} onset={setSensor} ongesture={gesture} tilt open />
    {/if}
  {/if}
  {#if serial}
    <LabSerial {labels} {log} {paused} onpause={(p) => (paused = p)} onclear={clearLog} {onchunk} />
  {/if}
</section>

<style>
  iframe:not(.editor) {
    display: block;
    width: 100%;
    max-width: 280px;
    aspect-ratio: 1 / 0.8;
    border: 0;
    margin-top: var(--space-2, 0.5rem);
  }

  .problem {
    color: var(--color-error);
  }
  .code-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2, 0.5rem) var(--space-4, 1rem);
  }
  /* The code panel slides up over the bottom of the page, the circuit still in sight above it. */
  .code-panel {
    position: fixed;
    inset-inline: 0;
    bottom: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    block-size: 62dvh;
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
    border-radius: 12px 12px 0 0;
    box-shadow: 0 -4px 16px color-mix(in srgb, var(--color-on-soft) 15%, transparent);
    animation: slide-up 0.2s ease-out;
  }
  .code-bar {
    display: flex;
    gap: var(--space-2, 0.5rem);
    padding: var(--space-2, 0.5rem);
  }
  .code-bar button {
    min-block-size: 3rem;
    padding-inline: var(--space-4, 1rem);
    border-radius: 12px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .code-bar .start {
    flex: 1;
    font-size: 1.125rem;
    border: none;
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .code-bar .start:hover {
    background: var(--color-link);
  }
  .code-bar .start.stop {
    background: var(--color-text);
    color: var(--color-bg);
  }
  .code-bar .close {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
  }
  .editor {
    flex: 1;
    inline-size: 100%;
    border: 0;
    border-top: 1px solid var(--color-border);
  }
  @keyframes slide-up {
    from {
      transform: translateY(100%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .code-panel {
      animation: none;
    }
  }
  .sensors-about {
    margin-block: var(--space-2, 0.5rem) 0;
    font-size: 0.875rem;
  }
</style>
