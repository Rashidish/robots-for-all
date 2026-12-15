<script lang="ts">
  // The micro:bit in the lab (electronics lab EL-7): choose a program saved in the code editor on
  // this phone and run it in the on-screen micro:bit (ADR-0006, the same simulator as the
  // editor). The pins it sets (P0, P1, P2) drive the circuit on the breadboard. The simulator
  // loads only when Run is pressed, so the lab stays light until then.
  import { onMount } from 'svelte';
  import simulatorBuild from '../../simulator.json';
  import LabSerial from './LabSerial.svelte';
  import SimSensors from './SimSensors.svelte';
  import { type Sensor, sensorsFrom } from '../sim-sensors';
  import { addSerial, emptyLog, SERIAL_KEY, serialCsv } from '../lab/serial';
  import {
    labPrograms,
    type Outputs,
    type PinInput,
    pinLevel,
    pinName,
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
  }
  let { labels, onoutputs, inputs = [], chosen = $bindable('') }: Props = $props();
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
    return () => {
      window.removeEventListener('message', onMessage);
      onoutputs(null);
    };
  });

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

<section class="panel microbit" aria-labelledby="lab-program-title">
  <h2 id="lab-program-title">{t('lab_program')}</h2>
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
  <p><a href="/code/">{t('lab_program_editor')}</a></p>
  {#if wanted}
    <iframe bind:this={frame} {src} title={t('lab_part_microbit')} allow="autoplay"></iframe>
    {#if running && sensors.length}
      <p class="sensors-about">{t('lab_sensors_about')}</p>
      <SimSensors {labels} {sensors} onset={setSensor} ongesture={gesture} tilt open />
    {/if}
  {/if}
  <LabSerial {labels} {log} {paused} onpause={(p) => (paused = p)} onclear={clearLog} {onchunk} />
</section>

<style>
  iframe {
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
  .sensors-about {
    margin-block: var(--space-2, 0.5rem) 0;
    font-size: 0.875rem;
  }
</style>
