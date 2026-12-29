<script lang="ts">
  import { countAction, countTool } from '../impact/actions';
  // The on-screen micro:bit (M3 spec step 4, ADR-0006): the micro:bit Foundation's MicroPython
  // simulator, built from source and served from our own site, in a same-origin iframe. It runs
  // the same MicroPython as a real micro:bit V2, for blocks and typed Python alike.
  // Around it we add what MakeCode shows: sensor controls, pin and motor state and NeoPixels.
  // Motors and the pen come from robot calls (ADR-0008, simulator patch 0005), never from pins.
  import {
    parseRobotCall,
    parseSayCall,
    SENSOR_NAMES,
    type SensorName
  } from '../../../../packages/robots/src/simulator';
  import { phraseAt, phraseKey } from '../../../../packages/robots/src/phrases';
  import RobotWorld from './RobotWorld.svelte';
  import DrivenMachine from './DrivenMachine.svelte';
  import SimSensors from './SimSensors.svelte';
  import type { Machine } from '../../../../packages/sim/src/tryit';
  import { GESTURES, type Sensor, sensorsFrom } from '../sim-sensors';
  import { loadSeasons, loadWorlds, type Pushes, specsById } from '../code/world-link';
  import { featureOn } from '../site';
  import { hidden } from '../withdrawn';
  import { worldReview } from '../../../../packages/sim/src/world';
  import { packetFrom, RADIO_OFF, type RadioState, radioFrom } from '../code/radio';
  import { isInput } from '../../../../packages/rerun/src/inputs';
  import { runVerdict, RUNS_AFTER_MS } from '../submit/run';
  import { describe, explainTraceback, type PyProblem } from '../code/pyerrors';
  import type { CheckEvent } from '../code/lesson-checks';
  import { BOARD_EVERY_MS } from '../live/code';
  import { untrack } from 'svelte';
  import { type BoardPart, boardPartsUsed, partNameKey, pinNumber } from '../code/board-use';

  // Worlds and courses from content/worlds, checked when the page is built (M4 spec FR-4).
  const worldFiles = import.meta.glob('../../../../content/worlds/*.json', {
    eager: true,
    import: 'default'
  });
  // Withdrawn worlds and seasons are left out of production (more content spec §2.4).
  const allWorlds = loadWorlds(worldFiles);
  const worldSpecs = specsById(worldFiles);
  // Production shows published worlds only, and none that are withdrawn (more content spec).
  const worlds = allWorlds.filter(
    (w) =>
      !hidden('world', w.id) &&
      (__RFA_SHOW_DRAFTS__ || worldReview(worldSpecs[w.id]).status === 'published')
  );
  // Seasons (FR-20): each with its badge, served from our own site.
  // Site settings can switch the Robot tab and the seasons off (back-office spec §6.7).
  const seasons = !featureOn('seasons')
    ? []
    : loadSeasons(
        import.meta.glob('../../../../content/seasons/*.json', { eager: true, import: 'default' }),
        import.meta.glob<string>('../../../../content/seasons/*.svg', {
          eager: true,
          query: '?url',
          import: 'default'
        }),
        // Checked against every world; a withdrawn course simply drops out of its group.
        allWorlds
      ).filter((e) => !hidden('season', e.season.id));

  interface Props {
    src: string;
    labels: Record<string, string>;
    /** The program to run, as MicroPython files; null if the blocks can't be used yet. */
    files: () => Record<string, string> | null;
    /** Checks before running (python-pathway PY-4): what stops the program, in words, or null. */
    check?: () => string | null;
    /** What happens on the micro:bit, for a lesson's checks (PY-5): a start, the run check, the world's end, what the display shows. */
    onevent?: (event: CheckEvent | { kind: 'start' }) => void;
    /** micro:bit 2 (sim-radio spec SR-1): no Robot view, and its own name. */
    second?: boolean;
    /** Each radio packet this micro:bit sends, for the editor to pass on (SR-3). */
    onradio?: (data: Uint8Array) => void;
    /** Run and Stop run both micro:bits together (SR-4): the editor starts or stops the other. */
    onrun?: () => void;
    /** The run check (submissions §3.1): true after 3 s without an error, false on an error. */
    onresult?: (ok: boolean) => void;
    onstop?: () => void;
    /** A Try it machine the motor turns (machines TI-16), from the lesson that opened the editor. */
    machine?: Machine | null;
    /** The display and pins P0–P2 while running, at most 4 times a second, for a live session (LS-6b). */
    onboard?: (display: string, pins: [number, number, number]) => void;
    /** Says a program's robot phrase out loud (VO-S); left out where voice is off for the person. */
    speak?: (words: string) => void;
    /** The MicroPython error a run stopped on, or null once it's gone, for Bona's tip in a Nugget (NG-13). */
    onproblem?: (problem: PyProblem | null) => void;
    /** The end of a robot world course, for the robot world panel's title (CE-8). */
    ongoal?: (done: boolean) => void;
    /**
     * Where the sound test, the moves, the sensors and the motor readout go: the editor's More
     * sheet (code editor redesign CE-9). Left out, they stay under the micro:bit.
     */
    extras?: HTMLElement | null;
    /** In the editor's robot world panel the panel has its own Run again (CE-8): no Run here. */
    tool?: boolean;
  }
  let {
    src,
    labels,
    files,
    check,
    onevent,
    second = false,
    onradio,
    onrun,
    onstop,
    onresult,
    machine = null,
    onboard,
    speak,
    onproblem,
    ongoal,
    extras = null,
    tool = false
  }: Props = $props();
  /** The robot's last phrase (VO-S), shown under the outputs and read to screen readers. */
  let says = $state('');
  /** Why Run did nothing: a mistake found before running. */
  let blocked = $state<string | null>(null);
  /** Run from a tap: checked first, then both micro:bits start (SR-4). False if a mistake stopped it. */
  function runTapped(): boolean {
    blocked = check?.() ?? null;
    if (blocked) return false;
    flash(true);
    onrun?.();
    return true;
  }
  /** Run from the editor's Run button (CE-5), as a tap on Run here. */
  export function run(): boolean {
    return runTapped();
  }

  /** Moves the controls into the editor's More sheet (CE-9); they come back if it goes. */
  function portal(node: HTMLElement, target: HTMLElement | null) {
    const home = node.parentNode;
    const next = node.nextSibling;
    const place = (to: HTMLElement | null) => {
      if (to) to.append(node);
      else if (home && node.parentNode !== home) home.insertBefore(node, next);
    };
    place(target);
    return {
      update: (to: HTMLElement | null) => place(to),
      destroy: () => node.remove()
    };
  }
  /** A MicroPython error, in friendly words (PY-4). */
  const traceback = $derived(explainTraceback(serial));
  const explained = $derived(traceback ? describe(traceback, t) : null);
  $effect(() => {
    const found = traceback;
    if (onproblem) untrack(() => onproblem(found));
  });
  let startedAt = 0;
  let reported = true;
  let resultTimer: ReturnType<typeof setTimeout> | undefined;
  function report(ok: boolean | null) {
    if (ok === null || reported) return;
    reported = true;
    clearTimeout(resultTimer);
    onresult?.(ok);
    onevent?.({ kind: 'runs', ok });
  }
  // micro:bit 2 has no Robot view.
  const robotOn = featureOn('robot_world') && !second;

  /**
   * The on-screen micro:bit (with its 600 KB WebAssembly) starts loading only when it comes near
   * the screen or the learner presses Run, so the editor is ready sooner on cheap phones. Once
   * loaded it asks for the program itself ("request_flash"), so nothing is lost by waiting.
   */
  // In the editor's robot world panel the simulator itself loads only on the first Run or when
  // the panel opens (code editor redesign CE-13), so its micro:bit loads straight away then.
  let wanted = $state(untrack(() => tool));
  const frameSrc = $derived(wanted ? src : undefined);
  /**
   * The on-screen micro:bit's page says "ready" once it can take a program. A Run before that (the
   * first Run loads it) is kept and sent then, with the sound the tap switched on.
   */
  let frameReady = false;
  let queued = false;
  function nearScreen(node: HTMLElement) {
    if (typeof IntersectionObserver === 'undefined') {
      wanted = true;
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          wanted = true;
          io.disconnect();
        }
      },
      { rootMargin: '100px' }
    );
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  /** micro:bit or Robot (M4 spec FR-1). The micro:bit keeps running behind the Robot view. */
  let view = $state<'microbit' | 'robot'>('microbit');
  let robotWorld: RobotWorld | undefined = $state();

  /** While the Robot view is open, the world answers the robot's sensors (spec §6.2). */
  function worldPush(p: Pushes) {
    if (view !== 'robot') return;
    if (p.sensors) post({ kind: 'robot_sensors', values: p.sensors });
    if (p.light !== undefined) post({ kind: 'set_value', id: 'lightLevel', value: p.light });
    if (p.shake) gesture('shake', true);
  }
  const t = (key: string) => labels[key] ?? key;

  let frame: HTMLIFrameElement;
  let sensors = $state<Sensor[]>([]);
  let running = $state(false);
  /** The board parts the running program uses (board care MB-4), and the one tapped. */
  let using = $state<BoardPart[]>([]);
  let shownPart = $state<BoardPart | null>(null);
  const partName = (part: BoardPart) => t(partNameKey(part)).replace('{n}', pinNumber(part) ?? '');
  let pins = $state<Record<number, number>>({});
  let pixels = $state<string[]>([]);
  let serial = $state('');
  let announce = $state('');

  // Radio (sim-radio spec SR-3, SR-5): this micro:bit's radio, and a short "📶" when a packet
  // arrives, so the learner sees it even when this micro:bit is off screen.
  let radio = $state<RadioState>(RADIO_OFF);
  let received = $state(false);
  let receivedTimer: ReturnType<typeof setTimeout> | undefined;
  export const radioState = (): RadioState => radio;
  /** A packet from the other micro:bit. */
  export function radioIn(data: Uint8Array): void {
    post({ kind: 'radio_input', data });
    received = true;
    announce = t('sim_radio_received');
    clearTimeout(receivedTimer);
    receivedTimer = setTimeout(() => (received = false), 1200);
  }

  /** Which pins last got an analog (PWM) value; their numbers are percentages. */
  let analog = $state<Record<number, boolean>>({});

  /** The robot's state from its robot calls: motor speeds (−100…100) and the pen. */
  let robot = $state({ left: 0, right: 0, usesRight: false, pen: null as boolean | null });

  /** Sensor answers pushed into the on-screen micro:bit; set here until the Robot tab exists. */
  let robotSensors = $state<Record<SensorName, number>>({
    line_left: 0,
    line_right: 0,
    whisker_left: 0,
    whisker_right: 0
  });
  const SENSOR_LABELS: Record<SensorName, string> = {
    line_left: 'sim_line_left',
    line_right: 'sim_line_right',
    whisker_left: 'sim_whisker_left',
    whisker_right: 'sim_whisker_right'
  };

  function motorState(speed: number): { dir: string; speed: number } {
    if (speed > 0) return { dir: t('block_motor_forward'), speed };
    if (speed < 0) return { dir: t('block_motor_reverse'), speed: -speed };
    return { dir: t('block_motor_stop'), speed: 0 };
  }

  const motorA = $derived(motorState(robot.left));
  const motorB = $derived(motorState(robot.right));
  const motor = $derived(motorA.dir);
  /** The right motor is shown once a program uses it. */
  const hasMotorB = $derived(robot.usesRight);

  function pushSensors() {
    post({ kind: 'robot_sensors', values: { ...robotSensors } });
  }

  function setRobotSensor(name: SensorName, on: boolean) {
    robotSensors = { ...robotSensors, [name]: on ? 1 : 0 };
    pushSensors();
  }

  function post(message: Record<string, unknown>) {
    frame?.contentWindow?.postMessage(message, window.location.origin);
  }

  let editorAudio: AudioContext | undefined;

  /**
   * Sends the current program to the simulator and (re)starts it. When called from a tap on
   * Run or Restart, also switches the sound on (patch 0004): we make the AudioContext here,
   * inside the tap, and hand it to the simulator.
   */
  export function flash(fromTap = false): void {
    says = '';
    wanted = true;
    const current = files();
    if (!current) return;
    // Impact reporting IR-8b: a run the learner asked for, and the simulator used today.
    if (fromTap) {
      countAction('program_run');
      countTool('simulator');
    }
    try {
      let context: AudioContext | undefined;
      if (fromTap) {
        editorAudio ??= new AudioContext({ sampleRate: 44100 });
        void editorAudio.resume();
        context = editorAudio;
      }
      const sim = frame?.contentWindow as unknown as {
        rfaStartAudio?: (context?: AudioContext) => void;
      } | null;
      sim?.rfaStartAudio?.(context);
    } catch {
      // No sound on this browser, or the simulator page isn't ready yet; it still runs.
    }
    if (fromTap) setTimeout(checkSound, 800);
    if (!frameReady) queued = true;
    const encoder = new TextEncoder();
    const filesystem = Object.fromEntries(
      Object.entries(current).map(([name, text]) => [name, encoder.encode(text)])
    );
    using = boardPartsUsed(current['main.py']);
    shownPart = null;
    pins = {};
    analog = {};
    robot = { left: 0, right: 0, usesRight: false, pen: null };
    pixels = [];
    serial = '';
    pushSensors();
    post({ kind: 'flash', filesystem });
    running = true;
    startedAt = Date.now();
    reported = false;
    clearTimeout(resultTimer);
    resultTimer = setTimeout(
      () => running && report(runVerdict(serial, Date.now() - startedAt)),
      RUNS_AFTER_MS
    );
    robotWorld?.start(current['main.py'] ?? '');
    onevent?.({ kind: 'start' });
    watchDisplay();
  }

  /** The 5 × 5 display as "#." rows joined by "/", read from the on-screen micro:bit's page. */
  function displayPicture(): string | null {
    try {
      const leds = frame?.contentDocument?.querySelectorAll<SVGElement>('#LEDsOn use');
      if (!leds || leds.length !== 25) return null;
      const rows: string[] = [];
      for (let y = 0; y < 5; y++) {
        let row = '';
        for (let x = 0; x < 5; x++) row += leds[x * 5 + y]?.style.display === 'inline' ? '#' : '.';
        rows.push(row);
      }
      return rows.join('/');
    } catch {
      return null;
    }
  }

  let displayTimer: ReturnType<typeof setInterval> | undefined;
  /** While running, tells a lesson's checks what the display shows each time it changes. */
  function watchDisplay() {
    clearInterval(displayTimer);
    if (!onevent && !onboard) return;
    // A picture counts once it stands still for four looks in a row (at least 0.3 s). A
    // scrolling number moves on every 0.15 s, so it never passes a check by chance.
    let seen = '';
    let same = 0;
    let sent = '';
    let shared = '';
    let sharedAt = 0;
    displayTimer = setInterval(() => {
      if (!running) return clearInterval(displayTimer);
      const picture = displayPicture() ?? '';
      if (onboard && picture) {
        // For a live session (LS-6b): every change, but no more than 4 times a second.
        const now = Date.now();
        const state: [number, number, number] = [pins[0] ?? 0, pins[1] ?? 0, pins[2] ?? 0];
        const key = `${picture}|${state.join(',')}`;
        if (key !== shared && now - sharedAt >= BOARD_EVERY_MS) {
          shared = key;
          sharedAt = now;
          onboard(picture, state);
        }
      }
      if (!onevent) return;
      same = picture === seen ? same + 1 : 1;
      seen = picture;
      if (picture && same >= 4 && picture !== sent) {
        sent = picture;
        onevent?.({ kind: 'display', picture });
      }
    }, 100);
  }

  // Sharing switched on while the program runs (LS-6b): start watching straight away.
  $effect(() => {
    if (onboard && running) untrack(watchDisplay);
  });

  /** Restarts with the latest code, but only once the learner has started the simulator. */
  export function update(): void {
    if (running) flash();
  }

  /** 'off' when the browser kept the on-screen micro:bit's sound switched off. */
  let sound = $state<'unknown' | 'on' | 'off'>('unknown');

  function checkSound() {
    try {
      const sim = frame?.contentWindow as unknown as { rfaAudioState?: () => string } | null;
      const state = sim?.rfaAudioState?.();
      if (state) sound = state === 'running' ? 'on' : 'off';
    } catch {
      // Simulator not ready; leave as it is.
    }
  }

  /**
   * Plays a short beep straight from this page and switches the micro:bit's sound on, so a
   * learner can tell "my speakers are off" apart from "the micro:bit is silent".
   */
  export function testSound(): void {
    try {
      editorAudio ??= new AudioContext({ sampleRate: 44100 });
      void editorAudio.resume();
      const beep = editorAudio.createOscillator();
      const volume = editorAudio.createGain();
      volume.gain.value = 0.2;
      beep.frequency.value = 880;
      beep.connect(volume).connect(editorAudio.destination);
      beep.start();
      beep.stop(editorAudio.currentTime + 0.25);
      const sim = frame?.contentWindow as unknown as {
        rfaStartAudio?: (context?: AudioContext) => void;
      } | null;
      sim?.rfaStartAudio?.(editorAudio);
      announce = t('sim_sound_tested');
    } catch {
      announce = t('sim_sound_unsupported');
    }
    setTimeout(checkSound, 500);
  }

  /** Shows the Robot view with this world, e.g. when a lesson opens its starter program. */
  export function showWorld(id: string): void {
    if (!robotOn || !worlds.some((w) => w.id === id)) return;
    view = 'robot';
    robotWorld?.select(id);
  }

  /** The maze the robot world shows, for a program given its map (NG-14). */
  export function mazeShown(): { size: number; seed: number } | null {
    return robotWorld?.mazeShown() ?? null;
  }

  /** The numbers on the posts the robot world shows, for a sorting program (NG-14). */
  export function postsShown(): number[] | null {
    return robotWorld?.postsShown() ?? null;
  }

  export function stop(): void {
    post({ kind: 'stop' });
    radio = RADIO_OFF;
    running = false;
    robotWorld?.stop();
  }

  let gestureTimer: ReturnType<typeof setTimeout> | undefined;

  /** A gesture for 600 ms; the learner's own are kept with the run (CPT-2b), the world's not. */
  function gesture(name: string, fromWorld = false) {
    if (!fromWorld) robotWorld?.input('gesture', name);
    clearTimeout(gestureTimer);
    post({ kind: 'set_value', id: 'gesture', value: name });
    announce = `${t('sim_gesture')}: ${t(GESTURES.find(([g]) => g === name)?.[1] ?? name)}`;
    gestureTimer = setTimeout(() => post({ kind: 'set_value', id: 'gesture', value: 'none' }), 600);
  }

  function setValue(id: string, value: number | string) {
    post({ kind: 'set_value', id, value });
    if (isInput(id, value)) robotWorld?.input(id, value);
    sensors = sensors.map((s) => (s.id === id ? ({ ...s, value } as Sensor) : s));
  }

  function onMessage(event: MessageEvent) {
    if (event.source !== frame?.contentWindow || event.origin !== window.location.origin) return;
    const data = event.data as Record<string, unknown>;
    const nextRadio = radioFrom(data);
    if (nextRadio) radio = nextRadio;
    const packet = packetFrom(data);
    if (packet) onradio?.(packet);
    switch (data['kind']) {
      case 'ready': {
        sensors = sensorsFrom(data['state']);
        frameReady = true;
        if (queued) {
          queued = false;
          flash();
          try {
            const sim = frame?.contentWindow as unknown as {
              rfaStartAudio?: (context?: AudioContext) => void;
            } | null;
            if (editorAudio) sim?.rfaStartAudio?.(editorAudio);
          } catch {
            // No sound on this browser; it still runs.
          }
        }
        break;
      }
      case 'request_flash':
        flash();
        break;
      case 'pin_output': {
        const pin = Number(data['pin']);
        const value = Number(data['value']);
        if ([0, 1, 2].includes(pin)) {
          analog = { ...analog, [pin]: Boolean(data['analog']) };
          pins = { ...pins, [pin]: data['analog'] ? Math.round(value / 10.23) : value };
          announce = `${t('sim_pin')} P${pin}: ${pins[pin]}`;
        }
        break;
      }
      case 'state_change': {
        // A button or touch pin pressed on the micro:bit picture, kept with the run (CPT-2b).
        const change = data['change'];
        if (typeof change !== 'object' || change === null) break;
        for (const [id, state] of Object.entries(change as Record<string, unknown>)) {
          const v = (state as { value?: unknown } | null)?.value;
          if (isInput(id, v) && (id.startsWith('button') || id.startsWith('pin'))) {
            robotWorld?.input(id, v as number);
          }
        }
        break;
      }
      case 'random_seed': {
        // The program started (CPT-2b): the robot world starts its clock and keeps the seed.
        const seed = data['seed'];
        if (typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32) {
          robotWorld?.programStarted(seed);
        }
        break;
      }
      case 'robot_call': {
        // A phrase (VO-S) moves nothing in the world and is never recorded for a competition.
        const phrase = phraseAt(parseSayCall(data) ?? -1);
        if (phrase) {
          says = t(phraseKey(phrase));
          announce = `${t('sim_robot_says')} ${says}`;
          speak?.(says);
          break;
        }
        const call = parseRobotCall(data);
        if (!call) break;
        robotWorld?.call(call);
        if (call.call === 'motor_left') robot.left = call.value;
        else if (call.call === 'motor_right')
          robot = { ...robot, right: call.value, usesRight: true };
        else if (call.call === 'stop') robot = { ...robot, left: 0, right: 0 };
        else robot.pen = call.value === 1;
        announce =
          call.call === 'pen'
            ? `${t('sim_pen')} ${t(robot.pen ? 'block_pen_down' : 'block_pen_up')}`
            : `${t(hasMotorB ? 'sim_motor_left' : 'sim_motor')} ${motorA.dir}` +
              (hasMotorB ? `, ${t('sim_motor_right')} ${motorB.dir}` : '');
        break;
      }
      case 'neopixel': {
        const bytes = (data['data'] as number[]) ?? [];
        // NeoPixels take green, red, blue for each light.
        const next: string[] = [];
        for (let i = 0; i + 2 < bytes.length; i += 3) {
          next.push(`rgb(${bytes[i + 1]}, ${bytes[i]}, ${bytes[i + 2]})`); // real colour: the NeoPixel's own
        }
        pixels = next.slice(0, 64);
        break;
      }
      case 'serial_output':
        serial = (serial + String(data['data'] ?? '')).slice(-2000);
        report(runVerdict(serial, 0) === false ? false : null);
        break;
      case 'internal_error':
        running = false;
        report(false);
        break;
    }
  }
