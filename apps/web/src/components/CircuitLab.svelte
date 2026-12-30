<script lang="ts">
  // The electronics lab (electronics lab spec EL-1, EL-2, EL-5, EL-8): a breadboard on screen.
  // Tap a part in the tray, then a hole, to place it; Wire, then two holes, to join them; Choose,
  // then a part, to change, turn or remove it. The circuit is solved on every change and shows
  // what happens: LEDs glow (or burn out), motors spin, buzzers buzz, a short makes the battery
  // hot. Every change can be undone. Keyboard users place parts and wires by hole name, and the
  // list below the board says what's where for screen readers. The circuit stays on the phone.
  import { onMount, tick } from 'svelte';
  import {
    holeXY,
    boardHoles,
    BOARD,
    fits,
    placePart,
    RAILS,
    TRAY,
    turnPart,
    usedHoles,
    nextId,
    autoPlace,
    freeHoleOn
  } from '../lab/layout';
  import { isHole } from '../../../../packages/circuit/src/breadboard';
  import { type Circuit, circuitProblems, type Part } from '../../../../packages/circuit/src/model';
  import {
    DISTANCE,
    LED_VOLTS,
    type LedColour,
    type PartKind
  } from '../../../../packages/circuit/src/parts';
  import { connections, solve } from '../../../../packages/circuit/src/solve';
  import { voltsAt } from '../lab/meter';
  import { layoutDiagram } from '../lab/diagram';
  import CircuitDiagram from './CircuitDiagram.svelte';
  import LabBreakout from './LabBreakout.svelte';
  import { joinGrounds, joinLeg, layoutBreakout, pointOf } from '../lab/breakout';
  import { milliamps, statusOf, warnings } from '../lab/status';
  import { damageTopic } from '../lab/damage';
  import { sharersInUse } from '../lab/pin-facts';
  import { kitFor } from '../lab/library';
  import LabLibrary from './LabLibrary.svelte';
  import { LAB_VIEWS, saveView, startView, type LabView } from '../lab/view';
  import {
    EVERYTHING_KEY,
    labStage,
    LAB_STAGES,
    reach,
    readStage,
    STAGE_KEY,
    stageShows,
    trayAt
  } from '../lab/stage';
  import {
    browserSnapshots,
    memorySnapshots,
    type Snapshot,
    type SnapshotStore,
    svgPicture
  } from '../lab/snapshot';
  import { lastSerial } from '../lab/serial';
  import {
    clampZoom,
    distance,
    midpoint,
    pinchScroll,
    pinchZoom,
    type Point,
    ZOOM_MAX,
    ZOOM_MIN
  } from '../lab/pinch';
  import LabMicrobit from './LabMicrobit.svelte';
  import LabBoard from './LabBoard.svelte';
  import LabSheet from './LabSheet.svelte';
  import GuideHelp from './GuideHelp.svelte';
  import JuniorGuide from './JuniorGuide.svelte';
  import PhoneOnlyNote from './PhoneOnlyNote.svelte';
  import type { JuniorPageGuide } from '../junior/guide';
  import { browserSpeaker } from '../junior/one-voice';
  import { clipSpeaker } from '../voice/clip-speaker';
  import { canPlayOpus } from '../voice/opus';
  import { voiceOffForMe } from '../voice/module';
  import PanelHint, { setHints } from './PanelHint.svelte';
  import { onGuideAsk, type PageGuide } from '../../../../packages/ui/src/guide';
  import { type GuideVoice, type StepReader, stepReader } from '../guides/read-aloud';
  import type { Shop } from '../lab/wiring';
  import { deleteCircuit, loadCircuits, saveCircuit, type SavedCircuit } from '../lab/saved';
  import { featureOn } from '../site';
  import { labPrograms, type Outputs, pinInputs, programCode, withOutputs } from '../lab/program';
  import { type GoalCheck, goalMet, goalWords } from '../lab/goal';
  import { countAction } from '../impact/actions';
  import { type Guide, guidedStart, guideStep, itemBuilt, itemPoints } from '../lab/guide';

  interface Props {
    labels: Record<string, string>;
    /** The embedded lab's starting circuit (EL-b2); Start again goes back to it. */
    start?: Circuit | null;
    /** Where the circuit is kept on the phone: one place per lesson or topic, and one for the lab page. */
    storeKey?: string;
    /** Catalogue names and prices for Print wiring (EL-9), from the page. */
    shop?: Shop;
    /** The starting circuit's challenge (EL-10): checks the solver answers. */
    goal?: GoalCheck[] | null;
    /** Electronics topics on this site, for the library's links (EL-17). */
    topics?: string[];
    /** The page's Electronics topics: their parts come first in the library (EL-18). */
    kitTopics?: string[];
    /** The starting circuit's steps (EL-24): Build it step by step, with outlines. */
    guide?: Guide | null;
    /** The lesson's `lab_view` (EL-16): the lab stays in this view and the switch is hidden. */
    lockView?: LabView | null;
    /** The lab's how-to guides (guides spec GD-2), words filled in; none when Guides is off. */
    howTo?: PageGuide[];
    /** Words for the guide buttons (guide_* keys). */
    howToWords?: Record<string, string>;
    /** Start the first-time tour on this device (GD-3, switch guides_tour). */
    tour?: boolean;
    /** The lesson's `lab_stage` (GD-7): how much of the lab shows. Null outside lessons. */
    stage?: number | null;
    /** Show a ? on panels with a guide's hint (GD-5, switch guides_hints). */
    hints?: boolean;
    /** Anonymous counts of guides opened, finished and skipped (GD-12, switch guides_counts). */
    counts?: boolean;
    /** The lab's printable cheat sheet (guides GD-9), shown in Help. */
    printHref?: string | null;
    /** Read aloud for the guides' steps and hints (GD-6, VO-8); null when voice is off. */
    voice?: GuideVoice | null;
    /**
     * On a Junior lesson (guides GD-b3b): the picture guide (a finger and a ring, no words on
     * screen) in place of the worded Help; its words are read aloud and given to screen readers.
     */
    picture?: (JuniorPageGuide & { next: string; voice: GuideVoice | null }) | null;
  }
  let {
    labels,
    start = null,
    storeKey = 'rfa-lab-circuit',
    shop = {},
    goal = null,
    topics = [],
    kitTopics = [],
    guide = null,
    lockView = null,
    howTo = [],
    howToWords = {},
    tour = false,
    stage = null,
    hints = false,
    counts = false,
    printHref = null,
    voice = null,
    picture = null
  }: Props = $props();
  const kit = $derived(kitFor(start, kitTopics));
  const t = (key: string) => labels[key] ?? key;

  const OHMS = [10, 47, 100, 220, 330, 470, 1_000, 2_200, 4_700, 10_000, 47_000, 100_000];
  const VOLTS = [1.5, 3, 4.5, 6];
  const COLOURS = Object.keys(LED_VOLTS) as LedColour[];
  const HOLES = boardHoles();

  type Tool =
    | { kind: 'choose' }
    | { kind: 'place'; part: PartKind }
    | { kind: 'wire'; from: string | null }
    | { kind: 'meter'; red: string | null; black: string | null }
    | { kind: 'join'; from: number | null };

  const fresh = (): Circuit =>
    start ? (JSON.parse(JSON.stringify(start)) as Circuit) : { parts: [], wires: [] };
  let circuit = $state<Circuit>(fresh());
  let past = $state<Circuit[]>([]);
  let future = $state<Circuit[]>([]);
  let tool = $state<Tool>({ kind: 'choose' });
  let selected = $state<string | null>(null);
  let notice = $state('');
  let zoom = $state(ZOOM_MIN);
  /** Two-finger zoom and pan on the breadboard (EL-22): the touches on it, and the last pinch. */
  let boardWrap = $state<HTMLDivElement | null>(null);
  // Not shown on screen, so a plain Map: a reactive one would redraw on every finger move.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const touches = new Map<number, Point>();
  let pinch: { dist: number; zoom: number; mid: Point } | null = null;
  function fingers(): [Point, Point] | null {
    const [a, b] = [...touches.values()];
    return a && b ? [a, b] : null;
  }
  function inBox(p: Point): Point {
    const box = boardWrap?.getBoundingClientRect();
    return box ? { x: p.x - box.left, y: p.y - box.top } : p;
  }
  function touchDown(e: PointerEvent) {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const two = fingers();
    if (touches.size === 2 && two)
      pinch = { dist: distance(...two), zoom, mid: inBox(midpoint(...two)) };
  }
  function touchMove(e: PointerEvent) {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const two = fingers();
    if (!pinch || touches.size !== 2 || !two || !boardWrap) return;
    const next = pinchZoom(pinch.zoom, pinch.dist, distance(...two));
    const mid = inBox(midpoint(...two));
    const wrap = boardWrap;
    const before = zoom;
    zoom = next;
    const left = pinchScroll(wrap.scrollLeft, pinch.mid.x, mid.x, before, next);
    const top = pinchScroll(wrap.scrollTop, pinch.mid.y, mid.y, before, next);
    // The board is redrawn at its new width before the box scrolls to keep the spot in place.
    void tick().then(() => wrap.scrollTo(left, top));
    pinch = { ...pinch, mid };
  }
  function touchUp(e: PointerEvent) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
  }
  /**
   * Breakout, breadboard or circuit diagram (EL-3, EL-13 to EL-16): three views of the same
   * circuit; the learner's last choice is remembered on this phone.
   */
  let view = $state<LabView>('breakout');
  /** The breakout view's Show all pins (EL-13). */
  let allPins = $state(false);
  /** The switch's words for each view, also used when a lesson locks the view (EL-16). */
  const VIEW_NAMES: Record<LabView, string> = {
    breakout: 'lab_breakout',
    board: 'lab_board',
    diagram: 'lab_diagram'
  };
  function setView(next: LabView) {
    view = next;
    saveView(store(), next);
  }
  /** The meter (EL-6): probes for volts, and each part's current and voltage. Off at first. */
  let meter = $state(false);
  let keyHole = $state('');
  let keyFrom = $state('');
  let keyTo = $state('');

  /** My circuits (EL-9): saved on this phone, with the program each runs with; MOD-g4e switch. */
  const saving = featureOn('lab_saving');
  let saved = $state<SavedCircuit[]>([]);
  let saveName = $state('');
  let programId = $state('');
  // MB-5: what the chosen program keeps busy, so the breakout greys the pins it shares.
  const pinsBusy = $derived.by(() => {
    const chosen = programId
      ? labPrograms(store() ?? undefined).find((p) => p.id === programId)
      : undefined;
    return sharersInUse(chosen ? programCode(chosen.program) : null);
  });

  /**
   * Snapshots (EL-30): the three views as pictures with the circuit and the program, kept on
   * this phone. Taking one shows each view in turn for a moment, as the pictures are drawn
   * from what is on screen.
   */
  let root = $state<HTMLDivElement | null>(null);

  // The picture guide's words, read aloud when voice is on (GD-b3b, VO-8).
  let pictureReader: StepReader | null = null;
  // Voice switched off for the person on this phone (VO-11) keeps the guide silent.
  let pictureMuted = $state(false);
  if (picture?.voice)
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        pictureMuted = off;
      });
    } catch {
      // Storage blocked: nothing kept about the person, so the voice stays.
    }
  function pictureSay(text: string) {
    const v = picture?.voice;
    if (!v || !text || pictureMuted) return;
    try {
      pictureReader ??= stepReader(clipSpeaker(browserSpeaker(v.lang), v.phrases, canPlayOpus()));
      pictureReader.read(text, () => {});
    } catch {
      // No voice on this phone: the words still go to screen readers.
    }
  }
  // Show less at first (GD-7): the lesson's stage, else Show everything, else the highest stage
  // this device reached in a lesson. Read when the lab opens; stage 1 keeps one view.
  let everything = $state(false);
  let reached = $state<number | null>(null);
  const stageNow = $derived(labStage(stage, everything, reached));
  const shows = $derived(stageShows(stageNow));
  const tray = $derived(trayAt(TRAY, stageNow));
  const lock = $derived<LabView | null>(lockView ?? (shows.views ? null : 'breakout'));
  function readStages() {
    try {
      const local = window.localStorage;
      reached = readStage(local.getItem(STAGE_KEY));
      everything = local.getItem(EVERYTHING_KEY) === '1';
      if (stage !== null) local.setItem(STAGE_KEY, String(reach(reached, stage)));
    } catch {
      // storage blocked: the lab follows the lesson, or starts at stage 1
    }
  }
  function showEverything(on: boolean) {
    everything = on;
    try {
      if (on) window.localStorage.setItem(EVERYTHING_KEY, '1');
      else window.localStorage.removeItem(EVERYTHING_KEY);
    } catch {
      // storage blocked: it holds until the page closes
    }
    if (!stageShows(labStage(stage, on, reached)).views && lockView === null) setView('breakout');
  }
  // What the guides hear (GD-4): a part placed or a wire made, so a task ends once it's done.
  // The panels' ? hints (GD-5) read the guides through context, so LabMicrobit and LabSerial
  // need no extra props; Show me asks GuideHelp to start the task.
  let guideAsk = $state<{ id: string; n: number } | null>(null);
  setHints({
    get on() {
      return hints && howTo.length > 0;
    },
    get guides() {
      return howTo;
    },
    get stage() {
      return stageNow;
    },
    get words() {
      return howToWords;
    },
    get voice() {
      return voice;
    },
    show: (id) => (guideAsk = { id, n: (guideAsk?.n ?? 0) + 1 })
  });
  // The AI helper's Show me (guides GD-10): start the named task here, with the lab in view.
  onMount(() =>
    onGuideAsk(document, 'lab', (id) => {
      if (!howTo.some((g) => g.id === id)) return;
      root?.scrollIntoView({ block: 'start' });
      guideAsk = { id, n: (guideAsk?.n ?? 0) + 1 };
    })
  );
  let guideSignal = $state<{ kind: string; n: number } | null>(null);
  let guideCounts = { parts: -1, wires: -1, n: 0 };
  $effect(() => {
    const parts = circuit.parts.length;
    const wires = circuit.wires.length;
    const was = guideCounts;
    guideCounts = { parts, wires, n: was.n };
    if (was.parts < 0) return;
    if (wires > was.wires) guideSignal = { kind: 'wire', n: (guideCounts.n += 1) };
    else if (parts > was.parts) guideSignal = { kind: 'part', n: (guideCounts.n += 1) };
  });
  let snaps = $state<Snapshot[]>([]);
  let snapping = $state(false);
  let shelf: SnapshotStore | null = null;
  function snapshots(): SnapshotStore {
    return (shelf ??= typeof indexedDB === 'undefined' ? memorySnapshots() : browserSnapshots());
  }
  const VIEW_SVG: Record<LabView, string> = {
    breakout: '.breakout-wrap > svg',
    board: 'svg.board',
    diagram: '.diagram-wrap > svg'
  };
  async function takeSnapshot() {
    if (snapping || !root || !circuit.parts.length) return;
    snapping = true;
    notice = t('lab_snapshot_taking');
    const was = { view, selected, tool, joinedTo };
    selected = null;
    tool = { kind: 'choose' };
    joinedTo = null;
    try {
      const pictures: Partial<Record<LabView, string>> = {};
      for (const v of LAB_VIEWS) {
        view = v;
        await tick();
        const svg = root.querySelector<SVGSVGElement>(VIEW_SVG[v]);
        if (!svg) throw new Error(v);
        pictures[v] = await svgPicture(svg);
      }
      const chosen = hasMicrobit
        ? labPrograms(store() ?? undefined).find((p) => p.id === programId)
        : undefined;
      snaps = await snapshots().put({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        at: Date.now(),
        circuit: copy(circuit),
        program: chosen ? programCode(chosen.program) : null,
        serial: hasMicrobit ? lastSerial(store()) : null,
        pictures: pictures as Record<LabView, string>
      });
      notice = t('lab_snapshot_done');
    } catch {
      notice = t('lab_snapshot_failed');
    } finally {
      view = was.view;
      selected = was.selected;
      tool = was.tool;
      joinedTo = was.joinedTo;
      snapping = false;
    }
  }
  function openSnapshot(s: Snapshot) {
    change(copy(s.circuit));
    selected = null;
    tool = { kind: 'choose' };
    notice = t('lab_snapshot_opened');
  }
  /** Saves a snapshot's serial log as CSV on the phone (EL-i3c). */
  function saveSerial(csv: string) {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'serial-log.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const when = (at: number) =>
    new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  /** The pins the running micro:bit program set (EL-7), or null when no program runs. */
  let pinsOut = $state<Outputs | null>(null);
  const hasMicrobit = $derived(circuit.parts.some((p) => p.kind === 'microbit'));
  /** EL-28: how near the hand is to each distance sensor while it is being dragged (0 far, 1 near). */
  let hand = $state<Record<string, number>>({});
  let handDrag: { id: string; pointer: number } | null = null;
  let boardSvg = $state<SVGSVGElement>();
  const withHands = (c: Circuit): Circuit =>
    Object.keys(hand).length
      ? {
          ...c,
          parts: c.parts.map((p) =>
            p.id in hand ? { ...p, props: { ...p.props, level: hand[p.id] ?? 0 } } : p
          )
        }
      : c;
  const shown = $derived(
    withHands(pinsOut && hasMicrobit ? withOutputs(circuit, pinsOut) : circuit)
  );
  const result = $derived(solve(shown));
  const met = $derived(goal ? goalMet(shown, goal, result) : []);
  // Impact reporting IR-8b: the circuit working, each time every goal becomes met.
  let allMet = false;
  $effect(() => {
    const now = met.length > 0 && met.every(Boolean);
    if (now && !allMet) countAction('circuit_works');
    allMet = now;
  });
  // A lab Nugget's page (nuggets NG-i1) keeps its stars from this: each time the circuit meets its
  // goal, with how many wires it has and whether the lab warns about anything.
  $effect(() => {
    if (!(met.length > 0 && met.every(Boolean))) return;
    const detail = { works: true, wires: circuit.wires.length, tidy: warned.length === 0 };
    document.dispatchEvent(new CustomEvent('rfa-lab-works', { detail }));
  });
  /** The status bar (EL-23) and the lab's own warnings (EL-26). */
  const warned = $derived(warnings(circuit));
  const status = $derived(statusOf(circuit, result, past.length > 0));
  /** Board care BC-6: the first problem would damage a real board; the topic that says why. */
  const damage = $derived(status.first ? damageTopic(status.first.key, topics) : null);
  const used = $derived(usedHoles(circuit));
  const diagram = $derived(view === 'diagram' ? layoutDiagram(circuit, result) : null);
  const breakout = $derived(view === 'breakout' ? layoutBreakout(circuit, allPins) : null);
  /** The hole last tapped with Choose: every hole joined to it is highlighted (EL-14). */
  let joinedTo = $state<string | null>(null);
  const joined = $derived.by(() => {
    if (!joinedTo || view !== 'board') return null;
    const node = connections(circuit);
    const n = node(joinedTo);
    return HOLES.filter((h) => node(h.hole) === n).map((h) => h.hole);
  });
  // Volts at any hole: the voltage of its node, or null when nothing joins it to the circuit.
  const nodeVolts = $derived(voltsAt(circuit, result));
  const reading = $derived.by(() => {
    if (tool.kind !== 'meter' || !tool.red || !tool.black) return null;
    const a = nodeVolts(tool.red);
    const b = nodeVolts(tool.black);
    return a === null || b === null ? null : a - b;
  });
  const chosenPart = $derived(circuit.parts.find((p) => p.id === selected) ?? null);
  const chosenWire = $derived(circuit.wires.find((w) => w.id === selected) ?? null);
  const hint = $derived(
    tool.kind === 'place'
      ? t(tool.part === 'battery' ? 'lab_hint_battery' : 'lab_hint_place')
      : tool.kind === 'wire'
        ? t(tool.from ? 'lab_hint_wire_to' : 'lab_hint_wire_from')
        : tool.kind === 'meter'
          ? t(tool.red && !tool.black ? 'lab_hint_meter_black' : 'lab_hint_meter_red')
          : tool.kind === 'join'
            ? t(tool.from === null ? 'lab_hint_join_from' : 'lab_hint_join_to')
            : t(
                view === 'diagram'
                  ? 'lab_hint_diagram'
                  : view === 'breakout'
                    ? 'lab_hint_breakout'
                    : 'lab_hint_choose'
              )
  );

  function store(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  // Motors spin with SMIL (no inline styles under the site's CSP); not when motion is reduced.
  let still = $state(false);

  /** Print only the wiring sheet: the page is hidden while this class is on the body. */
  function printWiring(): void {
    document.body.classList.add('lab-printing');
    window.addEventListener('afterprint', () => document.body.classList.remove('lab-printing'), {
      once: true
    });
    window.print();
  }

  onMount(() => {
    still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    saved = loadCircuits(store() ?? undefined);
    readStages();
    view = startView(
      store(),
      lockView ?? (stageShows(labStage(stage, everything, reached)).views ? null : 'breakout')
    );
    void snapshots()
      .list()
      .then((l) => (snaps = l))
      .catch(() => undefined);
    try {
      const saved: unknown = JSON.parse(store()?.getItem(storeKey) ?? 'null');
      if (saved && circuitProblems(saved).length === 0) circuit = saved as Circuit;
    } catch {
      // A broken saved circuit is ignored: the lab starts afresh.
    }
  });

  const copy = (c: Circuit): Circuit => JSON.parse(JSON.stringify(c)) as Circuit;

  /** Every change goes through here, so it can be undone and is kept on the phone. */
  function change(next: Circuit) {
    if (circuitProblems(next).length) {
      notice = t('lab_no_room');
      return;
    }
    past = [...past.slice(-49), copy(circuit)];
    future = [];
    circuit = next;
    notice = '';
    try {
      store()?.setItem(storeKey, JSON.stringify(next));
    } catch {
      // Full or blocked storage: the circuit still works, it just isn't kept.
    }
  }

  function undo() {
    const last = past[past.length - 1];
    if (!last) return;
    future = [copy(circuit), ...future];
    past = past.slice(0, -1);
    circuit = last;
    selected = null;
    keep();
  }

  function redo() {
    const next = future[0];
    if (!next) return;
    past = [...past, copy(circuit)];
    future = future.slice(1);
    circuit = next;
    selected = null;
    keep();
  }

  function keep() {
    try {
      store()?.setItem(storeKey, JSON.stringify(circuit));
    } catch {
      // As above.
    }
  }

  /** Guided build (EL-24): on once the learner taps Build it step by step. */
  let guiding = $state(false);
  /** The step being built (0-based; the number of steps once all are built), or null. */
  const guideAt = $derived(guiding && guide && start ? guideStep(circuit, start, guide) : null);
  /** The current step's parts and wires not built yet: their outlines show on the board. */
  const outlines = $derived.by(() => {
    if (guideAt === null || !guide || !start) return [];
    const target = start;
    return (guide[guideAt] ?? [])
      .filter((id) => !itemBuilt(circuit, target, id))
      .map((id) => ({
        id,
        at: itemPoints(target, id).flatMap((point) => holeXY(point) ?? [])
      }));
  });
  function guideWords(id: string): string {
    const part = start?.parts.find((p) => p.id === id);
    const points = start ? itemPoints(start, id) : [];
    const where = part ? points.join(', ') : points.join(' → ');
    return `${part ? partName(part.kind) : t('lab_guide_wire')} (${where})`;
  }
  function startGuide() {
    if (!guide || !start) return;
    guiding = true;
    change(guidedStart(start, guide));
    selected = null;
    tool = { kind: 'choose' };
    // The outlines are drawn on the breadboard.
    if (lock === null) setView('board');
  }

  function clear() {
    guiding = false;
    change(fresh());
    selected = null;
    tool = { kind: 'choose' };
  }

  function tapHole(hole: string): boolean {
    if (tool.kind === 'place') {
      const part = placePart(tool.part, hole, circuit);
      if (!part || !fits(part, circuit)) {
        notice = t('lab_no_room');
        return false;
      }
      change({ ...copy(circuit), parts: [...copy(circuit).parts, part] });
      selected = part.id;
      tool = { kind: 'choose' };
      return true;
    }
    if (tool.kind === 'wire') {
      if (used.has(hole)) {
        notice = t('lab_no_room');
        return false;
      }
      if (!tool.from) {
        tool = { kind: 'wire', from: hole };
        notice = '';
        return true;
      }
      if (tool.from === hole) return false;
      const id = nextId('wire', circuit);
      change({
        ...copy(circuit),
        wires: [...copy(circuit).wires, { id, from: tool.from, to: hole }]
      });
      tool = { kind: 'wire', from: null };
      return true;
    }
    if (tool.kind === 'meter') {
      tool =
        tool.red && !tool.black
          ? { kind: 'meter', red: tool.red, black: hole }
          : { kind: 'meter', red: hole, black: null };
      return true;
    }
    const owner = used.get(hole);
    selected = owner ?? null;
    joinedTo = joinedTo === hole ? null : hole;
    return true;
  }

  /** From the diagram view (EL-c4): the part goes on the breadboard where it joins nothing. */
  function placeFromDiagram(kind: PartKind) {
    const part = autoPlace(kind, circuit);
    if (!part) {
      notice = t('lab_no_room');
      return;
    }
    change({ ...copy(circuit), parts: [...copy(circuit).parts, part] });
    selected = part.id;
    tool = { kind: 'choose' };
    notice = `${partName(kind)}: ${t('lab_holes')} ${Object.values(part.at).join(', ')}`;
  }

  /** Joining two lines of the diagram (EL-c4) adds a wire between free holes on their nodes. */
  function joinLines(node: number) {
    if (tool.kind !== 'join') return;
    if (tool.from === null || tool.from === node) {
      tool = { kind: 'join', from: tool.from === node ? null : node };
      return;
    }
    const nodeOf = connections(circuit);
    const from = freeHoleOn(tool.from, circuit, nodeOf);
    const to = freeHoleOn(node, circuit, nodeOf);
    if (!from || !to) {
      notice = t('lab_no_room');
      tool = { kind: 'join', from: null };
      return;
    }
    const id = nextId('wire', circuit);
    change({ ...copy(circuit), wires: [...copy(circuit).wires, { id, from, to }] });
    tool = { kind: 'join', from: null };
    notice = `${t('lab_wire_between')} ${from} ${t('lab_to')} ${to}`;
  }

  /** Tap a leg, then pick where it goes (EL-21): a wire between free holes on both nodes. */
  function joinFromBreakout(part: string, pin: string, point: string): boolean {
    const next = joinLeg(circuit, part, pin, point);
    if (!next) {
      notice = t('lab_no_room');
      return false;
    }
    change(next);
    const wire = next.wires.at(-1);
    if (wire) notice = `${t('lab_wire_between')} ${wire.from} ${t('lab_to')} ${wire.to}`;
    return true;
  }

  /** Add a resistor in between (EL-21): placed where it joins nothing, one leg to this leg. */
  function resistorBetween(part: string, pin: string): { part: string; pin: string } | null {
    const r = autoPlace('resistor', circuit);
    if (!r) {
      notice = t('lab_no_room');
      return null;
    }
    const withR = { ...copy(circuit), parts: [...copy(circuit).parts, r] };
    const next = joinLeg(withR, part, pin, pointOf(r, 'a'));
    if (!next) {
      notice = t('lab_no_room');
      return null;
    }
    change(next);
    notice = `${partName('resistor')}: ${t('lab_holes')} ${Object.values(r.at).join(', ')}`;
    return { part: r.id, pin: 'b' };
  }

  /** The status bar's Fix (EL-23). */
  function fix() {
    const first = status.first;
    if (!first) return;
    const part = circuit.parts.find((p) => p.id === first.part);
    if (first.fix === 'turn' && part) turn(part);
    else if (first.fix === 'grounds') grounds();
    else if (first.fix === 'undo') undo();
    else selected = first.part;
  }

  /** Connect all grounds (EL-22) in one tap. */
  function grounds() {
    const { next, key } = joinGrounds(circuit);
    if (next) change(next);
    notice = t(key);
  }

  function saveAs(event: SubmitEvent) {
    event.preventDefault();
    const next = saveCircuit(
      store() ?? undefined,
      saveName,
      circuit,
      hasMicrobit && programId ? programId : undefined,
      Date.now()
    );
    if (next) {
      saved = next;
      notice = `${t('lab_saved_as')} ${saveName.trim()}`;
    } else notice = t('lab_save_failed');
  }

  function open(c: SavedCircuit) {
    change(copy(c.circuit));
    if (c.program) programId = c.program;
    saveName = c.name;
    selected = null;
    tool = { kind: 'choose' };
    notice = `${t('lab_opened')} ${c.name}`;
  }

  const fmtVolts = (v: number) => `${v.toFixed(2)} V`;
  const fmtAmps = (a: number) => `${(a * 1000).toFixed(1)} mA`;

  function setProps(part: Part, props: Part['props']) {
    const next = copy(circuit);
    next.parts = next.parts.map((p) =>
      p.id === part.id ? { ...p, props: { ...p.props, ...props } } : p
    );
    change(next);
  }

  function turn(part: Part) {
    const next = copy(circuit);
    next.parts = next.parts.map((p) => (p.id === part.id ? turnPart(p) : p));
    change(next);
  }

  function remove(id: string) {
    const next = copy(circuit);
    next.parts = next.parts.filter((p) => p.id !== id);
    next.wires = next.wires.filter((w) => w.id !== id);
    change(next);
    selected = null;
  }

  function placeByName(event: SubmitEvent) {
    event.preventDefault();
    const hole = keyHole.trim();
    if (tool.kind !== 'place' || !isHole(hole) || !tapHole(hole))
      notice = notice || t('lab_bad_hole');
    else keyHole = '';
  }

  function wireByName(event: SubmitEvent) {
    event.preventDefault();
    const from = keyFrom.trim();
    const to = keyTo.trim();
    if (!isHole(from) || !isHole(to) || from === to || used.has(from) || used.has(to)) {
      notice = t('lab_bad_hole');
      return;
    }
    const id = nextId('wire', circuit);
    change({ ...copy(circuit), wires: [...copy(circuit).wires, { id, from, to }] });
    keyFrom = '';
    keyTo = '';
  }

  const legs = (p: Part) =>
    Object.values(p.at)
      .map((point) => holeXY(point))
      .filter((xy) => xy !== null);

  /** The hand in front of a distance sensor: its x on the board, from its level (0 far, 1 near). */
  const HAND_REACH = 70;
  const handX = (p: Part, x: number) => Math.max(6, x - 20 - (1 - nearOf(p)) * HAND_REACH);
  const nearOf = (p: Part) => hand[p.id] ?? p.props?.level ?? 0;
  /** How far away the hand is, in cm (as far as the sensor sees: 80 cm). */
  const handCm = (level: number) => Math.max(2, Math.round(DISTANCE.maxCm * (1 - level)));
  /** The board point under the pointer, in the board's own units. */
  function boardX(e: PointerEvent): number | null {
    const m = boardSvg?.getScreenCTM();
    if (!m) return null;
    return (e.clientX - m.e) / m.a;
  }
  function handDown(p: Part, e: PointerEvent) {
    e.stopPropagation();
    if (tool.kind !== 'choose') return;
    handDrag = { id: p.id, pointer: e.pointerId };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    hand = { ...hand, [p.id]: nearOf(p) };
  }
  function handMove(p: Part, sensorX: number, e: PointerEvent) {
    if (handDrag?.id !== p.id || handDrag.pointer !== e.pointerId) return;
    const x = boardX(e);
    if (x === null) return;
    const level = 1 - (sensorX - 20 - x) / HAND_REACH;
    hand = { ...hand, [p.id]: Math.round(Math.min(Math.max(level, 0), 1) * 20) / 20 };
  }
  /** Letting go keeps where the hand is, as one change (one Undo). */
  function handUp(p: Part) {
    if (handDrag?.id !== p.id) return;
    handDrag = null;
    const level = hand[p.id];
    hand = Object.fromEntries(Object.entries(hand).filter(([id]) => id !== p.id));
    if (level !== undefined && level !== (p.props?.level ?? 0)) setProps(p, { level });
  }

  /** What a part is doing, in words (for the list and screen readers). */
  function doing(p: Part): string {
    const s = result.parts[p.id];
    if (!s) return '';
    if (p.kind === 'led')
      return t(burnt(p.id) ? 'lab_burnt' : s.level > 0.05 ? 'lab_lit' : 'lab_dark');
    if (p.kind === 'motor')
      return t(s.level > 0 ? 'lab_spinning' : s.level < 0 ? 'lab_spinning_back' : 'lab_still');
    if (p.kind === 'buzzer') return t(s.level > 0 ? 'lab_buzzing' : 'lab_quiet');
    if (p.kind === 'microbit' && pinsOut) {
      const set = (['P0', 'P1', 'P2'] as const).filter((pin) => pinsOut?.[pin] !== undefined);
      return set
        .map((pin) => `${pin} ${t(pinsOut?.[pin] ? 'lab_pin_on' : 'lab_pin_off')}`)
        .join(', ');
    }
    if (p.kind === 'motor-driver')
      return t(s.level === 1 || s.level === -1 ? 'lab_driving' : 'lab_still');
    if (p.kind === 'distance')
      return s.level
        ? `${t('lab_hand_cm').replace('{n}', String(handCm(nearOf(p))))}, OUT ${s.volts.toFixed(1)} V`
        : t('lab_sensor_no_power');
    return '';
  }

  function describe(p: Part): string {
    const name = partName(p.kind);
    const extra =
      p.kind === 'battery'
        ? ` ${String(p.props?.volts ?? 3)} V`
        : p.kind === 'resistor'
          ? ` ${String(p.props?.ohms ?? 220)} Ω`
          : p.kind === 'led'
            ? ` (${t(`lab_colour_${p.props?.colour ?? 'red'}`)})`
            : '';
    const state = doing(p);
    return `${name}${extra}, ${t('lab_holes')} ${Object.values(p.at).join(', ')}${state ? `: ${state}` : ''}`;
  }

  /** A part's name (translation keys use _ where part kinds use -). */
  const partName = (kind: PartKind) => t(`lab_part_${kind.replace('-', '_')}`);

  const goalText = (g: GoalCheck) => {
    const w = goalWords(g);
    if (w.part) return `${partName(w.part as PartKind)}: ${t(w.key)} ${String(w.ma)} mA`;
    return w.count ? t(w.key).replace('{n}', String(w.count)) : t(w.key);
  };

  const burnt = (id: string) =>
    result.problems.some((q) => q.part === id && q.key === 'circuit_led_burnt');
  const hot = (id: string) =>
    result.problems.some((q) => q.part === id && q.key === 'circuit_battery_short');
  const LED_FILL: Record<LedColour, string> = {
    red: '#e53935', // real colour: the LED's
    yellow: '#fdd835', // real colour: the LED's
    green: '#43a047', // real colour: the LED's
    blue: '#1e88e5', // real colour: the LED's
    white: '#f5f5f5' // real colour: the LED's
  };
</script>

<div class="lab" bind:this={root} aria-busy={snapping}>
  <div class="controls">
    {#if picture}
      <div class="guides">
        <JuniorGuide
          guide={picture}
          root={root ?? undefined}
          onsay={pictureSay}
          nextLabel={picture.next}
        />
      </div>
    {:else if howTo.length || stage === null}
      <div class="guides">
        {#if stage === null && (everything || (reached ?? 1) < LAB_STAGES)}
          <button
            type="button"
            class="everything"
            aria-pressed={everything}
            onclick={() => showEverything(!everything)}
          >
            {t('lab_show_everything')}
          </button>
        {/if}
        {#if howTo.length}
          <GuideHelp
            tool="lab"
            guides={howTo}
            words={howToWords}
            {tour}
            {counts}
            stage={stageNow}
            scope={root ?? undefined}
            signal={guideSignal}
            ask={guideAsk}
            print={printHref}
            {voice}
          />
        {/if}
      </div>
    {/if}
    <div class="tray" role="toolbar" aria-label={t('lab_tray')} data-guide="tray">
      <button
        type="button"
        aria-pressed={tool.kind === 'choose'}
        onclick={() => (tool = { kind: 'choose' })}
      >
        {t('lab_choose')}
      </button>
      {#if lock !== 'breakout'}<button
          type="button"
          data-guide="wire"
          aria-pressed={tool.kind === 'wire' || tool.kind === 'join'}
          onclick={() => {
            // On the diagram, wiring joins two lines (EL-c4); the wire goes on the breadboard. The
            // breakout view joins legs by tapping them (EL-21); dragging wires is on the breadboard.
            if (view === 'breakout') setView('board');
            tool = view === 'diagram' ? { kind: 'join', from: null } : { kind: 'wire', from: null };
            selected = null;
            notice = '';
          }}
        >
          {t(view === 'diagram' ? 'lab_join' : 'lab_wire')}
        </button>{/if}
      {#if meter && shows.meter && (lock === null || lock === 'board')}
        <button
          type="button"
          aria-pressed={tool.kind === 'meter'}
          onclick={() => {
            tool = { kind: 'meter', red: null, black: null };
            setView('board');
            selected = null;
          }}
        >
          {t('lab_meter_probes')}
        </button>
      {/if}
      {#each tray as kind (kind)}
        <button
          type="button"
          aria-pressed={tool.kind === 'place' && tool.part === kind}
          onclick={() => {
            selected = null;
            if (view === 'diagram' || view === 'breakout') placeFromDiagram(kind);
            else tool = { kind: 'place', part: kind };
          }}
        >
          {partName(kind)}
        </button>
      {/each}
    </div>
    <PanelHint at="tray" />

    {#if shows.library}
      <LabLibrary {labels} {kit} {topics} {partName} onplace={placeFromDiagram} />
    {/if}

    <p class="hint" aria-live="polite">{notice || hint}</p>

    {#if guide?.length && start}
      <section class="guide" aria-labelledby="lab-guide-title">
        <h2 id="lab-guide-title">{t('lab_guide_title')}</h2>
        {#if guideAt === null}
          <p>{t('lab_guide_about')}</p>
          <button type="button" onclick={startGuide} data-guide="steps">
            {t('lab_guide_start')}
          </button>
        {:else}
          <div aria-live="polite">
            {#if guideAt >= guide.length}
              <p class="done">{t('lab_guide_done')}</p>
            {:else}
              <p>
                <strong>
                  {t('lab_guide_step')
                    .replace('{n}', String(guideAt + 1))
                    .replace('{m}', String(guide.length))}
                </strong>
                {t('lab_guide_outline')}
              </p>
              <ul>
                {#each guide[guideAt] ?? [] as id (id)}
                  <li class:met={start ? itemBuilt(circuit, start, id) : false}>
                    {guideWords(id)}
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
          <button type="button" onclick={() => (guiding = false)}>{t('lab_guide_stop')}</button>
        {/if}
      </section>
    {/if}

    <div
      class="status"
      data-guide="status"
      class:bad={status.first !== null}
      role="status"
      aria-label={t('lab_status')}
    >
      {#if status.first}
        {#if damage}
          <p class="damage" data-testid="lab-damage">
            <strong>{t('lab_damage')}</strong>
            <a href={`/electronics/${damage}/`}>{t('lab_damage_why')}</a>
          </p>
        {/if}
        <p>
          {t(status.first.key)}
          {#if status.count > 1}
            ({t('lab_status_more').replace('{n}', String(status.count - 1))})
          {/if}
        </p>
        {#if status.first.fix}
          <button type="button" onclick={fix}>{t(`lab_fix_${status.first.fix}`)}</button>
        {/if}
      {:else if circuit.parts.length}
        <p>{t('lab_status_ok')}</p>
      {/if}
      {#if status.amps !== null}
        <p class="amps">{t('lab_status_amps').replace('{n}', milliamps(status.amps))}</p>
      {/if}
    </div>

    {#if lockView}
      <p class="view-lock" data-guide="views">
        {t('lab_view_locked').replace('{n}', t(VIEW_NAMES[lockView]))}
      </p>
    {:else if shows.views}<div
        class="views"
        role="group"
        aria-label={t('lab_view')}
        data-guide="views"
      >
        <button
          type="button"
          aria-pressed={view === 'breakout'}
          onclick={() => {
            setView('breakout');
            tool = { kind: 'choose' };
          }}
        >
          {t('lab_breakout')}
        </button>
        <button
          type="button"
          aria-pressed={view === 'board'}
          onclick={() => {
            setView('board');
            if (tool.kind === 'join') tool = { kind: 'choose' };
          }}
        >
          {t('lab_board')}
        </button>
        <button
          type="button"
          aria-pressed={view === 'diagram'}
          onclick={() => {
            setView('diagram');
            tool = { kind: 'choose' };
          }}
        >
          {t('lab_diagram')}
        </button>
        <PanelHint at="views" />
      </div>{/if}

    <div class="actions">
      <button type="button" disabled={!past.length} onclick={undo}>{t('lab_undo')}</button>
      <button type="button" disabled={!future.length} onclick={redo}>{t('lab_redo')}</button>
      <button
        type="button"
        disabled={zoom >= ZOOM_MAX}
        onclick={() => (zoom = clampZoom(Math.floor(zoom * 2 + 1) / 2))}
      >
        {t('lab_zoom_in')}
      </button>
      <button
        type="button"
        disabled={zoom <= ZOOM_MIN}
        onclick={() => (zoom = clampZoom(Math.ceil(zoom * 2 - 1) / 2))}
      >
        {t('lab_zoom_out')}
      </button>
      {#if shows.meter}<button
          type="button"
          aria-pressed={meter}
          onclick={() => {
            meter = !meter;
            if (!meter && tool.kind === 'meter') tool = { kind: 'choose' };
          }}
        >
          {t('lab_meter')}
        </button>{/if}
      <button
        type="button"
        disabled={!circuit.parts.length && !circuit.wires.length}
        onclick={clear}
      >
        {t('lab_clear')}
      </button>
      <button type="button" disabled={!circuit.parts.length} onclick={printWiring}>
        {t('lab_print')}
      </button>
      {#if shows.snapshots}
        <button
          type="button"
          data-guide="snapshot"
          disabled={!circuit.parts.length || snapping}
          onclick={() => void takeSnapshot()}
        >
          {t('lab_snapshot')}
        </button>
      {/if}
    </div>
  </div>
  <PanelHint at="board" />

  {#if breakout}
    <div class="board-wrap breakout-wrap" data-guide="board">
      {#if breakout.hub?.kind === 'microbit'}
        <label class="all-pins">
          <input type="checkbox" bind:checked={allPins} />
          {t('lab_breakout_all_pins')}
        </label>
      {/if}
      <button type="button" class="grounds" onclick={grounds}>{t('lab_grounds')}</button>
      <LabBreakout
        {breakout}
        {circuit}
        {selected}
        {labels}
        {partName}
        label={t('lab_breakout')}
        onchoose={(id) => (selected = id)}
        onjoin={joinFromBreakout}
        onresistor={resistorBetween}
        busy={pinsBusy}
      />
    </div>
    {#if !circuit.parts.length}
      <p class="muted">{t('lab_empty')} <PanelHint show="add-part" /></p>
    {/if}
  {:else if diagram}
    <div class="board-wrap diagram-wrap" data-guide="board">
      <CircuitDiagram
        {diagram}
        {result}
        {selected}
        label={t('lab_diagram')}
        onchoose={(id) => (selected = id)}
        joinFrom={tool.kind === 'join' ? tool.from : null}
        onjoin={tool.kind === 'join' ? joinLines : null}
      />
    </div>
    {#if !circuit.parts.length}
      <p class="muted">{t('lab_empty')} <PanelHint show="add-part" /></p>
    {/if}
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="board-wrap pinch"
      data-guide="board"
      bind:this={boardWrap}
      onpointerdown={touchDown}
      onpointermove={touchMove}
      onpointerup={touchUp}
      onpointercancel={touchUp}
    >
      <svg
        bind:this={boardSvg}
        class="board"
        viewBox={`0 0 ${String(BOARD.width)} ${String(BOARD.height)}`}
        width={`${String(zoom * 100)}%`}
        role="img"
        aria-label={t('lab_board')}
      >
        <rect x="0" y="0" width={BOARD.width} height={BOARD.height} rx="8" class="plastic" />
        {#each RAILS as rail (rail.name)}
          <line
            x1={rail.x + (rail.name.endsWith('t') === rail.plus ? 9 : -9)}
            x2={rail.x + (rail.name.endsWith('t') === rail.plus ? 9 : -9)}
            y1="12"
            y2={BOARD.height - 12}
            class={rail.plus ? 'rail-plus' : 'rail-minus'}
          />
        {/each}
        {#each HOLES as h (h.hole)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g class="hole" onclick={() => tapHole(h.hole)}>
            <circle cx={h.x} cy={h.y} r="9" class="hit" />
            <rect
              x={h.x - 3}
              y={h.y - 3}
              width="6"
              height="6"
              class={tool.kind === 'wire' && tool.from === h.hole
                ? 'pin from'
                : joined?.includes(h.hole)
                  ? 'pin joined'
                  : 'pin'}
            />
          </g>
        {/each}

        {#each circuit.wires as w (w.id)}
          {@const a = holeXY(w.from)}
          {@const b = holeXY(w.to)}
          {#if a && b}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <g
              class="wire"
              class:chosen={selected === w.id}
              onclick={() => tool.kind === 'choose' && (selected = w.id)}
            >
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="wire-hit" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="wire-line" />
              <circle cx={a.x} cy={a.y} r="3.5" class="wire-end" />
              <circle cx={b.x} cy={b.y} r="3.5" class="wire-end" />
            </g>
          {/if}
        {/each}

        {#if tool.kind === 'meter'}
          {#each [tool.red, tool.black] as probe, k (k)}
            {@const xy = probe ? holeXY(probe) : null}
            {#if xy}
              <circle cx={xy.x} cy={xy.y} r="7" class={k === 0 ? 'probe red' : 'probe black'} />
            {/if}
          {/each}
        {/if}

        {#each circuit.parts as p (p.id)}
          {@const ls = legs(p)}
          {@const first = ls[0]}
          {@const last = ls[ls.length - 1]}
          {@const s = result.parts[p.id]}
          {#if first && last}
            {@const mx = (first.x + last.x) / 2}
            {@const my = (first.y + last.y) / 2}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <g
              class="part"
              class:chosen={selected === p.id}
              onclick={() => tool.kind === 'choose' && (selected = p.id)}
            >
              {#each ls as leg, k (k)}
                <line x1={mx} y1={my} x2={leg.x} y2={leg.y} class="leg" />
              {/each}
              {#if p.kind === 'battery'}
                <rect
                  x={mx - 14}
                  y={my - 7}
                  width="28"
                  height="14"
                  rx="3"
                  class={hot(p.id) ? 'battery hot' : 'battery'}
                />
                <rect x={mx - 14} y={my - 7} width="9" height="14" rx="2" class="battery-end" />
              {:else if p.kind === 'resistor'}
                <rect x={mx - 5} y={my - 16} width="10" height="32" rx="4" class="resistor" />
                <line x1={mx - 5} x2={mx + 5} y1={my - 6} y2={my - 6} class="band" />
                <line x1={mx - 5} x2={mx + 5} y1={my + 2} y2={my + 2} class="band" />
              {:else if p.kind === 'led'}
                {@const colour = p.props?.colour ?? 'red'}
                {#if burnt(p.id)}
                  <circle cx={mx + 10} cy={my} r="8" class="burnt" />
                  <path
                    d={`M${String(mx + 5)} ${String(my - 5)} l10 10 m0 -10 l-10 10`}
                    class="burnt-x"
                  />
                {:else}
                  {#if (s?.level ?? 0) > 0}
                    <circle
                      cx={mx + 10}
                      cy={my}
                      r="16"
                      fill={LED_FILL[colour]}
                      opacity={0.15 + 0.45 * (s?.level ?? 0)}
                    />
                  {/if}
                  <circle
                    cx={mx + 10}
                    cy={my}
                    r="8"
                    fill={LED_FILL[colour]}
                    class="led"
                    opacity={0.55 + 0.45 * (s?.level ?? 0)}
                  />
                {/if}
                <line x1={mx} y1={first.y} x2={mx + 10} y2={my} class="leg" />
              {:else if p.kind === 'switch' || p.kind === 'button'}
                <rect
                  x={mx - 8}
                  y={my - 12}
                  width="16"
                  height="24"
                  rx={p.kind === 'button' ? 8 : 3}
                  class="switch"
                />
                <circle cx={mx} cy={p.props?.on ? my + 5 : my - 5} r="4" class="knob" />
              {:else if p.kind === 'buzzer'}
                <circle cx={mx + 10} cy={my} r="10" class="buzzer" />
                {#if (s?.level ?? 0) > 0}
                  <path
                    d={`M${String(mx + 24)} ${String(my - 8)} q6 8 0 16 M${String(mx + 30)} ${String(my - 12)} q9 12 0 24`}
                    class="waves"
                  />
                {/if}
              {:else if p.kind === 'motor'}
                {@const speed = s?.level ?? 0}
                <circle cx={mx + 12} cy={my} r="12" class="motor" />
                <line x1={mx + 3} y1={my} x2={mx + 21} y2={my} class="blade">
                  {#if speed !== 0 && !still}
                    <animateTransform
                      attributeName="transform"
                      type="rotate"
                      from={`${speed > 0 ? 0 : 360} ${String(mx + 12)} ${String(my)}`}
                      to={`${speed > 0 ? 360 : 0} ${String(mx + 12)} ${String(my)}`}
                      dur={`${(0.25 / Math.abs(speed)).toFixed(2)}s`}
                      repeatCount="indefinite"
                    />
                  {/if}
                </line>
              {:else if p.kind === 'ldr'}
                <circle cx={mx + 8} cy={my} r="8" class="ldr" />
                <path
                  d={`M${String(mx + 3)} ${String(my - 3)} q2.5 3 5 0 t5 0 M${String(mx + 3)} ${String(my + 3)} q2.5 3 5 0 t5 0`}
                  class="ldr-line"
                />
              {:else if p.kind === 'microbit' || p.kind === 'motor-driver'}
                <!-- A board on a breakout: a narrow body over its own column, each pin named. -->
                <rect
                  x={first.x - 7}
                  y={first.y - 9}
                  width="14"
                  height={last.y - first.y + 18}
                  rx="3"
                  class={p.kind === 'microbit' ? 'chip microbit' : 'chip'}
                />
                {#each Object.entries(p.at) as [pin, point] (pin)}
                  {@const xy = holeXY(point)}
                  {#if xy}
                    <text x={xy.x + 10} y={xy.y + 3} class="pin-name">{pin}</text>
                  {/if}
                {/each}
              {:else if p.kind === 'distance'}
                <!-- A sensor module over its column, its two eyes looking left at the hand (EL-28). -->
                <rect
                  x={first.x - 7}
                  y={first.y - 9}
                  width="14"
                  height={last.y - first.y + 18}
                  rx="3"
                  class="chip sensor"
                />
                <circle cx={first.x - 9} cy={my - 7} r="5" class="eye" />
                <circle cx={first.x - 9} cy={my + 7} r="5" class="eye" />
                {#each Object.entries(p.at) as [pin, point] (pin)}
                  {@const xy = holeXY(point)}
                  {#if xy}
                    <text x={xy.x + 10} y={xy.y + 3} class="pin-name">{pin}</text>
                  {/if}
                {/each}
                {@const hx = handX(p, first.x)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <g
                  class="hand"
                  class:dragging={p.id in hand}
                  data-testid="lab-hand"
                  transform={`translate(${String(hx)} ${String(my)})`}
                  onpointerdown={(e) => handDown(p, e)}
                  onpointermove={(e) => handMove(p, first.x, e)}
                  onpointerup={() => handUp(p)}
                  onpointercancel={() => handUp(p)}
                >
                  <rect x="-14" y="-16" width="28" height="32" class="hand-hit" />
                  <rect x="-8" y="-9" width="12" height="18" rx="5" class="palm" />
                  {#each [-7, -2.5, 2, 6.5] as fy (fy)}
                    <line x1="4" y1={fy} x2="10" y2={fy} class="finger" />
                  {/each}
                  <line x1="-4" y1="-9" x2="1" y2="-14" class="finger" />
                </g>
              {:else if p.kind === 'potentiometer'}
                <circle cx={mx + 12} cy={my} r="11" class="pot" />
                <line
                  x1={mx + 12}
                  y1={my}
                  x2={mx + 12 + 9 * Math.cos(Math.PI * (0.75 + 1.5 * (p.props?.level ?? 0.5)))}
                  y2={my + 9 * Math.sin(Math.PI * (0.75 + 1.5 * (p.props?.level ?? 0.5)))}
                  class="blade"
                />
              {/if}
            </g>
          {/if}
        {/each}
        {#each outlines as o (o.id)}
          <g class="outline" aria-hidden="true">
            {#if o.at.length > 1}
              <polyline points={o.at.map((p) => `${String(p.x)},${String(p.y)}`).join(' ')} />
            {/if}
            {#each o.at as p, i (i)}
              <circle cx={p.x} cy={p.y} r="7" />
            {/each}
          </g>
        {/each}
      </svg>
    </div>
  {/if}

  {#if hasMicrobit}
    <LabMicrobit
      {labels}
      bind:chosen={programId}
      onoutputs={(o) => (pinsOut = o)}
      inputs={pinsOut ? pinInputs(circuit, result, pinsOut) : []}
      serial={shows.serial}
    />
    <LabBoard {labels} showDrafts={__RFA_SHOW_DRAFTS__} />
  {/if}

  {#if tool.kind === 'meter' && tool.red}
    <section class="panel" aria-live="polite" aria-labelledby="lab-meter-title">
      <h2 id="lab-meter-title">{t('lab_meter')}</h2>
      {#if tool.black}
        <p class="reading">
          {t('lab_meter_volts')}
          {tool.red}
          {t('lab_meter_and')}
          {tool.black}:
          <strong>{reading === null ? t('lab_meter_floating') : fmtVolts(reading)}</strong>
        </p>
      {:else}
        <p>{t('lab_hint_meter_black')}</p>
      {/if}
    </section>
  {/if}

  {#if chosenPart}
    <section class="panel" aria-label={partName(chosenPart.kind)}>
      <h2>{describe(chosenPart)}</h2>
      {#if meter && result.parts[chosenPart.id]}
        {@const st = result.parts[chosenPart.id]}
        <p class="reading">
          {t('lab_current')}: <strong>{fmtAmps(Math.abs(st?.amps ?? 0))}</strong> ·
          {t('lab_across')}: <strong>{fmtVolts(Math.abs(st?.volts ?? 0))}</strong>
        </p>
        {#if chosenPart.kind === 'resistor'}
          <p class="muted">
            {t('lab_ohms_law')}
            {fmtVolts(Math.abs(st?.volts ?? 0))} = {fmtAmps(Math.abs(st?.amps ?? 0))} × {chosenPart
              .props?.ohms ?? 220} Ω
          </p>
        {/if}
      {/if}
      {#if chosenPart.kind === 'battery'}
        <label>
          {t('lab_volts')}
          <select
            value={String(chosenPart.props?.volts ?? 3)}
            onchange={(e) => setProps(chosenPart, { volts: Number(e.currentTarget.value) })}
          >
            {#each VOLTS as v (v)}
              <option value={String(v)}>{v} V ({v / 1.5} {t('lab_cells')})</option>
            {/each}
          </select>
        </label>
      {:else if chosenPart.kind === 'resistor'}
        <label>
          {t('lab_ohms')}
          <select
            value={String(chosenPart.props?.ohms ?? 220)}
            onchange={(e) => setProps(chosenPart, { ohms: Number(e.currentTarget.value) })}
          >
            {#each OHMS as o (o)}
              <option value={String(o)}>{o} Ω</option>
            {/each}
          </select>
        </label>
      {:else if chosenPart.kind === 'led'}
        <label>
          {t('lab_colour')}
          <select
            value={chosenPart.props?.colour ?? 'red'}
            onchange={(e) => setProps(chosenPart, { colour: e.currentTarget.value as LedColour })}
          >
            {#each COLOURS as c (c)}
              <option value={c}>{t(`lab_colour_${c}`)}</option>
            {/each}
          </select>
        </label>
      {:else if chosenPart.kind === 'switch' || chosenPart.kind === 'button'}
        <label class="check">
          <input
            type="checkbox"
            checked={chosenPart.props?.on ?? false}
            onchange={(e) => setProps(chosenPart, { on: e.currentTarget.checked })}
          />
          {t(chosenPart.kind === 'switch' ? 'lab_switch_on' : 'lab_button_press')}
        </label>
      {:else if chosenPart.kind === 'ldr' || chosenPart.kind === 'potentiometer' || chosenPart.kind === 'distance'}
        <label>
          {t(
            chosenPart.kind === 'ldr'
              ? 'lab_light'
              : chosenPart.kind === 'distance'
                ? 'lab_hand_near'
                : 'lab_knob'
          )}
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={chosenPart.props?.level ?? 0.5}
            onchange={(e) => setProps(chosenPart, { level: Number(e.currentTarget.value) })}
          />
        </label>
      {/if}
      <div class="actions">
        {#if chosenPart.kind !== 'battery' && chosenPart.kind !== 'microbit' && chosenPart.kind !== 'motor-driver' && chosenPart.kind !== 'distance'}
          <button type="button" onclick={() => turn(chosenPart)}>{t('lab_turn')}</button>
        {/if}
        <button type="button" onclick={() => remove(chosenPart.id)}>{t('lab_remove')}</button>
      </div>
    </section>
  {:else if chosenWire}
    <section class="panel" aria-label={t('lab_wire')}>
      <h2>{t('lab_wire_between')} {chosenWire.from} {t('lab_to')} {chosenWire.to}</h2>
      <div class="actions">
        <button type="button" onclick={() => remove(chosenWire.id)}>{t('lab_remove')}</button>
      </div>
    </section>
  {/if}

  {#if goal?.length}
    <section class="panel" aria-live="polite" aria-labelledby="lab-goal-title">
      <h2 id="lab-goal-title">{t('lab_goal_title')}</h2>
      <ul class="goal">
        {#each goal as g, i (i)}
          <li class:met={met[i]}>
            <span aria-hidden="true">{met[i] ? '✓' : '○'}</span>
            {goalText(g)}
            <span class="muted">({met[i] ? t('lab_goal_met') : t('lab_goal_not_yet')})</span>
          </li>
        {/each}
      </ul>
      {#if met.length && met.every(Boolean)}
        <p class="done">{t('lab_goal_done')}</p>
      {/if}
    </section>
  {/if}

  <section class="panel" aria-live="polite" aria-labelledby="lab-problems">
    <h2 id="lab-problems">{t('lab_problems')}</h2>
    {#if result.problems.length || warned.length}
      <ul class="problems">
        {#each [...result.problems, ...warned] as q (`${q.key}:${q.part}`)}
          <li>
            {#if damageTopic(q.key, topics)}
              <strong class="damage">{t('lab_damage')}</strong>
            {/if}
            <span>{t(q.key)}</span>
            {#if past.length}
              <button type="button" onclick={undo}>{t('lab_undo')}</button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else if circuit.parts.length}
      <p>{t('lab_all_safe')}</p>
    {:else}
      <p>{t('lab_empty')}</p>
    {/if}
  </section>

  <section class="panel">
    <h2>{t('lab_list')}</h2>
    {#if circuit.parts.length || circuit.wires.length}
      <ul class="list">
        {#each circuit.parts as p (p.id)}
          <li>
            <button
              type="button"
              class="link"
              aria-pressed={selected === p.id}
              onclick={() => (selected = p.id)}
            >
              {describe(p)}
            </button>
          </li>
        {/each}
        {#each circuit.wires as w (w.id)}
          <li>
            <button
              type="button"
              class="link"
              aria-pressed={selected === w.id}
              onclick={() => (selected = w.id)}
            >
              {t('lab_wire_between')}
              {w.from}
              {t('lab_to')}
              {w.to}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p>{t('lab_empty')}</p>
    {/if}
  </section>

  <details class="panel">
    <summary>{t('lab_keyboard')}</summary>
    <p class="muted">{t('lab_keyboard_about')}</p>
    <form onsubmit={placeByName}>
      <label>
        {t('lab_hole')}
        <input bind:value={keyHole} autocomplete="off" spellcheck="false" size="5" />
      </label>
      <button type="submit" disabled={tool.kind !== 'place'}>{t('lab_place')}</button>
    </form>
    <form onsubmit={wireByName}>
      <label>
        {t('lab_from')}
        <input bind:value={keyFrom} autocomplete="off" spellcheck="false" size="5" />
      </label>
      <label>
        {t('lab_to_hole')}
        <input bind:value={keyTo} autocomplete="off" spellcheck="false" size="5" />
      </label>
      <button type="submit">{t('lab_add_wire')}</button>
    </form>
  </details>

  {#if saving}
    <section class="panel" aria-labelledby="lab-mine-title">
      <h2 id="lab-mine-title">{t('lab_mine')}</h2>
      <PhoneOnlyNote text={t('phone_only_text')} link={t('phone_only_link')} />
      <form class="keys" onsubmit={saveAs}>
        <label>
          {t('lab_save_name')}
          <input bind:value={saveName} maxlength="60" autocomplete="off" />
        </label>
        <button type="submit" disabled={!saveName.trim() || !circuit.parts.length}>
          {t('lab_save')}
        </button>
      </form>
      {#if saved.length}
        <ul class="list">
          {#each saved as c (c.id)}
            <li class="saved">
              <span>{c.name}</span>
              <button type="button" onclick={() => open(c)}>{t('lab_open_saved')}</button>
              <button
                type="button"
                aria-label={`${t('lab_remove')} ${c.name}`}
                onclick={() => (saved = deleteCircuit(store() ?? undefined, c.id))}
              >
                {t('lab_remove')}
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('lab_mine_none')}</p>
      {/if}
    </section>
  {/if}

  {#if shows.snapshots}<section
      class="panel"
      aria-labelledby="lab-snaps-title"
      data-guide="snapshots"
    >
      <h2 id="lab-snaps-title">{t('lab_snapshots')} <PanelHint at="snapshots" /></h2>
      {#if snaps.length}
        <ul class="list snaps">
          {#each snaps as s (s.id)}
            <li class="snap">
              <p>
                {when(s.at)} · {t(
                  s.program === null ? 'lab_snapshot_no_program' : 'lab_snapshot_program'
                )}
              </p>
              <div class="pics">
                {#each LAB_VIEWS as v (v)}
                  <a
                    href={s.pictures[v]}
                    download={`snapshot-${v}.png`}
                    aria-label={t('lab_snapshot_save').replace('{n}', t(VIEW_NAMES[v]))}
                  >
                    <img src={s.pictures[v]} alt={t(VIEW_NAMES[v])} />
                  </a>
                {/each}
              </div>
              {#if s.serial}
                <button type="button" onclick={() => s.serial && saveSerial(s.serial)}>
                  {t('lab_snapshot_serial')}
                </button>
              {/if}
              <button type="button" onclick={() => openSnapshot(s)}>
                {t('lab_snapshot_open')}
              </button>
              <button
                type="button"
                aria-label={`${t('lab_remove')} ${when(s.at)}`}
                onclick={() =>
                  void snapshots()
                    .remove(s.id)
                    .then((l) => (snaps = l))}
              >
                {t('lab_remove')}
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('lab_snapshots_none')}</p>
      {/if}
      <p class="muted">{t('lab_snapshots_note')}</p>
    </section>{/if}

  <p class="muted">{t('lab_saved_note')}</p>
  <p class="muted">{t('lab_real_safety')}</p>

  <LabSheet
    {circuit}
    {shop}
    {labels}
    title={saveName.trim() || t('lab_sheet_title')}
    {describe}
    {partName}
  />
</div>

<style>
  .snap .pics {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }
  .snap img {
    display: block;
    width: 100%;
    height: 5rem;
    object-fit: contain;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-bg);
  }
  .snap p {
    margin: 0;
  }
  .goal {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .goal li {
    padding: var(--space-1) 0;
  }

  .goal li.met {
    font-weight: 600;
  }

  .done {
    font-weight: 700;
    color: var(--color-accent);
  }

  .saved {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .saved span {
    flex: 1 1 8rem;
  }

  /* minmax(0, 1fr): with a phone's larger text, nothing in the lab may widen the page. */
  .lab {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .tray,
  .views,
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .guide {
    border: 2px dashed var(--color-accent);
    border-radius: var(--radius-card);
    padding: var(--space-2) var(--space-3);
  }

  .guide h2 {
    margin: 0 0 var(--space-1);
    font-size: 1.125rem;
  }

  .guide ul {
    margin: var(--space-1) 0 var(--space-2);
  }

  .guide li.met {
    text-decoration: line-through;
  }

  .outline {
    pointer-events: none;
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 2;
    stroke-dasharray: 4 3;
    opacity: 0.8;
  }

  .view-lock {
    margin: 0;
    font-size: var(--text-sm);
  }

  /* One row that scrolls sideways, so the board stays near the top on a phone. */
  .guides {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    justify-content: flex-end;
  }

  .tray {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: var(--space-1);
  }

  .tray button {
    flex: none;
  }

  button {
    min-height: var(--tap);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
  }

  button[aria-pressed='true'] {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  button:disabled {
    opacity: 0.5;
  }

  button.link {
    border: 0;
    background: none;
    color: var(--color-link);
    text-align: left;
    text-decoration: underline;
  }

  button.link[aria-pressed='true'] {
    color: var(--color-text);
    font-weight: 600;
  }

  .hint {
    margin: 0;
    font-weight: 600;
  }

  .status {
    border-left: 4px solid var(--color-accent);
    background: var(--color-surface-2);
    padding: 0.5rem 0.75rem;
    margin: 0.5rem 0;
    max-width: 40rem;
  }
  .status.bad {
    border-left-color: var(--color-error);
  }
  .status p {
    margin: 0 0 0.25rem;
  }
  .damage {
    color: var(--color-error);
  }
  .damage a {
    margin-inline-start: 0.5rem;
  }
  .status .amps {
    font-size: 0.875rem;
  }
  .grounds {
    display: block;
    margin: 0.25rem 0 0.5rem;
  }
  .board-wrap {
    overflow: auto;
    max-height: 75vh;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
  }

  .diagram-wrap {
    padding: var(--space-2);
  }

  .board {
    display: block;
    min-width: 100%;
    /* The site keeps pictures inside their box (base.css); the board is zoomed in its own. */
    max-width: none;
    height: auto;
    /* One finger scrolls the box; two fingers zoom the board, not the page (EL-22). */
    touch-action: pan-x pan-y;
  }

  .pinch {
    touch-action: pan-x pan-y;
  }

  /* Landscape on a phone (EL-22): the tools on the left, the board beside them on the right. */
  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    align-content: start;
  }

  @media (orientation: landscape) and (min-width: 600px) and (max-height: 600px) {
    .lab {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      align-items: start;
    }

    .lab > :global(*) {
      grid-column: 1 / -1;
    }

    .lab > .controls {
      grid-column: 1;
      grid-row: 1;
    }

    .lab > .board-wrap {
      grid-column: 2;
      grid-row: 1;
      max-height: calc(100vh - 2rem);
    }
  }

  .plastic {
    fill: #f4f4f0; /* real colour: plastic as on a real breadboard */
  }

  .rail-plus,
  .rail-minus {
    stroke-width: 2;
  }

  .rail-plus {
    stroke: var(--color-error);
  }

  .rail-minus {
    stroke: var(--color-accent);
  }

  .hole {
    cursor: pointer;
  }

  .hit {
    fill: transparent;
  }

  .pin {
    fill: #b0b0a8; /* real colour: pin as on a real breadboard */
  }

  .probe {
    fill: none;
    stroke-width: 3;
  }

  .probe.red {
    stroke: var(--color-error);
  }

  .probe.black {
    stroke: var(--color-text);
  }

  .reading {
    margin: 0 0 var(--space-2);
  }

  .pin.joined {
    fill: var(--color-gold);
    stroke: var(--color-on-soft);
    stroke-width: 1;
  }
  .pin.from {
    fill: var(--color-focus);
  }

  .wire-hit {
    stroke: transparent;
    stroke-width: 12;
  }

  .wire-line {
    stroke: var(--color-accent);
    stroke-width: 4;
    stroke-linecap: round;
  }

  .wire-end {
    fill: var(--color-accent);
  }

  .chosen .wire-line,
  .chosen .leg {
    stroke: var(--color-focus);
  }

  .leg {
    stroke: #8a8a8a; /* real colour: leg as on a real breadboard */
    stroke-width: 2;
  }

  .battery {
    fill: #333; /* real colour: battery as on a real breadboard */
  }

  .battery.hot {
    fill: var(--color-error);
  }

  .battery-end {
    fill: var(--color-error);
  }

  .resistor {
    fill: #d9c7a3; /* real colour: resistor as on a real breadboard */
    stroke: #8a7a5a; /* real colour: resistor as on a real breadboard */
  }

  .band {
    stroke: #6d4c41; /* real colour: band as on a real breadboard */
    stroke-width: 2;
  }

  .led,
  .burnt,
  .buzzer,
  .motor,
  .ldr,
  .pot,
  .switch {
    stroke: #555; /* real colour: switch as on a real breadboard */
    stroke-width: 1.5;
  }

  .burnt {
    fill: #777; /* real colour: burnt as on a real breadboard */
  }

  .burnt-x,
  .blade,
  .waves,
  .ldr-line {
    fill: none;
    stroke: #222; /* real colour: ldr-line as on a real breadboard */
    stroke-width: 2;
  }

  .waves {
    stroke: var(--color-accent);
  }

  .buzzer {
    fill: #333; /* real colour: buzzer as on a real breadboard */
  }

  .motor {
    fill: #cfd8dc; /* real colour: motor as on a real breadboard */
  }

  .ldr {
    fill: #fff3e0; /* real colour: ldr as on a real breadboard */
  }

  .ldr-line {
    stroke: #b71c1c; /* real colour: ldr-line as on a real breadboard */
    stroke-width: 1.2;
  }

  .pot {
    fill: #90a4ae; /* real colour: pot as on a real breadboard */
  }

  .chip {
    fill: #263238; /* real colour: chip as on a real breadboard */
  }

  .chip.sensor {
    fill: #1565c0; /* real colour: distance sensor module as on a real breadboard */
  }

  .eye {
    fill: #cfd8dc; /* real colour: the sensor's two round eyes */
    stroke: #546e7a; /* real colour: the eyes' rims */
  }

  .hand {
    cursor: grab;
    touch-action: none;
  }

  .hand.dragging {
    cursor: grabbing;
  }

  .hand-hit {
    fill: transparent;
  }

  .palm {
    fill: var(--color-gold);
  }

  .finger {
    stroke: var(--color-gold);
    stroke-width: 4;
    stroke-linecap: round;
  }

  .chip.microbit {
    fill: var(--color-accent);
  }

  .pin-name {
    fill: var(--color-text);
    font-size: 8px;
    pointer-events: none;
  }

  .switch {
    fill: #eceff1; /* real colour: switch as on a real breadboard */
  }

  .knob {
    fill: var(--color-accent);
  }

  .panel {
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    background: var(--color-surface);
  }

  .panel h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-base);
  }

  .panel label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }

  .problems,
  .list {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .problems li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-error);
    font-weight: 600;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  /* With a phone's larger text a box shrinks to fit rather than widening the page. */
  form > label {
    min-width: 0;
    max-width: 100%;
  }

  input:not([type]) {
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    min-height: var(--tap);
    padding: 0 var(--space-2);
    font: inherit;
  }
</style>