</script>

<svelte:window onmessage={onMessage} />

<div class="simulator">
  {#if robotOn}
    <div class="views" role="group" aria-label={t('sim_title')} data-guide="sim-views">
      <button
        type="button"
        class="view"
        aria-pressed={view === 'microbit'}
        onclick={() => {
          view = 'microbit';
          pushSensors();
        }}
      >
        {t('sim_tab_microbit')}
      </button>
      <button
        type="button"
        class="view"
        aria-pressed={view === 'robot'}
        onclick={() => (view = 'robot')}
      >
        {t('sim_tab_robot')}
      </button>
    </div>
    <div class="robot-view" hidden={view !== 'robot'}>
      <RobotWorld
        bind:this={robotWorld}
        {worlds}
        {seasons}
        specs={worldSpecs}
        {labels}
        visible={view === 'robot'}
        push={worldPush}
        onfinish={(done, world) => {
          onevent?.({ kind: 'goal', done, world });
          ongoal?.(done);
        }}
      />
    </div>
  {/if}
  <iframe
    bind:this={frame}
    use:nearScreen
    src={frameSrc}
    title={second ? `${t('sim_title')} 2` : t('sim_title')}
    allow="autoplay"
    data-guide="sim-screen"
    class:behind={view === 'robot'}
  ></iframe>
  {#if received}
    <p class="received" aria-hidden="true">📶</p>
  {/if}
  {#if running && using.length}
    <div class="in-use" role="group" aria-label={t('board_use_title')} data-testid="sim-in-use">
      <span class="in-use-label">{t('board_use_title')}:</span>
      {#each using as part (part)}
        <button
          type="button"
          class="plain"
          aria-pressed={shownPart === part}
          onclick={() => (shownPart = shownPart === part ? null : part)}
        >
          {partName(part)}
        </button>
      {/each}
    </div>
    {#if shownPart}
      <p class="in-use-about" aria-live="polite" data-testid="sim-in-use-about">
        <strong>{partName(shownPart)}</strong>: {t(`${partNameKey(shownPart)}_about`)}
      </p>
    {/if}
  {/if}
  <div class="controls" data-guide="sim-run">
    {#if running}
      <button
        type="button"
        class="plain"
        onclick={() => {
          stop();
          onstop?.();
        }}
      >
        {t('sim_stop')}
      </button>
      <button type="button" class="plain" onclick={runTapped}>
        {t('sim_restart')}
      </button>
    {:else if !tool}
      <button type="button" class="secondary" onclick={runTapped}>
        {t('code_run')}
      </button>
    {/if}
  </div>

  <div class="extras" use:portal={extras}>
    <p class="sound">
      <button type="button" class="plain" onclick={testSound}>🔊 {t('sim_sound_test')}</button>
      {#if sound === 'off'}
        <span class="sound-off" role="status">{t('sim_sound_off')}</span>
      {/if}
    </p>

    <div class="gestures" role="group" aria-label={t('sim_gesture')} data-guide="sim-gestures">
      <button type="button" class="shake" onclick={() => gesture('shake')}>
        {t('gesture_shake')}
      </button>
      <select
        aria-label={t('sim_more_gestures')}
        onchange={(e) => {
          if (e.currentTarget.value) gesture(e.currentTarget.value);
          e.currentTarget.value = '';
        }}
      >
        <option value="">{t('sim_more_gestures')}</option>
        {#each GESTURES.slice(1) as [value, key] (value)}
          <option {value}>{t(key)}</option>
        {/each}
      </select>
    </div>

    <SimSensors {labels} {sensors} onset={setValue} />

    <details class="sensors robot-sensors" hidden={view === 'robot'}>
      <summary>{t('sim_robot_sensors')}</summary>
      {#each SENSOR_NAMES as name (name)}
        <label class="check">
          <input
            type="checkbox"
            checked={robotSensors[name] === 1}
            onchange={(e) => setRobotSensor(name, e.currentTarget.checked)}
          />
          <span>{t(SENSOR_LABELS[name])}</span>
        </label>
      {/each}
    </details>

    <div class="outputs readout-box" aria-label={t('sim_motor')} data-guide="sim-outputs">
      <p class="readout">
        <span class="tag">{hasMotorB ? t('sim_motor_left') : t('sim_motor')}</span>
        <strong class="motor" data-motor={motor}>{motor}</strong>
        {#if motorA.speed > 0 && motorA.speed < 100}<span class="speed">{motorA.speed}%</span>{/if}
        {#if hasMotorB}
          <span class="tag">{t('sim_motor_right')}</span>
          <strong class="motor-b">{motorB.dir}</strong>
          {#if motorB.speed > 0 && motorB.speed < 100}<span class="speed">
              {motorB.speed}%
            </span>{/if}
        {/if}
        <span class="pins">
          {#each [0, 1, 2] as pin (pin)}
            <span class="pin" class:on={(pins[pin] ?? 0) > 0}>P{pin} {pins[pin] ?? 0}</span>
          {/each}
        </span>
      </p>
    </div>
  </div>

  <div class="outputs" aria-label={t('sim_outputs')}>
    {#if machine}<DrivenMachine {labels} {machine} percent={robot.left} />{/if}
    {#if robot.pen !== null}
      <p>
        <span class="tag">{t('sim_pen')}</span>
        <strong class="pen">{t(robot.pen ? 'block_pen_down' : 'block_pen_up')}</strong>
      </p>
    {/if}
    {#if says}
      <p>
        <span class="tag">{t('sim_robot_says')}</span>
        <strong class="says">🔊 {says}</strong>
      </p>
    {/if}
    {#if pixels.length}
      <div class="pixels" role="img" aria-label={`${t('sim_neopixels')}: ${pixels.length}`}>
        {#each pixels as colour, i (i)}
          <svg viewBox="0 0 10 10" width="18" height="18" aria-hidden="true">
            <circle cx="5" cy="5" r="4.5" fill={colour} class="pixel-edge" stroke-width="0.5" />
          </svg>
        {/each}
      </div>
    {/if}
    {#if blocked}
      <p class="sim-problem" role="alert">{blocked}</p>
    {:else if explained}
      <p class="sim-problem" role="alert">{explained}</p>
    {/if}
    {#if serial}
      <pre class="serial" aria-label={t('sim_serial')}>{serial}</pre>
    {/if}
  </div>
  <p class="visually-hidden" aria-live="polite">{announce}</p>
</div>

<style>
  .simulator {
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .views {
    display: flex;
    gap: 0.25rem;
  }
  .view {
    flex: 1;
    min-height: 2.75rem;
    border: 1px solid var(--color-control);
    background: var(--color-surface);
    color: var(--color-text);
    border-radius: 4px;
    font: inherit;
  }
  .view[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-weight: 600;
  }
  /* The micro:bit keeps running behind the Robot view: moved off screen, not removed. */
  iframe.behind {
    position: absolute;
    left: -10000px;
    width: 1px;
    height: 1px;
  }
  iframe {
    inline-size: 100%;
    aspect-ratio: 1 / 0.8;
    max-block-size: 15rem;
    border: none;
    background: var(--color-surface);
  }
  .in-use {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
    margin: 0.25rem 0;
  }
  .in-use button {
    min-height: 2.75rem;
    border: 2px solid var(--color-gold);
  }
  .in-use button[aria-pressed='true'] {
    background: var(--color-gold);
    color: var(--color-on-gold);
  }
  .in-use-label {
    font-weight: 600;
  }
  .in-use-about {
    margin: 0.25rem 0;
  }
  .received {
    margin: -0.25rem 0 0;
    text-align: center;
    font-size: 1.5rem;
    line-height: 1;
  }
  .controls {
    display: flex;
    gap: 0.5rem;
    justify-content: center;
  }
  .controls button {
    min-block-size: 40px;
    padding-inline: 1rem;
    border-radius: 6px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
  }
  .plain {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
  }
  button:focus-visible,
  select:focus-visible,
  input:focus-visible,
  summary:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .sound {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }

  .sound .plain {
    min-block-size: 44px;
    padding-inline: 1rem;
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }

  .sound-off {
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .gestures {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: center;
  }
  .gestures button,
  .gestures select {
    min-block-size: 40px;
    border-radius: 6px;
    font: inherit;
    font-size: 0.875rem;
  }
  .shake {
    padding-inline: 1rem;
    border: none;
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-weight: 600;
    cursor: pointer;
  }
  .gestures select {
    border: 1px solid var(--color-control);
    background: var(--color-surface);
    padding-inline: 0.25rem;
  }
  .sensors summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.875rem;
    min-block-size: 32px;
  }
  .sensors label {
    display: grid;
    grid-template-columns: minmax(0, 7rem) minmax(0, 1fr) 4.5rem;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .sensors label.check {
    grid-template-columns: auto minmax(0, 1fr);
    min-height: 2.75rem; /* touch target */
  }
  .outputs p {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.5rem;
    align-items: center;
    margin: 0;
    font-size: 0.8rem;
  }
  .tag {
    color: var(--color-muted);
  }
  .pin {
    padding: 0 0.25rem;
    border: 1px solid var(--color-control);
    border-radius: 4px;
  }
  .pin.on {
    background: var(--color-accent);
    border-color: var(--color-accent);
    color: var(--color-on-accent);
  }
  .pixels {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-block-start: 0.25rem;
  }
  .sim-problem {
    margin: 0.5rem 0 0;
    color: var(--color-error);
    font-weight: 600;
  }
  .pixel-edge {
    stroke: var(--color-control);
  }
  .serial {
    max-block-size: 6rem;
    overflow: auto;
    margin: 0.25rem 0 0;
    padding: 0.25rem;
    background: var(--color-on-soft);
    color: var(--color-gold-tint);
    font-size: 0.75rem;
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
