<script lang="ts">
  // The block editor (M3 spec FR-1–FR-12), laid out like MakeCode for micro:bit (spec §5).
  // Blocks are stored as Blockly workspace JSON for editing, and turned into our program JSON
  // for Python, the .hex file and (step 4) the virtual micro:bit.
  import { BONA, entrance } from '../character/bona';
  import {
    complete,
    type Edit,
    indent,
    KEYS,
    lineCount,
    suggest,
    typeKey,
    unindent,
    wordAt
  } from '../code/keys';
  import type { Machine } from '../../../../packages/sim/src/tryit';
  import { checkPython, describe, type PyProblem } from '../code/pyerrors';
  import {
    checkKey,
    decodeChecks,
    encodeChecks,
    passes,
    type CheckEvent,
    type LessonCheck
  } from '../code/lesson-checks';
  import { countForLearner, timeForLearner } from '../nuggets/account';
  import { goalsOf } from '../nuggets/sync';
  import {
    addRun as addNuggetRun,
    blockCount,
    goalsReached,
    pythonLines,
    readNuggetParam,
    readResults,
    recordRun as recordNuggetRun,
    starsOf,
    type NuggetLink,
    type NuggetResult
  } from '../nuggets/progress';
  import { readTimes, recordTime, timeWords } from '../nuggets/replay';
  import { markBoardDone, readBoardDone, withGiven } from '../nuggets/board';
  import { onMount, tick } from 'svelte';
  import type { ToolHelp } from '../guides/page';
  import * as Blockly from 'blockly/core';
  import * as BlocklyEnglish from 'blockly/msg/en';
  import {
    BLOCK_DEFINITIONS,
    NEW_PROGRAM,
    ProgramError,
    EXTENSIONS,
    allToolboxBlocks,
    toolbox,
    type Extension,
    filesFor,
    fromBlockly,
    parseProgram,
    toBlockly,
    toPython,
    variableBlocks,
    type Program
  } from '../../../../packages/blocks/src/index';
  import {
    AI_ON_MICROBIT,
    parseAiModel,
    type AiProgramModel
  } from '../../../../packages/blocks/src/ai';
  import { senderProgram, takeForCode, starterProgram } from '../ai/to-code';
  import { BOARD_PROFILES, DEFAULT_PROFILE, modulesFor } from '../code/robot';
  import { boardFiles } from '../code/board-files';
  import type { ControllerProfile } from '../lab/controllers';
  import type Simulator from './Simulator.svelte';
  import Sheet from './Sheet.svelte';
  import PhoneOnlyNote from './PhoneOnlyNote.svelte';
  import { editorIcon } from '../code/icons';
  import {
    chipsFrom,
    focusedContents,
    lessonFocus,
    missionGoals,
    nextRunState,
    resultTitle,
    SEND_STEPS,
    sendErrorKey,
    showAllContents,
    swipeCloses,
    type Focus,
    type RunState,
    type SendStep
  } from '../code/tool';
  import {
    addBlock,
    duplicate as duplicateBlock,
    menuFor,
    moveDown,
    moveUp,
    realBlock,
    remove as removeBlock
  } from '../code/tap';
  import BoardSetup from './BoardSetup.svelte';
  import { delivers } from '../code/radio';
  import { CHANNEL, joinTabs } from '../code/radio-tabs';
  import { featureOn } from '../site';
  import { countAction } from '../impact/actions';
  import { countBoard, countMicrobit } from '../impact/boards';
  import simulatorBuild from '../../simulator.json';
  import '../code/toolbox.css';
  import { addVersion, writeDraft } from '../submit/versions';
  import { blockWords, phoneVoice } from '../code/say';
  import { FILE_EXTENSION, fileName, fromFile, toFile } from '../code/files';
  import { CODE_CHANNEL, STUDIO_HELLO_MS } from '../live/code';
  import {
    listPrograms,
    loadStore,
    newId,
    saveStore,
    type ProgramStore,
    type PythonStage,
    type SavedProgram
  } from '../code/storage';

  interface Props {
    labels: Record<string, string>;
    /** The simulator's How do I…? guides (guides GD-d1); null where Help isn't offered. */
    simHelp?: ToolHelp | null;
    /** The code editor's How do I…? guides (guides GD-d2); null where Help isn't offered. */
    codeHelp?: ToolHelp | null;
    /** The page's own help (its intro, the Nuggets link, the video guide), shown under Help (CE-1). */
    helpExtra?: HTMLElement | null;
    /** Inside the electronics lab's code panel (EL-27): no Back button, the lab has its own. */
    inLab?: boolean;
  }
  let {
    labels,
    simHelp = null,
    codeHelp = null,
    helpExtra = null,
    inLab = false
  }: Props = $props();
  let editorRoot: HTMLDivElement | undefined = $state();
  let simArea: HTMLDivElement | undefined = $state();
  // Help loads after the editor (GD-d1): a static import would put the guide engine, and the
  // voice code it shares with every page's Read aloud, in the editor's chunk.
  let GuideHelp = $state<typeof import('./GuideHelp.svelte').default | null>(null);
  // It loads when More opens (Help is there, CE-9) or with the simulator (its tour waits for the
  // first tap on it), not while the editor starts.
  $effect(() => {
    if (!moreOpen && !simReady) return;
    if ((simHelp?.howTo.length || codeHelp?.howTo.length) && !GuideHelp)
      void import('./GuideHelp.svelte').then((m) => (GuideHelp = m.default));
  });
  const t = (key: string) => labels[key] ?? key;

  let host: HTMLDivElement;
  let dialog: HTMLDialogElement;
  let fileInput: HTMLInputElement;
  let workspace: Blockly.WorkspaceSvg | undefined;

  let tab = $state<'blocks' | 'python'>('blocks');
  // The Junior tab in the same language as this page (/zu/code/ → /zu/junior/). Its home, not the
  // picture blocks: Junior items are linked from the Junior tab only (junior-tab JT-2).
  const juniorHref = `${typeof location === 'undefined' ? '' : (/^\/[a-z]{2,3}(?=\/code\/)/.exec(location.pathname)?.[0] ?? '')}/junior/`;
  /** 'python' once the learner chooses to type Python instead of using blocks. */
  let mode = $state<'blocks' | 'python'>('blocks');
  /**
   * The Python pathway stage of the lesson this program came from (PY-2), or 0: 1 Read shows the
   * Python beside the blocks; 2 Edit types Python with the blocks kept as a picture of where it
   * started; 3 Write and 4 Build are Python only.
   */
  let stage = $state<0 | PythonStage>(0);
  /** The lesson's checks in the simulator (PY-5), and those this run has passed. */
  let checks = $state<LessonCheck[]>([]);
  let ticked = $state<string[]>([]);
  const allTicked = $derived(
    checks.length > 0 && checks.every((c) => ticked.includes(checkKey(c)))
  );
  /**
   * The Nugget this program was opened from (nuggets NG-a), and what this phone has reached: each
   * run that reaches its world's end is recorded against the Nugget's three goals (NG-3).
   */
  let nugget = $state<NuggetLink | null>(null);
  let nuggetResult = $state<NuggetResult | null>(null);
  const nuggetGoals = $derived(nugget && nuggetResult ? goalsReached(nuggetResult, nugget) : null);
  /** The MicroPython error the last run stopped on (PY-4), for Bona's tip (NG-13). */
  let runProblem = $state<PyProblem | null>(null);
  let shownWorld = $state('');
  /** Timed mode (NG-16): when the clock started, the last time and the best on this phone. */
  let clockStart = $state<number | null>(null);
  let clockTime = $state<number | null>(null);
  let clockBest = $state<number | null>(null);
  /** Mpho did this Nugget on a real board, by this phone's say (NG-14, NG-15; a bonus, NG-5). */
  let boardDone = $state(false);
  function startClock() {
    clockStart = Date.now();
    clockTime = null;
  }
  function timeSaid(ms: number): string {
    const w = timeWords(ms);
    return w.minutes > 0
      ? t('code_nugget_minutes').replace('{m}', String(w.minutes)).replace('{s}', w.seconds)
      : t('code_nugget_seconds').replace('{s}', w.seconds);
  }
  function onCheckEvent(event: CheckEvent | { kind: 'start' }) {
    if (event.kind === 'start') {
      ticked = [];
      return;
    }
    const passed = passes(checks, event).map(checkKey);
    if (passed.some((k) => !ticked.includes(k))) ticked = [...new Set([...ticked, ...passed])];
    if (nugget && event.kind === 'goal') noteNuggetRun(event.world ?? shownWorld, event.done);
  }
  /** A run reached its world's end: on the Nugget's world every check counts, elsewhere the goal. */
  function noteNuggetRun(world: string, done: boolean) {
    if (!nugget || !world) return;
    const own = world === nugget.world;
    const works = own ? checks.every((c) => ticked.includes(checkKey(c))) : done;
    const run = { world, works, size: programSize() };
    const link = nugget;
    nuggetResult = recordNuggetRun(storage() ?? null, link.id, run, link);
    // A signed-in learner's tries go to their account too (NG-d1).
    void countForLearner(
      link.id,
      (prev) => addNuggetRun(prev, run, link),
      (r) => goalsOf(r, link.world, link.maps)
    );
    // The clock stops once the program works on the Nugget's own map (NG-16).
    if (own && works && clockStart !== null) {
      clockTime = Date.now() - clockStart;
      clockStart = null;
      clockBest = recordTime(storage() ?? null, nugget.id, clockTime);
      // A signed-in learner's best this week goes to the class board too (NG-e3b1).
      void timeForLearner(nugget.id, clockTime);
    }
  }
  /** Blocks in the program, or lines of typed Python (the short goal, NG-3). */
  function programSize(): number {
    if (mode === 'python') return pythonLines(typed);
    const p = currentProgram();
    return p ? blockCount(p.handlers) : Number.MAX_SAFE_INTEGER;
  }
  function tryNuggetMap(id: string) {
    shownWorld = id;
    showWorldSoon(id);
  }
  const checkLabel = (c: LessonCheck) =>
    c.check === 'number'
      ? t('code_check_number').replace('{n}', c.min === c.max ? String(c.min) : `${c.min}–${c.max}`)
      : t(`code_check_${c.check}`);
  const STAGE_NAMES = { 1: 'read', 2: 'edit', 3: 'write', 4: 'build' } as const;
  let typed = $state('');
  let sim: Simulator | undefined = $state();
  /**
   * The simulator (the on-screen micro:bit and the robot world) loads on the first Run, or the
   * first time the robot world panel opens (code editor redesign CE-8, CE-13), not with the page.
   * A link that opens a robot world keeps the world until it has loaded.
   */
  let SimComp = $state<typeof import('./Simulator.svelte').default | null>(null);
  const simReady = $derived(SimComp !== null);
  let simLoad: Promise<void> | null = null;
  let pendingWorld: string | null = null;
  function ensureSim(): Promise<void> {
    simLoad ??= import('./Simulator.svelte')
      .then(async (m) => {
        SimComp = m.default;
        await tick();
        if (pendingWorld) sim?.showWorld(pendingWorld);
        pendingWorld = null;
      })
      .catch(() => {
        simLoad = null;
        status = t('code_failed');
      });
    return simLoad;
  }
  /** Shows a robot world now, or as soon as the simulator has loaded. */
  function showWorldSoon(id: string) {
    if (sim) sim.showWorld(id);
    else pendingWorld = id;
  }

  /** Where the simulator's sound test, moves, sensors and motor readout go in More (CE-9). */
  let extrasHost: HTMLDivElement | undefined = $state();
  let extrasHost2: HTMLDivElement | undefined = $state();
  // A guide's step can point at a control in a sheet (CE-9): see reveal(). These two are handed to
  // GuideHelp so their code loads only with the editor, not with every tool's Help (CE-R1).
  /** Sends a step's control the reveal event; when a sheet opened, waits for it to finish sliding. */
  async function revealForGuide(el: HTMLElement) {
    if (!el.dispatchEvent(new CustomEvent('rfa-guide-reveal', { bubbles: true, cancelable: true })))
      await new Promise((resolve) => setTimeout(resolve, 320));
  }
  /** Puts a guide's scrim, ring and bubble on the page itself, and takes them away after. */
  function guideOnBody(node: HTMLElement) {
    document.body.append(node);
    return { destroy: () => node.remove() };
  }
  $effect(() => {
    const root = editorRoot;
    if (!root) return;
    root.addEventListener('rfa-guide-reveal', reveal);
    return () => root.removeEventListener('rfa-guide-reveal', reveal);
  });
  // The sheets (CE-8, CE-9): the robot world panel, More, and Build together.
  let panelOpen = $state(false);
  let moreOpen = $state(false);
  let togetherOpen = $state(false);
  /** How the last run went, for the robot world panel's title. */
  let runState = $state<RunState>('idle');
  /** The gold Run (CE-5): opens the robot world panel and runs, loading the simulator first. */
  async function runProgram() {
    panelOpen = true;
    sendOpen = false;
    closeDrawer();
    closeBlockMenu();
    bona = null;
    await ensureSim();
    if (!sim) return;
    // Run starts both micro:bits with the program as it is now, so a restart still waiting from
    // a change just before (scheduleSimulator) would only start them again a moment later and
    // lose what the learner did in between (a button pressed, a radio message sent).
    clearTimeout(simTimer);
    runState = sim.run() ? 'running' : 'blocked';
    // A typed program that can't start: Bona says why, in plain words (CE-7).
    if (runState === 'blocked' && mode === 'python' && problem && !problem.tip)
      bona = describe(problem, t);
  }
  function openPanel() {
    moreOpen = false;
    panelOpen = true;
    void ensureSim();
  }
  /** Ctrl+Enter runs (CE-13), from anywhere in the editor. */
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void runProgram();
    }
    // Esc closes the sheet on top, wherever the focus is (the sheet itself handles it first).
    if (event.key === 'Escape') {
      if (blockMenu) closeBlockMenu();
      else if (sendOpen) sendOpen = false;
      else if (moreOpen) moreOpen = false;
      else if (drawer !== null) closeDrawer();
      else if (togetherOpen) togetherOpen = false;
      else if (panelOpen) panelOpen = false;
    }
  }
  /** A guide's step points at a control in a sheet: open that sheet, close the others (CE-9). */
  function reveal(event: Event) {
    const el = event.target instanceof Element ? event.target : null;
    const where = el?.closest('[data-sheet]')?.getAttribute('data-sheet') ?? null;
    if (where === 'search') {
      openSearch();
      event.preventDefault();
      return;
    }
    const want = {
      robot: where === 'robot',
      more: where === 'more',
      together: where === 'together'
    };
    if (
      want.robot === panelOpen &&
      want.more === moreOpen &&
      want.together === togetherOpen &&
      !drawer
    )
      return;
    if (!where) closeDrawer();
    panelOpen = want.robot;
    moreOpen = want.more;
    togetherOpen = want.together;
    event.preventDefault();
  }

  /** The editor has started and opened what its link asked for (read by the browser tests). */
  let ready = $state(false);
  // Undo and Redo (CE-5), for the blocks.
  let canUndo = $state(false);
  let canRedo = $state(false);
  function undo(redo: boolean) {
    workspace?.undo(redo);
  }

  // The drawer bar and the block drawer (CE-6): Blockly's own toolbox is hidden, and its flyout
  // opens as the drawer's lower part, under the drawer's title, search and Show all.
  const allChips = $derived(chipsFrom(toolbox(extensions, aiLab && aiModel !== null)));
  /**
   * The lesson-only blocks filter (CE-6): from a lesson, its own categories and blocks show first;
   * Show all (in the drawer bar and the drawer) reveals the rest.
   */
  let focus = $state<Focus | null>(null);
  let showEverything = $state(false);
  const focused = $derived(focus !== null && !showEverything);
  const chips = $derived(
    focused && focus ? allChips.filter((c) => focus?.categories.includes(c.id)) : allChips
  );
  /** The open drawer: a category's id, 'search' or 'all'; null when closed. */
  let drawer = $state<string | null>(null);
  let searchBox: HTMLInputElement | undefined = $state();
  /** A swipe down on the drawer's title bar closes it (CE-6). */
  let drawerPull: { y: number; at: number } | null = null;
  const drawerTitle = $derived(
    drawer === 'all'
      ? t('code_drawer_all')
      : drawer === 'search' || drawer === null
        ? t('code_search')
        : t(`category_${drawer}`)
  );
  const toolboxOf = () => (workspace?.getToolbox() as Blockly.Toolbox | null) ?? null;
  function openChip(id: string) {
    const box = toolboxOf();
    const item = box?.getToolboxItemById(id);
    if (!box || !item) return;
    if (drawer === id) {
      closeDrawer();
      return;
    }
    search = '';
    measureDrawer();
    drawer = id;
    // Selecting the same item again would close it: start from nothing selected.
    box.clearSelection();
    box.setSelectedItem(item);
    // With the lesson filter on, only the lesson's own blocks of this category (CE-6).
    const only =
      focused && focus
        ? focusedContents(toolbox(extensions, aiLab && aiModel !== null), id, focus)
        : null;
    if (only) box.getFlyout()?.show(only as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray);
  }
  function openSearch() {
    measureDrawer();
    toolboxOf()?.clearSelection();
    drawer = 'search';
    void tick().then(() => searchBox?.focus());
  }
  function showAll() {
    const box = toolboxOf();
    if (!box) return;
    showEverything = true;
    measureDrawer();
    search = '';
    box.clearSelection();
    drawer = 'all';
    box
      .getFlyout()
      ?.show(
        showAllContents(
          toolbox(extensions, aiLab && aiModel !== null),
          t
        ) as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray
      );
  }
  function closeDrawer() {
    if (drawer === null) return;
    drawer = null;
    search = '';
    const box = toolboxOf();
    box?.clearSelection();
    box?.getFlyout()?.hide();
  }

  // Tap to add (CE-11): a tap on a block in the drawer adds it after the selected block (the gold
  // ring), closes the drawer and selects the new block. Dragging from the drawer still works.
  /** Adds the drawer's block `id` (a block in the flyout) after the selected block. */
  function tapAdd(flyoutWs: Blockly.Workspace, id: string | undefined) {
    const ws = workspace;
    const tapped = realBlock(id ? flyoutWs.getBlockById(id) : null);
    if (!ws || !tapped || !tapped.isEnabled()) return;
    const state = Blockly.serialization.blocks.save(tapped, {
      addCoordinates: false,
      addNextBlocks: false
    });
    if (!state) return;
    const selected = pickedId ? ws.getBlockById(pickedId) : null;
    closeDrawer();
    const added = addBlock(ws, state, selected) as Blockly.BlockSvg;
    pick(added.id);
    Blockly.common.setSelected(added);
    ws.scrollBoundsIntoView(added.getBoundingRectangle(), 48);
  }

  /**
   * The block new blocks go after: the last one tapped in the program, kept while the drawer is
   * open (Blockly's own selection follows the keyboard focus into the drawer). It wears the gold
   * ring; a tap on the empty workspace lets it go.
   */
  let pickedId: string | null = null;
  function pick(id: string | null) {
    const ws = workspace;
    const ring = (i: string | null) =>
      (i ? (ws?.getBlockById(i) as Blockly.BlockSvg | null) : null)?.getSvgRoot().classList;
    ring(pickedId)?.remove('rfaPicked');
    pickedId = id && ws ? (realBlock(ws.getBlockById(id))?.id ?? null) : null;
    ring(pickedId)?.add('rfaPicked');
  }

  /** True only while a tap on a block in the drawer is being handled (see DrawerFlyout). */
  let drawerTap = false;
  let drawerDown: { x: number; y: number } | null = null;
  function onDrawerDown(event: PointerEvent) {
    const el = event.target instanceof Element ? event.target : null;
    // Blocks only: a tap on a button in the drawer (Make a variable, an extension) is Blockly's.
    drawerDown = el?.closest('.blocklyFlyout .blocklyDraggable')
      ? { x: event.clientX, y: event.clientY }
      : null;
  }
  function onDrawerUp(event: PointerEvent) {
    const down = drawerDown;
    drawerDown = null;
    if (!down || drawer === null) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
    drawerTap = true;
    setTimeout(() => (drawerTap = false), 0);
  }
  $effect(() => {
    window.addEventListener('pointerdown', onDrawerDown, true);
    window.addEventListener('pointerup', onDrawerUp, true);
    return () => {
      window.removeEventListener('pointerdown', onDrawerDown, true);
      window.removeEventListener('pointerup', onDrawerUp, true);
    };
  });

  /** The long-press menu (CE-11): the block it is for and where it shows. */
  let blockMenu = $state<{
    id: string;
    x: number;
    y: number;
    can: ReturnType<typeof menuFor>;
  } | null>(null);
  let blockMenuBox: HTMLDivElement | undefined = $state();
  let press: {
    pointer: number;
    x: number;
    y: number;
    id: string;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  /** How long a press lasts before the menu opens: before Blockly's own menu (750 ms). */
  const LONG_PRESS_MS = 500;
  function closeBlockMenu() {
    blockMenu = null;
  }
  function endPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  function onPressStart(event: PointerEvent) {
    endPress();
    if (event.button !== 0 || !workspace || drawer !== null) return;
    const el = event.target instanceof Element ? event.target.closest('[data-id]') : null;
    const id = el?.getAttribute('data-id');
    const block = id ? realBlock(workspace.getBlockById(id)) : null;
    if (!block || block.isInFlyout) return;
    const { clientX: x, clientY: y, pointerId } = event;
    press = {
      pointer: pointerId,
      x,
      y,
      id: block.id,
      timer: setTimeout(() => openBlockMenu(block.id, x, y), LONG_PRESS_MS)
    };
  }
  function onPressMove(event: PointerEvent) {
    if (press && event.pointerId === press.pointer)
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) endPress();
  }
  function openBlockMenu(id: string, x: number, y: number) {
    press = null;
    const ws = workspace;
    const block = ws?.getBlockById(id);
    if (!ws || !block) return;
    // Blockly's own long-press menu and the drag it started give way to ours.
    Blockly.Touch.longStop();
    ws.cancelCurrentGesture();
    Blockly.common.setSelected(block as Blockly.BlockSvg);
    pick(block.id);
    const root = editorRoot?.getBoundingClientRect();
    blockMenu = {
      id,
      x: Math.max(8, Math.min(x - (root?.left ?? 0), (root?.width ?? 360) - 208)),
      y: Math.max(8, Math.min(y - (root?.top ?? 0) + 12, (root?.height ?? 640) - 248)),
      can: menuFor(block)
    };
    void tick().then(() => blockMenuBox?.querySelector<HTMLButtonElement>('button')?.focus());
  }
  function onBlockMenu(action: 'duplicate' | 'delete' | 'up' | 'down') {
    const ws = workspace;
    const block = blockMenu && ws ? ws.getBlockById(blockMenu.id) : null;
    closeBlockMenu();
    if (!ws || !block) return;
    if (action === 'duplicate') pick(duplicateBlock(block).id);
    else if (action === 'delete') removeBlock(block);
    else if (action === 'up') moveUp(block);
    else moveDown(block);
  }
  $effect(() => {
    const el = host;
    if (!el) return;
    // In the capture phase: Blockly stops the pointer events it handles from going further.
    el.addEventListener('pointerdown', onPressStart, true);
    document.addEventListener('pointermove', onPressMove, true);
    document.addEventListener('pointerup', endPress, true);
    document.addEventListener('pointercancel', endPress, true);
    return () => {
      el.removeEventListener('pointerdown', onPressStart, true);
      document.removeEventListener('pointermove', onPressMove, true);
      document.removeEventListener('pointerup', endPress, true);
      document.removeEventListener('pointercancel', endPress, true);
      endPress();
    };
  });

  /**
   * The mission strip (CE-3): only when the editor is opened from a lesson, a Nugget or a
   * challenge; the goal and the program checks as pills that turn petrol with a tick.
   */
  let mission = $state<{ from: 'lesson' | 'nugget' | 'challenge'; goals: string[] } | null>(null);
  /** Nuggets' goals, fetched the first time a Nugget opens the editor (a file of their own). */
  let nuggetGoalWords = $state<Record<string, string>>({});
  let nuggetGoalsAsked = false;
  $effect(() => {
    if (nuggetGoalsAsked || !mission?.goals.some((k) => k.startsWith('nugget_'))) return;
    nuggetGoalsAsked = true;
    void fetch(`/code/nugget-goals.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .then((words) => (nuggetGoalWords = words))
      .catch(() => undefined);
  });
  /** The goal's words: the first key that has words, else the program's name. */
  const missionWords = $derived(
    (mission?.goals ?? []).map((k) => labels[k] ?? nuggetGoalWords[k]).find(Boolean) ?? name
  );
  /** A long goal shows on two lines; a tap shows all of it. */
  let missionWhole = $state(false);
  const pills = $derived.by(() => {
    if (!mission) return [];
    if (checks.length)
      return checks.map((c) => ({
        key: checkKey(c),
        words:
          c.check === 'number'
            ? t('code_pill_number').replace(
                '{n}',
                c.min === c.max ? String(c.min) : `${c.min}–${c.max}`
              )
            : t(`code_pill_${c.check}`),
        full: checkLabel(c),
        done: ticked.includes(checkKey(c))
      }));
    // A challenge from The Build has no checks of its own: its goal is the robot world's.
    if (mission.from === 'challenge')
      return [
        {
          key: 'goal',
          words: t('code_pill_goal'),
          full: t('code_check_goal'),
          done: runState === 'goal'
        }
      ];
    return [];
  });

  /** Bona's tip (CE-7): when a run stops on a mistake or misses the goal, in plain words. */
  let bona = $state<string | null>(null);

  // The send-to-micro:bit sheet (CE-10): four steps ticked off as they finish, one gold button.
  let sendOpen = $state(false);
  let sendStep = $state<SendStep>('plug');
  let sendError = $state<string | null>(null);
  /** The .hex made at step 1, so Connect opens the browser's list straight from the tap. */
  let sendHex: string | null = null;
  const sendBoardWords = (key: string) =>
    serialBoard ? t(`${key}_board`).replace('{n}', boardName) : t(key);
  const stepWords = (step: SendStep) =>
    step === 'sending' ? t('code_send_step_sending') : sendBoardWords(`code_send_step_${step}`);
  function openSend() {
    moreOpen = false;
    sendStep = 'plug';
    sendError = null;
    sendHex = null;
    sendOpen = true;
  }
  /** The single gold button: moves through the steps. */
  async function sendGo() {
    if (sendStep === 'plug') {
      sendError = null;
      if (!serialBoard) {
        // The program is made now: a mistake in it shows before the browser's list does, and the
        // USB code loads, so Connect opens the list straight from the tap.
        void usbCode().catch(() => undefined);
        status = t('code_working');
        try {
          sendHex = await makeHex();
        } catch {
          sendHex = null;
          status = t('code_failed');
        }
        if (!sendHex) {
          sendError = status || t('code_failed');
          return;
        }
        status = '';
      } else {
        if (nugget?.givenMap || nugget?.givenPosts) await ensureSim();
        const out = serialFiles(givenIn(typed));
        if ('stop' in out) {
          sendError = out.stop;
          status = out.stop;
          return;
        }
      }
      sendStep = 'connect';
      return;
    }
    if (sendStep === 'connect') {
      sendError = null;
      if (serialBoard) await sendSerial();
      else await send();
      return;
    }
    if (sendStep === 'done') sendOpen = false;
  }
  /** The fallback when the cable fails: the program as a file (CE-10). */
  function sendDownload() {
    void download();
  }

  // Two micro:bits (sim-radio spec SR-1 to SR-7): each has its own program. The workspace shows
  // the one being edited; the other is kept as its blocks (and typed Python, if any).
  interface Slot {
    workspace: unknown;
    python?: string;
  }
  let two = $state(false);
  let active = $state<1 | 2>(1);
  let other: Slot | null = null;
  let sim2: Simulator | undefined = $state();
  /** Which micro:bit's program Download and Send use, when there are two. */
  let target = $state<1 | 2>(1);
  let simTimer: ReturnType<typeof setTimeout> | undefined;
  let escapePressed = false;
  // The code keyboard bar (python-pathway PY-3): keys, suggestions, line numbers and code size.
  let codeArea: HTMLTextAreaElement | undefined = $state();
  let gutter: HTMLDivElement | undefined = $state();
  let caretWord = $state('');
  let codeSize = $state(0.9);
  const suggestions = $derived(suggest(caretWord));
  const lines = $derived(lineCount(typed));
  /** The check of the typed Python (PY-4), made when typing pauses or Run is pressed. */
  let problem = $state<PyProblem | null>(null);
  /** Bona's tip in a Nugget (NG-13): what stops the typed program first, else the run's error. */
  const bonaTip = $derived.by(() => {
    const typedProblem = mode === 'python' && problem && !problem.tip ? problem : null;
    const found = typedProblem ?? runProblem;
    return found ? describe(found, t) : null;
  });
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  const lineNumbers = $derived(Array.from({ length: lines }, (_, i) => i + 1));
  let extensions = $state<Extension[]>([]);
  // The program's AI Lab model (AI-4): its blocks show only with the ai_lab switch on.
  const aiLab = featureOn('ai_lab') || __RFA_SHOW_DRAFTS__;
  const nuggetsOn = featureOn('nuggets') || __RFA_SHOW_DRAFTS__;
  let aiModel = $state<AiProgramModel | null>(null);
  /** A model that only the phone can feed (drawing, words…): on a micro:bit it sees nothing yet. */
  const aiPhoneOnly = $derived(aiModel !== null && !AI_ON_MICROBIT.includes(aiModel.kind));
  let search = $state('');
  let progress = $state<number | null>(null);
  const simulatorSrc = `/simulator/${simulatorBuild.upstream}-${simulatorBuild.build}/simulator.html?color=%233454D1`;
  let status = $state('');
  let hasUsb = $state(false);
  let hasSerial = $state(false);
  /** The connected board's label, for an admin of an organisation that has it (EL-j2c2). */
  let boardTag = $state<string | null>(null);
  let name = $state('');
  let python = $state('');
  let programs = $state<SavedProgram[]>([]);
  let store: ProgramStore = { current: null, programs: {} };
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** The lesson the next new program comes from (#open=…&lesson=…). */
  let pendingLesson: string | undefined;
  /** The lesson the shown program belongs to, for Hand in (SUB-1b). */
  let handInLesson = $state<string | null>(null);
  /** The Try it machine the lesson's motor turns on screen (machines TI-16), while open. */
  let drivenMachine = $state<Machine | null>(null);
  const langPrefix =
    typeof location === 'undefined'
      ? ''
      : (/^\/[a-z]{2,3}(?=\/code\/)/.exec(location.pathname)?.[0] ?? '');

  /** The simulator run check for the shown program (submissions §3.1). */
  function recordRun(ok: boolean) {
    const p = store.current ? store.programs[store.current] : undefined;
    if (!p?.lesson) return;
    p.ran = { at: Date.now(), ok };
    saveStore(storage(), store);
  }

  /** Hand in: leaves the program, its versions and run check for the hand-in page. */
  function handIn() {
    save();
    const p = store.current ? store.programs[store.current] : undefined;
    const current = currentProgram();
    if (!p?.lesson || !current) return;
    const file = toFile(name, current, mode === 'python' ? typed : undefined);
    writeDraft(storage(), {
      lesson: p.lesson,
      name,
      file,
      history: p.history ?? [],
      ran: p.ran ?? null,
      savedAt: Date.now()
    });
    window.location.href = `${langPrefix}/lessons/${p.lesson}/hand-in/`;
  }

  const storage = (): Storage | undefined => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  // Workspace colours from the brand greys (brand §2.1), laid out like MakeCode. Blockly takes
  // colours, not CSS tokens, so these are the light tokens' values (the editor is light only).
  const theme = Blockly.Theme.defineTheme('robot-for-all', {
    name: 'robot-for-all',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: '#f6f7f8', // real colour
      toolboxBackgroundColour: '#ffffff', // real colour
      toolboxForegroundColour: '#000000', // real colour
      flyoutBackgroundColour: '#e1e4e6', // real colour
      flyoutOpacity: 1,
      scrollbarColour: '#8fa3a6', // real colour
      insertionMarkerColour: '#000000' // real colour
    }
  });

  /** Blockly's scale on phones: a statement block is 48 px at 1, so 44 px is about 0.92 (CE-11). */
  const PHONE_SCALE = 0.95;
  const phoneSized = () =>
    typeof matchMedia !== 'undefined' &&
    matchMedia('(max-width: 600px), (pointer: coarse)').matches;

  const VARIABLE_NAME = /^[\p{L}\p{N}_ ]{1,30}$/u;

  /** The height of the block drawer's lower part, where Blockly's flyout shows (CE-6). */
  let drawerFlyout = $state(320);
  function measureDrawer() {
    const height = host?.clientHeight ?? 480;
    drawerFlyout = Math.round(Math.max(160, Math.min(330, height - 150)));
  }
  /**
   * Blockly's flyout as the block drawer's lower part (CE-6): the full width of the workspace at
   * its bottom, blocks at full size (scale 1), instead of a column beside a category list.
   */
  class DrawerFlyout extends Blockly.VerticalFlyout {
    constructor(options: Blockly.Options) {
      super(options);
      // A tap on a block is ours (tap to add, CE-11), not Blockly's "drop a copy where it is":
      // Blockly does its own only for a flyout that closes by itself, so for the moment of a tap
      // this one says it doesn't. Otherwise it does, which keeps the workspace's size as it is.
      Object.defineProperty(this, 'autoClose', {
        get: () => !drawerTap,
        set: () => {
          // Blockly sets it once while it starts: this flyout keeps its own answer.
        },
        configurable: true
      });
    }
    override getFlyoutScale(): number {
      return 1;
    }
    override getX(): number {
      return 0;
    }
    override position(): void {
      const target = this.targetWorkspace;
      if (!this.isVisible() || !target?.isVisible()) return;
      const view = target.getMetricsManager().getViewMetrics();
      const height = Math.min(view.height, drawerFlyout);
      this.height_ = height;
      (this as unknown as { setBackgroundPath: (w: number, h: number) => void }).setBackgroundPath(
        view.width - this.CORNER_RADIUS,
        height - 2 * this.CORNER_RADIUS
      );
      this.positionAt_(view.width, height, 0, view.height - height);
    }
  }

  function setUpBlockly() {
    // Blockly's own interface text (menus, screen-reader labels), then our block text on top.
    // Other languages will load Blockly's matching message file here.
    Blockly.setLocale(BlocklyEnglish as unknown as Record<string, string>);
    for (const [key, value] of Object.entries(labels)) Blockly.Msg[key.toUpperCase()] = value;
    Blockly.common.defineBlocksWithJsonArray(BLOCK_DEFINITIONS as unknown as object[]);
  }

  /** Reads the blocks into a program; returns null (with a message) if they can't be used. */
  function currentProgram(): Program | null {
    if (!workspace) return null;
    try {
      return parseProgram(withAi(fromBlockly(Blockly.serialization.workspaces.save(workspace))));
    } catch (err) {
      status = err instanceof ProgramError ? err.message : t('code_failed');
      return null;
    }
  }

  /** The program JSON with the program's AI model, if it has one. */
  function withAi(program: object): object {
    return aiModel ? { ...program, ai: aiModel } : program;
  }

  const AI_GROUP_WORDS = ['one', 'two', 'three', 'four', 'five', 'six'] as const;
  /** The *when the AI sees* menu shows the learner's own group names (set before blocks load). */
  function setAiWords(model: AiProgramModel | null) {
    AI_GROUP_WORDS.forEach((word, i) => {
      const key = `block_ai_group_${word}`;
      Blockly.Msg[key.toUpperCase()] = model?.classes[i]?.name ?? labels[key] ?? key;
    });
  }

  /** A saved program's model, checked again (storage can be changed by hand). */
  function savedAi(raw: unknown): AiProgramModel | null {
    if (raw === undefined || raw === null) return null;
    try {
      return parseAiModel(raw);
    } catch {
      return null;
    }
  }

  function refresh() {
    const next = currentProgram();
    if (next) python = toPython(next);
  }

  let liveTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleLiveShare() {
    if (!liveShare) return;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(shareLive, 300);
  }

  /** The MicroPython to run: typed Python, or the Python made from the blocks. */
  function currentCode(): string | null {
    if (mode === 'python') return typed;
    const next = currentProgram();
    return next ? toPython(next) : null;
  }

  /** The MicroPython of the micro:bit not shown in the workspace. */
  function slotCode(slot: Slot | null): string | null {
    if (!slot) return null;
    if (slot.python !== undefined) return slot.python;
    try {
      return toPython(parseProgram(withAi(fromBlockly(slot.workspace as Record<string, unknown>))));
    } catch {
      return null;
    }
  }

  /** The program of micro:bit 1 or 2, whichever is shown. */
  const codeFor = (n: 1 | 2): string | null => (n === active ? currentCode() : slotCode(other));

  // The board a typed program is for (ADR-0030, EL-j2b): a Pico or ESP32 program runs on the
  // on-screen micro:bit through the machine shim; what it can't stand in for is refused.
  // The profiles and the shim load only once Python is open, so the editor's first load stays small
  // (PERF-1): blocks never need them.
  const DEFAULT_BOARD = 'microbit-v2';
  type BoardKit = {
    boards: ControllerProfile[];
    profiles: Record<string, ControllerProfile>;
    shim: typeof import('../lab/shim');
  };
  let kit = $state<BoardKit | null>(null);
  $effect(() => {
    if (mode !== 'python' || kit) return;
    void Promise.all([import('../lab/profiles'), import('../lab/shim')])
      .then(([p, shim]) => {
        kit = { boards: p.editorBoards(__RFA_SHOW_DRAFTS__), profiles: p.PROFILES, shim };
      })
      .catch(() => undefined);
  });
  const boards = $derived(kit?.boards ?? []);
  let board = $state(DEFAULT_BOARD);
  const boardProfile = $derived(board === DEFAULT_BOARD ? null : (kit?.profiles[board] ?? null));
  /** The board pins P0, P1 and P2 stand for, as "GP0, GP1, GP2". */
  const screenPins = $derived(
    boardProfile?.sim
      ? [boardProfile.sim.pins.P0, boardProfile.sim.pins.P1, boardProfile.sim.pins.P2].join(', ')
      : ''
  );

  /** A real Pico or ESP32 takes the typed program over the serial port (EL-j2c), not a .hex. */
  const serialBoard = $derived(
    mode === 'python' && boardProfile?.flash.route === 'raw-repl-serial' ? boardProfile : null
  );
  const boardName = $derived(serialBoard ? t(serialBoard.name) : '');
  /** Where Mpho's motor module goes on the chosen Pico or ESP32, by the board's pin names (NG-g2b4b). */
  const mpWiring = $derived.by(() => {
    const robot = BOARD_PROFILES[serialBoard?.id ?? ''];
    if (!serialBoard || !robot) return null;
    const name = (n: number) => serialBoard.pins.find((p) => p.number === n)?.name ?? String(n);
    const m = robot.motors;
    if (m.method !== 'pins') return null;
    return [m.left, m.right]
      .flatMap((s) => (s ? [name(s.forward), name(s.backward)] : []))
      .join(', ');
  });

  /**
   * The files the typed program needs on the real Pico or ESP32, or what stops it, in words. A level's
   * program goes as it is, with rfa_robot.py from the board's robot profile and a microbit.py of
   * sleep and running_time (NG-g2b4b); anything else only the micro:bit has is named.
   */
  function serialFiles(code: string): { files: Record<string, string> } | { stop: string } {
    const found = checkPython(code);
    problem = found;
    if (found && !found.tip) return { stop: describe(found, t) };
    // Our own modules (game…) are written for the micro:bit; rfa_robot is made for the board.
    const own = Object.keys(filesFor(code))
      .filter((f) => f !== 'main.py')
      .map((f) => f.replace(/\.py$/, ''));
    const out = boardFiles(code, BOARD_PROFILES[serialBoard?.id ?? ''] ?? null, own);
    return 'files' in out
      ? out
      : { stop: t('code_board_needs_microbit').replace('{n}', out.needs) };
  }

  /** The program with the maze or the posts on screen written in, on screen and on a real board. */
  function givenIn(code: string): string {
    return withGiven(code, nugget, {
      maze: sim?.mazeShown() ?? null,
      posts: sim?.postsShown() ?? null
    });
  }

  function filesOf(n: 1 | 2): Record<string, string> | null {
    const typedCode = codeFor(n);
    if (typedCode === null) return null;
    // A pathfinding Nugget (NG-14) gives the program the maze on screen in its MAZE line.
    // A sorting Nugget gives it the numbers on the posts on screen in its POSTS line.
    const code = givenIn(typedCode);
    const files = filesFor(code, modulesFor('screen'));
    return boardProfile && kit && mode === 'python'
      ? kit.shim.withShim(boardProfile, files)
      : files;
  }

  /** Why the chosen board's program can't run on screen, in the learner's words, or null. */
  function boardRefusal(code: string): string | null {
    if (!boardProfile || !kit || mode !== 'python') return null;
    const why = kit.shim.refusal(boardProfile, code);
    if (!why) return null;
    const word = 'module' in why ? why.module : 'pin' in why ? why.pin : '';
    return t(`code_board_refused_${why.reason}`).replace('{n}', word);
  }

  const snapshot = (): Slot | null =>
    workspace
      ? {
          workspace: Blockly.serialization.workspaces.save(workspace),
          ...(mode === 'python' ? { python: typed } : {})
        }
      : null;

  /** Shows a micro:bit's program in the workspace (keeps the name and extensions). */
  function show(slot: Slot) {
    if (!workspace) return;
    workspace.clear();
    try {
      Blockly.serialization.workspaces.load(slot.workspace as Record<string, unknown>, workspace);
    } catch {
      Blockly.serialization.workspaces.load(
        toBlockly(NEW_PROGRAM) as unknown as Record<string, unknown>,
        workspace
      );
    }
    mode = slot.python === undefined ? 'blocks' : 'python';
    typed = slot.python ?? '';
    refresh();
  }

  function addSecond() {
    // The second micro:bit runs on screen beside the first: the simulator loads now (CE-13).
    void ensureSim();
    two = true;
    other = { workspace: toBlockly(NEW_PROGRAM) };
    status = t('code_second_added');
    save();
  }

  function switchTo(n: 1 | 2) {
    if (!two || n === active || !other) return;
    const current = snapshot();
    if (!current) return;
    show(other);
    other = current;
    active = n;
    target = n;
    save();
  }

  function removeSecond() {
    if (!two || !window.confirm(t('code_second_remove_confirm'))) return;
    if (active === 2) switchTo(1);
    sim2?.stop();
    two = false;
    other = null;
    target = 1;
    save();
  }

  /** The relay (SR-3): a packet goes to the other micro:bit if both radios are on, same group. */
  function relay(from: 1 | 2, data: Uint8Array) {
    const [a, b] = from === 1 ? [sim, sim2] : [sim2, sim];
    if (a && b && delivers(a.radioState(), b.radioState())) b.radioIn(data);
    if (a) tabs?.send(a.radioState(), data);
  }

  // "Talk to my other tab" (SR-9): radio between two editor tabs on this device, off by
  // default and remembered on this phone only. BroadcastChannel never leaves the device.
  // Voice use case 7 (VO-S): with "Say blocks" on, a tapped block says its words, and a program's
  // "say" block is heard from the on-screen robot; both use the phone's voice (VO-9) and stay
  // silent where the person's organisation switched voice off (VO-11).
  const SAY_KEY = 'rfa-say-blocks';
  let voiceOff = $state(true);
  let sayBlocks = $state(false);
  const voice = phoneVoice(
    typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en'
  );
  const robotSpeak = $derived(voiceOff ? undefined : (words: string) => voice.say(words, true));
  function setSayBlocks(on: boolean) {
    sayBlocks = on;
    if (!on) voice.stop();
    try {
      if (on) localStorage.setItem(SAY_KEY, '1');
      else localStorage.removeItem(SAY_KEY);
    } catch {
      // Not remembered; it still works for this visit.
    }
  }
  // One tap can both select a block and click it: say it once.
  let lastSaid = { id: '', at: 0 };
  function sayBlock(ws: Blockly.Workspace, id: string | undefined) {
    if (!sayBlocks || voiceOff || !id) return;
    const now = Date.now();
    if (lastSaid.id === id && now - lastSaid.at < 500) return;
    const block = ws.getBlockById(id);
    if (!block) return;
    lastSaid = { id, at: now };
    voice.say(blockWords(block.toString()));
  }
  const TABS_KEY = 'rfa-radio-tabs';
  let talkTabs = $state(false);
  let tabs: ReturnType<typeof joinTabs> | null = null;
  function setTalkTabs(on: boolean) {
    talkTabs = on;
    tabs?.close();
    tabs = null;
    if (on && typeof BroadcastChannel !== 'undefined') {
      tabs = joinTabs(
        new BroadcastChannel(CHANNEL) as unknown as Parameters<typeof joinTabs>[0],
        newId(),
        () =>
          [sim, sim2].flatMap((b) =>
            b ? [{ radio: b.radioState(), deliver: (d: Uint8Array) => b.radioIn(d) }] : []
          )
      );
    }
    try {
      if (on) localStorage.setItem(TABS_KEY, '1');
      else localStorage.removeItem(TABS_KEY);
    } catch {
      // Not remembered; it still works for this visit.
    }
  }

  /** Like MakeCode: once running, the on-screen micro:bit restarts with each change. */
  function scheduleSimulator() {
    clearTimeout(simTimer);
    simTimer = setTimeout(() => {
      sim?.update();
      sim2?.update();
    }, 800);
  }

  function save() {
    if (!workspace) return;
    const id = store.current ?? newId();
    store.current = id;
    const shown = snapshot();
    // micro:bit 1's program is the program's own; micro:bit 2's is kept as "second".
    const one = active === 1 ? shown : other;
    const second = !two ? null : active === 2 ? shown : other;
    const before = store.programs[id];
    const lesson = before?.lesson ?? pendingLesson;
    pendingLesson = undefined;
    const code = lesson ? codeFor(1) : null;
    store.programs[id] = {
      ...(lesson ? { lesson } : {}),
      ...(lesson && code !== null
        ? { history: addVersion(before?.history ?? [], code, Date.now()) }
        : before?.history
          ? { history: before.history }
          : {}),
      ...(before?.ran ? { ran: before.ran } : {}),
      id,
      name: name.trim() || t('code_default_name'),
      updated: Date.now(),
      workspace: one?.workspace ?? Blockly.serialization.workspaces.save(workspace),
      ...(one?.python !== undefined ? { python: one.python } : {}),
      ...(extensions.length ? { extensions: [...extensions] } : {}),
      ...(aiModel ? { ai: aiModel } : {}),
      ...(second ? { second } : {}),
      ...(stage ? { stage } : {}),
      ...(checks.length ? { checks: encodeChecks(checks) } : {}),
      // A challenge's strip is for this visit only: the program is the learner's own (CE-3).
      ...(mission && mission.from !== 'challenge' ? { mission: { ...mission } } : {}),
      ...(focus ? { focus: { categories: [...focus.categories], types: [...focus.types] } } : {})
    };
    handInLesson = lesson ?? null;
    saveStore(storage(), store);
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }

  /** Extensions a program uses: saved ones, plus any whose blocks are in the program. */
  function usedExtensions(saved: SavedProgram | undefined, fallback: Program = NEW_PROGRAM) {
    const used = JSON.stringify([saved?.workspace ?? toBlockly(fallback), saved?.second ?? null]);
    return EXTENSIONS.filter(
      (x) =>
        (saved?.extensions ?? []).includes(x) ||
        (x === 'neopixel' && /rfa_x_(strip|colour|rgb)/.test(used)) ||
        (x === 'motordriver' && /rfa_x_drive/.test(used))
    );
  }

  /** The extensions the toolbox was last built with, so the same toolbox isn't built twice. */
  let toolboxBuilt: string | null = null;
  function buildToolbox() {
    const showAi = aiLab && aiModel !== null;
    const key = `${extensions.join(',')}${showAi ? '+ai' : ''}`;
    if (!workspace || key === toolboxBuilt) return;
    workspace.updateToolbox(
      toolbox(extensions, showAi) as unknown as Blockly.utils.toolbox.ToolboxDefinition
    );
    toolboxBuilt = key;
    // The toolbox itself is hidden (the drawer bar stands in for it, CE-6): Advanced stays open
    // so its categories can be chosen from the drawer bar.
    for (const item of (workspace.getToolbox() as Blockly.Toolbox | null)?.getToolboxItems() ?? [])
      if (item.isCollapsible()) (item as Blockly.CollapsibleToolboxCategory).setExpanded(true);
  }

  function load(saved: SavedProgram | undefined, fallback: Program = NEW_PROGRAM) {
    if (!workspace) return;
    sim2?.stop();
    active = 1;
    target = 1;
    two = Boolean(saved?.second);
    other = saved?.second ? { ...saved.second } : null;
    aiModel = saved ? savedAi(saved.ai) : (fallback.ai ?? null);
    setAiWords(aiModel);
    workspace.clear();
    try {
      Blockly.serialization.workspaces.load(
        (saved?.workspace ?? toBlockly(fallback)) as unknown as Record<string, unknown>,
        workspace
      );
    } catch {
      Blockly.serialization.workspaces.load(
        toBlockly(NEW_PROGRAM) as unknown as Record<string, unknown>,
        workspace
      );
    }
    name = saved?.name ?? t('code_default_name');
    handInLesson = saved?.lesson ?? null;
    extensions = usedExtensions(saved, fallback);
    buildToolbox();
    mode = saved?.python === undefined ? 'blocks' : 'python';
    typed = saved?.python ?? '';
    stage = saved?.stage ?? 0;
    checks = decodeChecks(saved?.checks ?? '');
    ticked = [];
    mission = saved?.mission ?? null;
    focus = saved?.focus ?? null;
    showEverything = false;
    bona = null;
    if (stage >= 3) tab = 'python';
    refresh();
    scheduleSimulator();
  }

  /** "New" asks for a name first, so My programs isn't full of "My program". */
  function startNew() {
    const chosen = askName(t('code_new_name'));
    if (chosen) newProgram(NEW_PROGRAM, chosen);
  }

  function newProgram(
    from: Program = NEW_PROGRAM,
    programName = t('code_default_name'),
    pythonText?: string,
    second?: { program: Program; python?: string },
    lesson?: string,
    programStage?: PythonStage,
    programChecks?: string
  ) {
    save();
    pendingLesson = lesson;
    store.current = newId();
    load(undefined, from);
    name = programName;
    stage = programStage ?? 0;
    checks = decodeChecks(programChecks ?? '');
    ticked = [];
    nugget = null;
    nuggetResult = null;
    clockStart = null;
    clockTime = null;
    clockBest = null;
    boardDone = false;
    mission = null;
    focus = null;
    showEverything = false;
    if (pythonText !== undefined) {
      mode = 'python';
      typed = pythonText;
      tab = 'python';
    } else if (stage >= 2) {
      // Edit, Write and Build start in typed Python, from the Python the blocks make.
      refresh();
      mode = 'python';
      typed = python;
      tab = 'python';
    } else if (stage === 1) tab = 'blocks';
    // A two-micro:bit file (SR-6, SR-8) opens with both micro:bits ready.
    if (second) {
      two = true;
      other = {
        workspace: toBlockly(second.program),
        ...(second.python === undefined ? {} : { python: second.python })
      };
    }
    save();
    closeDialog();
  }

  // Build together (BT-A2): with accounts on, a room for a class, team or staff; the panel's
  // code loads only when it is opened, or when a room QR code opened this page (?room=).
  const canBuildTogether = featureOn('accounts') || __RFA_SHOW_DRAFTS__;
  let together = $state<typeof import('./BuildTogether.svelte').default | null>(null);
  let roomQr = $state<string | null>(null);
  function openTogether(qr: string | null = null) {
    roomQr = qr;
    togetherOpen = true;
    void import('./BuildTogether.svelte').then((m) => (together = m.default));
  }

  /**
   * Starting the editor is split into steps with a pause between them, so a cheap phone stays
   * responsive while Blockly starts (one long block of work hurt Lighthouse on /code/). The pause
   * waits for the next frame (PERF-1), so the browser lays out what the last step added on its
   * own, not in the middle of the next step when Blockly measures the page.
   */
  const pause = () =>
    new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

  // Live code sharing (live sessions FR-11, LS-6a): when the coach's studio is open in another
  // tab of this browser, the program can go to it as it changes. Same origin only: the studio
  // checks it again and sends it to the session.
  let studioSeen = $state(0);
  let liveShare = $state(false);
  let liveChannel: BroadcastChannel | null = null;
  const studioNear = $derived(studioSeen > 0);
  function shareLive() {
    if (!liveShare || !liveChannel || mode !== 'blocks') return;
    const program = currentProgram();
    if (program) liveChannel.postMessage({ t: 'program', name, program });
  }
  /** The on-screen micro:bit's display and pins, to the studio while sharing (LS-6b). */
  function shareBoard(display: string, pins: [number, number, number]) {
    if (liveShare && liveChannel) liveChannel.postMessage({ t: 'board', display, pins });
  }
  onMount(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CODE_CHANNEL);
    liveChannel = channel;
    channel.onmessage = (e: MessageEvent) => {
      if ((e.data as { t?: unknown } | null)?.t !== 'studio') return;
      const first = studioSeen === 0;
      studioSeen = Date.now();
      if (first) shareLive();
    };
    // The studio says hello every couple of seconds; when it stops, so does the switch.
    const check = setInterval(() => {
      if (studioSeen && Date.now() - studioSeen > STUDIO_HELLO_MS * 3) {
        studioSeen = 0;
        liveShare = false;
      }
    }, STUDIO_HELLO_MS);
    return () => {
      clearInterval(check);
      channel.close();
      liveChannel = null;
    };
  });

  onMount(() => {
    let stopped = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      await pause();
      if (stopped) return;
      cleanup = await start();
    })();
    return () => {
      stopped = true;
      cleanup?.();
    };
  });

  /**
   * Runs Blockly code without an AudioContext (PERF-1). Every Blockly workspace (the editor, the
   * toolbox's flyout, the bin's flyout) makes an AudioContext for its sounds, even with sounds
   * off, and making one is slow on a cheap phone. The editor has no Blockly sounds, so Blockly
   * finds none while it builds them; the simulator still makes its own when Run is tapped.
   */
  function quietly<T>(build: () => T): T {
    const audio = window.AudioContext;
    try {
      (window as { AudioContext?: typeof AudioContext }).AudioContext = undefined;
      return build();
    } finally {
      window.AudioContext = audio;
    }
  }

  async function start(): Promise<() => void> {
    try {
      if (localStorage.getItem(TABS_KEY) === '1') setTalkTabs(true);
      if (localStorage.getItem(SAY_KEY) === '1') sayBlocks = true;
    } catch {
      // Storage blocked: the setting starts off.
    }
    setUpBlockly();
    await pause();
    hasUsb = 'usb' in navigator;
    hasSerial = 'serial' in navigator;
    workspace = quietly(() =>
      Blockly.inject(host, {
        plugins: { flyoutsVerticalToolbox: DrawerFlyout },
        // An empty toolbox for now (PERF-1): the real one is built below for the first program's
        // extensions, so building it here as well was work done twice while the editor starts.
        toolbox: { kind: 'categoryToolbox', contents: [] },
        renderer: 'zelos',
        theme,
        media: '/blockly-media/',
        sounds: false,
        comments: false,
        trashcan: true,
        // Blocks at least 44 px tall on phones (CE-11), smaller with a mouse on a big screen.
        zoom: { controls: true, startScale: phoneSized() ? PHONE_SCALE : 0.75 },
        // The dotted grey workspace (CE-4): short grid marks read as dots.
        grid: { spacing: 24, length: 2, colour: '#bfc7ca', snap: false }, // real colour: Blockly takes no tokens
        move: { scrollbars: true, drag: true, wheel: false }
      })
    );
    const ws = workspace;
    ws.registerButtonCallback('RFA_CREATE_VAR', () => {
      Blockly.dialog.prompt(t('code_variable_prompt'), '', (text) => {
        const varName = text?.trim();
        if (!varName) return;
        if (!VARIABLE_NAME.test(varName)) {
          Blockly.dialog.alert(t('code_variable_invalid'));
          return;
        }
        if (!ws.getVariableMap().getVariable(varName)) ws.getVariableMap().createVariable(varName);
        ws.refreshToolboxSelection();
      });
    });
    ws.registerToolboxCategoryCallback(
      'RFA_VARIABLES',
      (target) =>
        [
          { kind: 'button', text: t('code_make_variable'), callbackkey: 'RFA_CREATE_VAR' },
          ...target
            .getVariableMap()
            .getAllVariables()
            .flatMap((v) => variableBlocks({ name: v.getName(), id: v.getId() }))
        ] as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray
    );

    ws.registerToolboxCategoryCallback(
      'RFA_EXTENSIONS',
      () =>
        [
          { kind: 'label', text: t('code_extensions_intro') },
          ...EXTENSIONS.map((x) => ({
            kind: 'button',
            text: extensions.includes(x)
              ? `✓ ${t(`code_extension_${x}`)} (${t('code_extension_added')})`
              : `+ ${t(`code_extension_${x}`)}`,
            callbackkey: `RFA_ADD_${x}`
          }))
        ] as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray
    );
    for (const x of EXTENSIONS) {
      ws.registerButtonCallback(`RFA_ADD_${x}`, () => {
        if (!extensions.includes(x)) extensions = [...extensions, x];
        buildToolbox();
        save();
      });
    }

    // Then one step each (PERF-1): the toolbox for the first program's extensions (load() then
    // finds it built), and the program itself. The simulator waits for the first Run (CE-13).
    await pause();
    store = loadStore(storage());
    const first = store.current ? store.programs[store.current] : undefined;
    extensions = usedExtensions(first);
    buildToolbox();
    await pause();
    load(first);
    if (!store.current) save();
    // A room QR code (BT-2) opens the editor with ?room=…: join it, then tidy the address. The
    // teacher's class page links with ?together to open the panel and its list of rooms (BT-5), and
    // so does a team level (nuggets NG-17), whose program comes in the link: read before it's tidied.
    const query = new URLSearchParams(window.location.search);
    openFromLink();
    openFromTrainer();
    const room = query.get('room');
    if ((room || query.has('together')) && canBuildTogether) {
      history.replaceState(null, '', window.location.pathname);
      openTogether(room);
    }
    ready = true;
    void import('../voice/module')
      .then((m) => m.voiceOffForMe(localStorage, sessionStorage, fetch, (off) => (voiceOff = off)))
      .catch(() => (voiceOff = false));
    // A tapped block in the drawer is added to the program (CE-11) and says its words (VO-S),
    // as a tapped block in the program does.
    const flyout = (ws.getFlyout() ?? ws.getToolbox()?.getFlyout())?.getWorkspace();
    flyout?.addChangeListener((event: Blockly.Events.Abstract) => {
      if (event.type !== Blockly.Events.CLICK) return;
      const id = (event as Blockly.Events.Click).blockId;
      sayBlock(flyout, id);
      if ((event as Blockly.Events.Click).targetType === 'block') tapAdd(flyout, id);
    });
    ws.addChangeListener((event: Blockly.Events.Abstract) => {
      canUndo = ws.getUndoStack().length > 0;
      canRedo = ws.getRedoStack().length > 0;
      // The drawer closes once a block is taken from it, or Blockly closes its flyout (CE-6).
      if (
        drawer !== null &&
        ((event.type === Blockly.Events.BLOCK_DRAG &&
          (event as Blockly.Events.BlockDrag).isStart) ||
          // Events come a moment later: look at what is selected now, not at the event.
          (event.type === Blockly.Events.TOOLBOX_ITEM_SELECT &&
            !toolboxOf()?.getSelectedItem() &&
            drawer !== 'all' &&
            drawer !== 'search'))
      )
        closeDrawer();
      if (event.type === Blockly.Events.SELECTED) {
        const id = (event as Blockly.Events.Selected).newElementId;
        sayBlock(ws, id);
        if (id && ws.getBlockById(id)) pick(id);
      }
      // A tap on the empty workspace lets the gold ring go (CE-11).
      if (
        event.type === Blockly.Events.CLICK &&
        (event as Blockly.Events.Click).targetType === 'workspace'
      )
        pick(null);
      if (
        event.type === Blockly.Events.BLOCK_DELETE &&
        pickedId &&
        (event as Blockly.Events.BlockDelete).ids?.includes(pickedId)
      )
        pickedId = null;
      // A tap on a block that is already selected says it again.
      if (
        event.type === Blockly.Events.CLICK &&
        (event as Blockly.Events.Click).targetType === 'block'
      )
        sayBlock(ws, (event as Blockly.Events.Click).blockId);
      if (event.isUiEvent) return;
      refresh();
      scheduleLiveShare();
      scheduleSave();
      if (mode === 'blocks') scheduleSimulator();
    });
    // Save straight away when the learner leaves or reloads the page, not 0.4 s later.
    const saveNow = () => {
      clearTimeout(saveTimer);
      save();
    };
    window.addEventListener('pagehide', saveNow);
    return () => {
      window.removeEventListener('pagehide', saveNow);
      clearTimeout(saveTimer);
      clearTimeout(simTimer);
      save();
      ws.dispose();
    };
  }

  /**
   * Searches every block's words, like MakeCode's toolbox search. Built on the first search, not
   * while the editor starts (PERF-1: every bit of start-up work counts on a cheap phone).
   */
  let searchIndex: { item: ReturnType<typeof allToolboxBlocks>[number]; words: string }[] | null =
    null;
  function searchable() {
    searchIndex ??= allToolboxBlocks().map((item) => {
      const def = BLOCK_DEFINITIONS.find((d) => (d as { type: string }).type === item.type) as
        Record<string, unknown> | undefined;
      const keys = [...JSON.stringify(def ?? {}).matchAll(/%\{BKY_([A-Z0-9_]+)\}/g)].map(
        (m) => m[1]
      );
      const words = keys.map((k) => labels[(k ?? '').toLowerCase()] ?? '').join(' ');
      return { item, words: words.replace(/%\d/g, ' ').toLowerCase() };
    });
    return searchIndex;
  }

  function onSearch() {
    if (!workspace) return;
    const query = search.trim().toLowerCase();
    const box = workspace.getToolbox() as Blockly.Toolbox | null;
    if (!query) {
      box?.clearSelection();
      box?.getFlyout()?.hide();
      return;
    }
    const found = searchable()
      .filter((s) => s.words.includes(query))
      .map((s) => s.item);
    const contents = found.length ? found : [{ kind: 'label', text: t('code_search_none') }];
    box?.getFlyout()?.show(contents as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray);
  }

  async function showTab(next: 'blocks' | 'python') {
    // The Blocks tab means "use my blocks": leave Python mode first (keeping a copy). In the
    // Python pathway's Edit stage the blocks are only a picture of where the program started.
    if (next === 'blocks' && stage >= 3) return;
    if (next === 'blocks' && mode === 'python' && stage !== 2 && !backToBlocks()) return;
    tab = next;
    await tick();
    if (next === 'blocks' && workspace) Blockly.svgResize(workspace);
  }

  function rename() {
    scheduleSave();
  }

  /** Tapping the program's name in the toolbar renames it (CE-2). */
  function renameProgram() {
    let question = t('code_rename_prompt');
    let suggestion = name;
    for (;;) {
      const answer = window.prompt(question, suggestion);
      if (answer === null) return;
      const chosen = answer.trim().slice(0, 60);
      const taken = Object.values(store.programs).some(
        (p) => p.id !== store.current && p.name.toLowerCase() === chosen.toLowerCase()
      );
      if (chosen && !taken) {
        name = chosen;
        save();
        return;
      }
      question = chosen ? t('code_name_taken') : t('code_name_needed');
      suggestion = chosen;
    }
  }

  /** Back (CE-2): to the page the editor was opened from, or the home page. */
  function goBack(event: MouseEvent) {
    save();
    try {
      const from = document.referrer ? new URL(document.referrer) : null;
      if (from && from.origin === location.origin && history.length > 1) {
        event.preventDefault();
        history.back();
      }
    } catch {
      // A referrer that isn't a web address: follow the link home.
    }
  }

  /** "Saved on this phone", or "on this computer" with a mouse (CE-2, CE-13). */
  const savedWords =
    typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
      ? 'code_saved_phone'
      : 'code_saved_computer';
  /** Send to micro:bit in the toolbar (CE-2), as today: only where this browser can send. */
  const canSend = $derived(
    featureOn('send_to_microbit') && (serialBoard ? hasSerial || hasUsb : hasUsb)
  );
  const sendLabel = $derived(
    serialBoard ? t('code_send_board').replace('{n}', boardName) : t('code_send')
  );
  /** Send to micro:bit (the toolbar, More, the robot world panel): the send sheet (CE-10). */
  function sendNow() {
    openSend();
  }
  /** On my micro:bit in the robot world panel: send it, or download it where sending can't work. */
  function onMyMicrobit() {
    if (canSend) sendNow();
    else void download();
  }
  /** My programs, from the More sheet. */
  function openPrograms() {
    moreOpen = false;
    openDialog();
  }
  /** The page's own help, moved under Help in the More sheet (CE-1). */
  function helpHere(node: HTMLElement, extra: HTMLElement | null) {
    if (extra) {
      node.append(extra);
      extra.hidden = false;
    }
  }
  /** A status line fades after a while, unless a program is still being sent. */
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    if (!status || progress !== null) return;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (status = ''), 8000);
    return () => clearTimeout(statusTimer);
  });

  function downloadText(text: string, file: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    // Revoking straight away can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function makeHex(): Promise<string | null> {
    // A Nugget's maze or posts come from the robot world on screen (NG-14): load it first.
    if (nugget?.givenMap || nugget?.givenPosts) await ensureSim();
    const code = two ? codeFor(target) : currentCode();
    if (code === null) return null;
    const stop = blocker(two ? target : 1);
    if (stop) {
      status = stop;
      return null;
    }
    // The .hex builder and firmware load only when a program is downloaded or sent, so the
    // editor itself starts faster on cheap phones.
    const { buildHex, fetchFirmware } = await import('../code/hex');
    // A Nugget's program goes to Mpho with the course on screen in it (NG-14), as on screen.
    return buildHex(filesFor(givenIn(code), modulesFor('board')), await fetchFirmware());
  }

  async function download() {
    if (serialBoard) {
      if (nugget?.givenMap || nugget?.givenPosts) await ensureSim();
      // A Pico or ESP32 runs main.py as it is; Thonny or any file copy puts it on the board,
      // with rfa_robot.py and microbit.py beside it when the program needs them (NG-g2b4b).
      const out = serialFiles(givenIn(typed));
      if ('stop' in out) {
        status = out.stop;
        return;
      }
      const names = Object.keys(out.files);
      for (const [file, text] of Object.entries(out.files))
        downloadText(text, file, 'text/x-python');
      status =
        names.length > 1
          ? t('code_downloaded_files').replace('{n}', names.join(', '))
          : t('code_downloaded');
      return;
    }
    status = t('code_working');
    try {
      const hex = await makeHex();
      if (!hex) return;
      downloadText(
        hex,
        `${fileName(name)}${two ? `-microbit-${target}` : ''}.hex`,
        'application/octet-stream'
      );
      status = t('code_downloaded');
    } catch {
      status = t('code_failed');
    }
  }

  /** The micro:bit's USB code, loaded when the send sheet's first step is done. */
  const usbCode = () =>
    Promise.all([
      import('@microbit/microbit-connection/usb'),
      import('@microbit/microbit-connection/universal-hex')
    ]);
  /** Sends to the micro:bit by USB, moving the send sheet through its steps (CE-10). */
  async function send() {
    status = t('code_working');
    try {
      const hex = sendHex ?? (await makeHex());
      if (!hex) {
        sendError = status || t('code_failed');
        return;
      }
      const [{ createUSBConnection }, { createUniversalHexFlashDataSource }] = await usbCode();
      const usb = createUSBConnection();
      try {
        await usb.connect();
      } catch (error) {
        status = '';
        sendError = t(sendErrorKey(error));
        return;
      }
      sendStep = 'sending';
      // The board register (EL-k1): only while its legal switch is on, never the person.
      boardTag = null;
      void import('../lab/boards')
        .then((b) => b.recordConnectedBoard(usb))
        .then((label) => (boardTag = label))
        .catch(() => undefined);
      status = t('code_sending');
      progress = 0;
      await usb.flash(createUniversalHexFlashDataSource(hex), {
        partial: true,
        progress: (_stage: unknown, percentage?: number) => {
          if (typeof percentage === 'number')
            progress = Math.round(percentage * (percentage <= 1 ? 100 : 1));
        }
      });
      // Impact reporting IR-8c: the board type, the robot profile's driver and the scrambled ID.
      countMicrobit('flash', usb, DEFAULT_PROFILE.id);
      await usb.disconnect();
      progress = null;
      status = t('code_sent');
      sendStep = 'done';
      countAction('board_flash');
    } catch (error) {
      progress = null;
      status = t('code_failed');
      sendError = t(sendErrorKey(error));
      if (sendStep === 'sending') sendStep = 'connect';
    }
  }

  /** Copies the typed program to a Pico or ESP32 as main.py and restarts it (EL-j2c). */
  async function sendSerial() {
    if (!serialBoard) return;
    if (nugget?.givenMap || nugget?.givenPosts) await ensureSim();
    const out = serialFiles(givenIn(typed));
    if ('stop' in out) {
      status = out.stop;
      sendError = out.stop;
      return;
    }
    const model = serialBoard.id === 'pico' ? 'pico' : 'esp32';
    boardTag = null;
    const name = boardName;
    status = t('code_working');
    let port: import('../lab/port').BoardPort | null = null;
    const { openBoard, cancelled } = await import('../lab/port');
    try {
      port = await openBoard();
      const { copyProgram } = await import('../lab/rawrepl');
      sendStep = 'sending';
      status = t('code_sending_board').replace('{n}', name);
      progress = 0;
      const { boardId: id } = await copyProgram(port.link, out.files, (d) => {
        progress = Math.round(d * 100);
      });
      progress = null;
      status = t('code_sent_board').replace('{n}', name);
      sendStep = 'done';
      countAction('board_flash');
      countBoard({ kind: 'flash', controller: model, id });
      // The board register (EL-k1): only while its legal switch is on, never the person.
      if (id)
        void import('../lab/boards')
          .then((b) => b.recordConnectedBoard(id, model))
          .then((label) => (boardTag = label))
          .catch(() => undefined);
    } catch (error) {
      progress = null;
      const { ReplError } = await import('../lab/rawrepl');
      if (cancelled(error)) status = '';
      else if (error instanceof ReplError && error.kind === 'board_error')
        status = t('code_board_said').replace('{n}', error.detail);
      else if (error instanceof ReplError) status = t('code_board_no_answer');
      else status = t('code_board_failed');
      // In the send sheet, in plain words, with main.py to download instead (CE-10).
      sendError = status || t('code_send_err_none_board').replace(/\{n\}/g, name);
      if (sendStep === 'sending') sendStep = 'connect';
    } finally {
      await port?.close().catch(() => undefined);
    }
  }

  function editAsPython() {
    if (!window.confirm(t('code_edit_python_confirm'))) return;
    typed = python;
    mode = 'python';
    save();
  }

  /**
   * Asks for a program name until the learner gives one that isn't already used.
   * Returns null if they cancel.
   */
  function askName(message: string, suggestion = ''): string | null {
    let question = message;
    for (;;) {
      const answer = window.prompt(question, suggestion);
      if (answer === null) return null;
      const chosen = answer.trim().slice(0, 60);
      const taken = Object.values(store.programs).some(
        (p) => p.name.toLowerCase() === chosen.toLowerCase()
      );
      if (chosen && !taken) return chosen;
      question = chosen ? t('code_name_taken') : t('code_name_needed');
      suggestion = chosen;
    }
  }

  /**
   * Switches back to the blocks. The typed Python is never thrown away: it is kept as its own
   * program in My programs ("… (Python)"). Returns false if the learner cancels.
   */
  function backToBlocks(): boolean {
    if (!window.confirm(t('code_back_to_blocks_confirm'))) return false;
    if (typed.trim() && workspace) {
      // The Python copy needs its own name, so My programs doesn't fill up with look-alikes.
      const copyName = askName(t('code_python_copy_name'));
      if (copyName === null) return false;
      const id = newId();
      store.programs[id] = {
        id,
        name: copyName,
        updated: Date.now() - 1,
        workspace: Blockly.serialization.workspaces.save(workspace),
        python: typed
      };
    }
    mode = 'blocks';
    typed = '';
    save();
    // Run the blocks straight away if the on-screen micro:bit is running.
    sim?.update();
    return true;
  }

  /** Empties the typed program, like starting a new Python file. */
  function clearPython() {
    if (!window.confirm(t('code_clear_python_confirm'))) return;
    typed = 'from microbit import *\n\n';
    onTyping();
  }

  function onTyping() {
    scheduleSave();
    scheduleSimulator();
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => (problem = checkPython(typed)), 1200);
  }

  /** What stops micro:bit n's program from running, in words (tips don't stop it). */
  function blocker(n: 1 | 2): string | null {
    const code = codeFor(n);
    const found = code === null ? null : checkPython(code);
    if (n === target || !two) problem = mode === 'python' ? found : null;
    if (found && !found.tip) return describe(found, t);
    return code === null ? null : boardRefusal(code);
  }

  /** Tab indents, as in other code editors; Esc then Tab leaves the editor (WCAG 2.1.2). */
  function onCodeKey(event: KeyboardEvent) {
    const area = event.currentTarget as HTMLTextAreaElement;
    if (event.key === 'Escape') {
      escapePressed = true;
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && !escapePressed) {
      event.preventDefault();
      area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end');
      typed = area.value;
      onTyping();
    }
    escapePressed = false;
  }

  /** Notes the word before the caret, for suggestions. */
  function noteCaret() {
    if (codeArea) caretWord = wordAt(codeArea.value, codeArea.selectionStart);
  }

  /** Applies a key-bar edit and keeps the phone keyboard open on the code. */
  function applyEdit(edit: Edit) {
    typed = edit.value;
    onTyping();
    void tick().then(() => {
      codeArea?.focus();
      codeArea?.setSelectionRange(edit.caret, edit.caret);
      noteCaret();
    });
  }
  const selection = () =>
    [codeArea?.selectionStart ?? typed.length, codeArea?.selectionEnd ?? typed.length] as const;

  async function copyPython() {
    try {
      await navigator.clipboard.writeText(mode === 'python' ? typed : python);
      status = t('code_copied');
    } catch {
      status = t('code_failed');
    }
  }

  function openDialog() {
    save();
    programs = listPrograms(store);
    dialog.showModal();
  }

  function closeDialog() {
    if (dialog?.open) dialog.close();
  }

  function openProgram(id: string) {
    save();
    store.current = id;
    load(store.programs[id]);
    saveStore(storage(), store);
    closeDialog();
  }

  function deleteProgram(id: string) {
    store.programs = Object.fromEntries(
      Object.entries(store.programs).filter(([key]) => key !== id)
    );
    if (store.current === id) {
      store.current = null;
      const next = listPrograms(store)[0];
      if (next) {
        store.current = next.id;
        load(next);
      } else {
        newProgram();
      }
    }
    saveStore(storage(), store);
    programs = listPrograms(store);
  }

  function exportFile() {
    const current = currentProgram();
    if (!current) return;
    // micro:bit 1 is the file's program; micro:bit 2 goes in as its second program (SR-6).
    const one =
      active === 1
        ? { program: current, python: mode === 'python' ? typed : undefined }
        : slotProgram(other);
    const second = !two
      ? undefined
      : active === 2
        ? { program: current, python: mode === 'python' ? typed : undefined }
        : slotProgram(other);
    if (!one) return;
    downloadText(
      toFile(name, one.program, one.python, second ?? undefined),
      `${fileName(name)}${FILE_EXTENSION}`,
      'application/json'
    );
  }

  function slotProgram(slot: Slot | null): { program: Program; python?: string } | null {
    if (!slot) return null;
    try {
      return {
        program: parseProgram(withAi(fromBlockly(slot.workspace as Record<string, unknown>))),
        ...(slot.python === undefined ? {} : { python: slot.python })
      };
    } catch {
      return null;
    }
  }

  /** A unique name: "Blink a heart", then "Blink a heart 2", "Blink a heart 3"... */
  function uniqueName(wanted: string): string {
    const taken = new Set(Object.values(store.programs).map((p) => p.name.toLowerCase()));
    if (!taken.has(wanted.toLowerCase())) return wanted;
    for (let n = 2; ; n++) {
      const candidate = `${wanted} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  /**
   * "Open in code editor" on a lesson links here with the starter program in the link
   * (#open=<base64url file>), so it works offline. It opens as a new program in My programs,
   * checked like any imported file.
   */
  async function loadMachine(topic: string) {
    try {
      const res = await fetch(`/tryit/${topic}.json`);
      if (!res.ok) return;
      const { machine } = (await res.json()) as { machine?: Machine };
      drivenMachine = machine ?? null;
    } catch {
      // Offline and never seen: the editor works without it.
    }
  }

  function openFromLink() {
    // A mission on The Build's mission board (TB-4): "Play it → Simulator › <world>".
    const challenge = /^#world=([a-z]+(?:-[a-z]+)*)$/.exec(window.location.hash);
    if (challenge?.[1]) {
      const id = challenge[1];
      history.replaceState(null, '', window.location.pathname);
      shownWorld = id;
      mission = { from: 'challenge', goals: missionGoals({ world: id }) };
      showWorldSoon(id);
      openPanel();
      return;
    }
    // A lesson's link names the lesson (&from=, CE-3, CE-6), right after the program.
    const fromLesson = /&from=((?:p[1-3]|j)-[a-z]+-\d{2})(?=&|$)/.exec(window.location.hash);
    const hash = fromLesson
      ? window.location.hash.replace(fromLesson[0], '')
      : window.location.hash;
    const match =
      /^#open=([A-Za-z0-9_-]+)(?:&world=([a-z]+(?:-[a-z]+)*))?(?:&lesson=((?:p[1-3]|j)-[a-z]+-\d{2}))?(?:&stage=([1-4]))?(?:&checks=([a-z0-9.-]{1,80}))?(?:&machine=([a-z]+(?:-[a-z]+)*))?(?:&nugget=([a-z0-9~-]{1,200}))?$/.exec(
        hash
      );
    if (!match?.[1]) return;
    // A lesson with a robot world opens it in the Robot view (M4 spec FR-8).
    if (match[2]) {
      shownWorld = match[2];
      showWorldSoon(match[2]);
    }
    // A link that names a robot world or a machine opens the robot world panel with it (CE-8).
    if (match[2] || match[6]) openPanel();
    // A lesson whose motor turns a Try it machine (TI-16): the machine shows beside the micro:bit.
    if (match[6]) void loadMachine(match[6]);
    history.replaceState(null, '', window.location.pathname);
    try {
      const b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const opened = fromFile(new TextDecoder().decode(bytes));
      // A lesson that asks for code to be handed in (submissions §3.1): its program keeps versions.
      newProgram(
        opened.program,
        uniqueName(opened.name || t('code_default_name')),
        opened.python,
        opened.second,
        match[3],
        match[4] ? (Number(match[4]) as PythonStage) : undefined,
        match[5]
      );
      // A Nugget (NG-a): its three goals show beside the checks, with what this phone has reached.
      const found = nuggetsOn && match[7] && match[2] ? readNuggetParam(match[7], match[2]) : null;
      if (found && checks.length > 0) {
        nugget = found;
        nuggetResult = readResults(storage() ?? null)[found.id] ?? {
          tries: 0,
          works: false,
          short: false,
          maps: [],
          best: null
        };
        clockBest = readTimes(storage() ?? null)[found.id] ?? null;
        boardDone = readBoardDone(storage() ?? null).includes(found.id);
      }
      // The mission strip (CE-3) and, from a lesson, its own blocks first (CE-6).
      if (nugget)
        mission = { from: 'nugget', goals: missionGoals({ nugget: nugget.id, world: match[2] }) };
      else if (fromLesson) mission = { from: 'lesson', goals: missionGoals({ world: match[2] }) };
      if (fromLesson && workspace && mode === 'blocks')
        focus = lessonFocus(
          Blockly.serialization.workspaces.save(workspace),
          toolbox(extensions, aiLab && aiModel !== null)
        );
      if (mission) save();
      status = '';
    } catch {
      status = t('code_import_failed');
    }
  }

  /** "Use it in code" in an AI Lab trainer (AI-4): a new program with the model and a starter. */
  function openFromTrainer() {
    if (window.location.hash !== '#ai') return;
    history.replaceState(null, '', window.location.pathname);
    const sent = takeForCode(storage());
    if (!sent || !aiLab) return;
    if ('sender' in sent) newProgram(senderProgram(), uniqueName(sent.name));
    else newProgram(starterProgram(sent.model), uniqueName(sent.name));
  }

  async function importFile() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const opened = fromFile(await file.text());
      newProgram(
        opened.program,
        opened.name || file.name.replace(/\.rfa\.json$|\.json$/, ''),
        opened.python,
        opened.second
      );
      status = '';
    } catch {
      status = t('code_import_failed');
      closeDialog();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- The editor as a full-screen tool (code editor redesign CE-R1): the toolbar, the workspace with
     Undo, Redo and the gold Run floating over it, the drawer bar, and the sheets. -->
<div
  class="editor tool light-only"
  bind:this={editorRoot}
  data-testid="code-editor"
  data-ready={ready ? '' : undefined}
>
  <header class="toolbar">
    {#if !inLab}
      <a class="tb-button" href={`${langPrefix}/`} onclick={goBack} aria-label={t('code_back')}>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
        {@html editorIcon('back', 24)}
      </a>
    {/if}
    <button
      type="button"
      class="tb-name"
      onclick={renameProgram}
      aria-label={`${name}. ${t('code_rename')}`}
      data-testid="toolbar-name"
    >
      <span class="tb-title">{name}</span>
      <span class="tb-saved"><span aria-hidden="true">✓</span> {t(savedWords)}</span>
    </button>
    {#if canSend}
      <button
        type="button"
        class="tb-button"
        onclick={sendNow}
        aria-label={sendLabel}
        title={sendLabel}
        data-testid="toolbar-send"
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
        {@html editorIcon('usb', 24)}
      </button>
    {/if}
    <button
      type="button"
      class="tb-button"
      aria-label={t('code_more')}
      aria-haspopup="dialog"
      aria-expanded={moreOpen}
      onclick={() => (moreOpen = true)}
      data-testid="toolbar-more"
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
      {@html editorIcon('more', 24)}
    </button>
  </header>

  <div class="strips">
    {#if mission}
      <!-- The mission strip (CE-3): from a lesson, a Nugget or a challenge only. -->
      <section class="mission" aria-label={t('code_mission')} data-testid="mission-strip">
        <button
          type="button"
          class="mission-goal"
          class:whole={missionWhole}
          aria-expanded={missionWhole}
          onclick={() => (missionWhole = !missionWhole)}
        >
          <span class="visually-hidden">{t('code_mission')}:</span>
          <span class="goal-words">{missionWords}</span>
        </button>
        {#if pills.length}
          <ul class="pills" aria-label={t('code_mission_checks')}>
            {#each pills as pill (pill.key)}
              <li class="pill" data-done={pill.done} data-check={pill.key} title={pill.full}>
                <span aria-hidden="true">{pill.done ? '✓' : '○'}</span>
                <span>{pill.words}</span>
                <!-- The checks' full words are in the robot world panel; here, short. -->
                <span class="visually-hidden">
                  , {t(pill.done ? 'code_check_passed' : 'code_check_not_yet')}
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
    {#if stage || (aiLab && aiPhoneOnly)}
      <div class="notes">
        {#if stage}
          <p class="stage-note">{t(`code_stage_${STAGE_NAMES[stage]}`)}</p>
        {/if}
        {#if aiLab && aiPhoneOnly}
          <p class="note" data-testid="ai-phone-only">{t('code_ai_phone_only')}</p>
        {/if}
      </div>
    {/if}
  </div>

  <div class={['main', stage === 1 && 'side', (panelOpen || togetherOpen) && 'under-panel']}>
    <div
      id="panel-blocks"
      class="workspace"
      role="tabpanel"
      aria-labelledby="tab-blocks"
      hidden={tab !== 'blocks' && stage !== 1}
    >
      {#if mode === 'python' && stage === 2}
        <p class="notice">{t('code_stage_edit_blocks')}</p>
      {:else if mode === 'python'}
        <p class="notice">
          {t('code_python_mode_note')}
          <button type="button" class="plain" onclick={() => showTab('blocks')}>
            {t('code_back_to_blocks')}
          </button>
        </p>
      {/if}
      <div
        class="blockly"
        bind:this={host}
        data-guide="code-workspace"
        role="application"
        aria-label={t('code_workspace')}
      ></div>
      <!-- The block drawer's top (CE-6): Blockly's flyout shows the blocks under it. -->
      {#if drawer !== null}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="drawer-dim" style:bottom={`${drawerFlyout + 64}px`} onclick={closeDrawer}></div>
      {/if}
      <div
        class="drawer-head"
        role="dialog"
        aria-label={drawerTitle}
        hidden={drawer === null}
        style:bottom={`${drawerFlyout}px`}
        data-sheet="search"
        data-testid="block-drawer"
        onkeydown={(e) => {
          if (e.key === 'Escape') closeDrawer();
        }}
        onpointerdown={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).classList.contains('handle'))
            drawerPull = { y: e.clientY, at: e.timeStamp };
        }}
        onpointerup={(e) => {
          if (drawerPull && swipeCloses(e.clientY - drawerPull.y, e.timeStamp - drawerPull.at, 400))
            closeDrawer();
          drawerPull = null;
        }}
        onpointercancel={() => (drawerPull = null)}
      >
        <span class="handle" aria-hidden="true"></span>
        <h2 class="drawer-title">{drawerTitle}</h2>
        <label class="search" data-guide="code-search">
          <span class="visually-hidden">{t('code_search')}</span>
          <input
            type="search"
            placeholder={`${t('code_search')}…`}
            bind:this={searchBox}
            bind:value={search}
            oninput={() => {
              if (drawer !== 'search') drawer = 'search';
              onSearch();
            }}
          />
        </label>
        <button type="button" class="chip-button" onclick={showAll}>{t('code_drawer_all')}</button>
        <button
          type="button"
          class="round"
          aria-label={t('code_close')}
          onclick={closeDrawer}
          data-testid="drawer-close"
        >
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
          {@html editorIcon('close', 22)}
        </button>
      </div>
    </div>
    <div
      id="panel-python"
      class="python"
      data-guide="code-python"
      role="tabpanel"
      aria-labelledby="tab-python"
      hidden={tab !== 'python' && stage !== 1}
    >
      {#if mode === 'python'}
        {#if boards.length > 1}
          <p class="board">
            <label for="python-board">{t('code_board_label')}</label>
            <select id="python-board" bind:value={board}>
              {#each boards as b (b.id)}
                <option value={b.id}>{t(b.name)}</option>
              {/each}
            </select>
          </p>
          {#if boardProfile}
            <p class="note" data-testid="board-note">
              {t('code_board_screen_note').replace('{n}', screenPins)}
            </p>
          {/if}
        {/if}
        <label class="code-label" for="python-code">{t('code_python_typing')}</label>
        <div class="code-wrap" style:font-size={`${codeSize}rem`}>
          <div class="gutter" aria-hidden="true" bind:this={gutter}>
            {#each lineNumbers as n (n)}<span>{n}</span>{/each}
          </div>
          <textarea
            id="python-code"
            class="code"
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            bind:this={codeArea}
            bind:value={typed}
            oninput={() => {
              onTyping();
              noteCaret();
            }}
            onkeyup={noteCaret}
            onclick={noteCaret}
            onscroll={() => {
              if (gutter && codeArea) gutter.scrollTop = codeArea.scrollTop;
            }}
            onkeydown={onCodeKey}
            aria-describedby="python-keys python-problem"></textarea>
        </div>
        <p id="python-problem" class="code-problem" class:tip={problem?.tip} aria-live="polite">
          {problem ? describe(problem, t) : ''}
        </p>
        {#if suggestions.length}
          <div class="code-suggest" role="group" aria-label={t('code_suggestions')}>
            {#each suggestions as name (name)}
              <button
                type="button"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => applyEdit(complete(typed, selection()[0], name))}
              >
                {name}
              </button>
            {/each}
          </div>
        {/if}
        <div class="code-keys" role="toolbar" aria-label={t('code_keys_label')}>
          <button
            type="button"
            aria-label={t('code_key_unindent')}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => applyEdit(unindent(typed, ...selection()))}
          >
            ⇤
          </button>
          <button
            type="button"
            aria-label={t('code_key_indent')}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => applyEdit(indent(typed, ...selection()))}
          >
            ⇥
          </button>
          {#each KEYS as key (key.text)}
            <button
              type="button"
              onmousedown={(e) => e.preventDefault()}
              onclick={() => applyEdit(typeKey(typed, ...selection(), key))}
            >
              {key.text.trim()}
            </button>
          {/each}
          <button
            type="button"
            aria-label={t('code_key_smaller')}
            onclick={() => (codeSize = Math.max(0.75, codeSize - 0.15))}
          >
            A−
          </button>
          <button
            type="button"
            aria-label={t('code_key_bigger')}
            onclick={() => (codeSize = Math.min(1.5, codeSize + 0.15))}
          >
            A+
          </button>
        </div>
        <p id="python-keys" class="note">{t('code_python_keys')}</p>
        <div class="actions">
          <button type="button" class="secondary" onclick={copyPython}>{t('code_copy')}</button>
          <button type="button" class="plain" onclick={clearPython}>
            {t('code_clear_python')}
          </button>
          {#if stage < 2}
            <button type="button" class="plain" onclick={() => showTab('blocks')}>
              {t('code_back_to_blocks')}
            </button>
          {/if}
        </div>
      {:else}
        <p>{t('code_python_intro')}</p>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre tabindex="0"><code>{python}</code></pre>
        <div class="actions">
          <button type="button" class="secondary" onclick={copyPython}>{t('code_copy')}</button>
          {#if stage !== 1}
            <button type="button" class="plain" onclick={editAsPython}>
              {t('code_edit_python')}
            </button>
          {/if}
        </div>
      {/if}
    </div>
    <div class="switch" role="tablist" aria-label={t('code_title')} data-guide="code-tabs">
      <button
        type="button"
        role="tab"
        id="tab-blocks"
        hidden={stage >= 3}
        aria-selected={tab === 'blocks'}
        aria-controls="panel-blocks"
        onclick={() => showTab('blocks')}
      >
        {t('code_tab_blocks')}
      </button>
      <button
        type="button"
        role="tab"
        id="tab-python"
        aria-selected={tab === 'python'}
        aria-controls="panel-python"
        onclick={() => showTab('python')}
      >
        {t('code_tab_python')}
      </button>
    </div>

    <!-- Undo and Redo bottom left, Run bottom right, always in the same place (CE-5). -->
    <div class="floating" hidden={drawer !== null}>
      {#if tab === 'blocks' && mode === 'blocks'}
        <button
          type="button"
          class="round-48"
          aria-label={t('code_undo')}
          disabled={!canUndo}
          onclick={() => undo(false)}
        >
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
          {@html editorIcon('undo', 24)}
        </button>
        <button
          type="button"
          class="round-48"
          aria-label={t('code_redo')}
          disabled={!canRedo}
          onclick={() => undo(true)}
        >
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
          {@html editorIcon('redo', 24)}
        </button>
      {/if}
      <button
        type="button"
        class="run"
        onclick={() => void runProgram()}
        aria-keyshortcuts="Control+Enter"
        data-testid="run"
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
        {@html editorIcon('run', 24)}
        {t('code_run')}
      </button>
    </div>
    {#if progress !== null || status || boardTag}
      <div class="toast">
        {#if progress !== null}
          <progress max="100" value={progress} aria-label={t('code_progress')}>
            {progress}%
          </progress>
        {/if}
        {#if boardTag}
          <p class="note" data-testid="board-label">
            {t('code_board_tag').replace('{n}', boardTag)}
          </p>
        {/if}
      </div>
    {/if}
    <p class="status" role="status">{status}{progress !== null ? ` ${progress}%` : ''}</p>
  </div>

  <!-- The drawer bar (CE-6): a chip per category; a chip opens its blocks in the drawer. -->
  <div
    class="drawer-bar"
    role="group"
    aria-label={t('code_drawer_bar')}
    hidden={tab !== 'blocks' || mode !== 'blocks'}
  >
    <button
      type="button"
      class="chip"
      aria-pressed={drawer === 'search'}
      onclick={() => (drawer === 'search' ? closeDrawer() : openSearch())}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
      {@html editorIcon('search', 18)}
      {t('code_search')}
    </button>
    {#each chips as chip (chip.id)}
      <button
        type="button"
        class="chip"
        aria-pressed={drawer === chip.id}
        onclick={() => openChip(chip.id)}
        data-chip={chip.id}
      >
        <span class="swatch" aria-hidden="true" style:background-color={chip.colour}></span>
        {t(chip.label)}
      </button>
    {/each}
    {#if focused}
      <!-- The lesson-only blocks filter (CE-6): its categories first, then everything. -->
      <button
        type="button"
        class="chip"
        aria-describedby="focus-note"
        onclick={() => (showEverything = true)}
        data-testid="focus-all"
      >
        {t('code_focus_all')}
      </button>
      <span id="focus-note" class="visually-hidden">{t('code_focus_note')}</span>
    {/if}
  </div>

  <!-- The robot world panel (CE-8): opens with Run; the simulator loads the first time. -->
  <div data-sheet="robot" class="sheet-host">
    <Sheet
      id="robot"
      size="panel"
      modal={false}
      open={panelOpen}
      title={t('code_result_idle')}
      closeLabel={t('code_close')}
      onclose={() => (panelOpen = false)}
    >
      {#snippet heading()}
        <span data-testid="run-result">{t(resultTitle(runState, allTicked))}</span>
      {/snippet}
      <div class="panel-actions">
        <button
          type="button"
          class="run small"
          onclick={() => void runProgram()}
          data-testid="run-again"
          data-guide="sim-run"
        >
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
          {@html editorIcon('run', 20)}
          {t('code_run_again')}
        </button>
        <button type="button" class="secondary" onclick={onMyMicrobit}>
          {t('code_on_my_microbit')}
        </button>
        <button type="button" class="plain" onclick={() => (panelOpen = false)}>
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
          {@html editorIcon('down', 20)}
          {t('code_tab_blocks')}
        </button>
      </div>
      <p class="running-what" aria-live="polite">
        {mode === 'python' ? t('code_runs_python') : t('code_runs_blocks')}
      </p>
      {#if SimComp}
        {@const Sim = SimComp}
        <div class="sim-area" bind:this={simArea}>
          <Sim
            bind:this={sim}
            src={simulatorSrc}
            {labels}
            tool
            files={() => filesOf(1)}
            check={() => blocker(1)}
            onevent={checks.length ? onCheckEvent : undefined}
            onradio={(d) => relay(1, d)}
            onrun={() => sim2?.flash(true)}
            onstop={() => {
              sim2?.stop();
              runState = 'idle';
            }}
            onresult={(ok) => {
              recordRun(ok);
              runState = nextRunState(runState, { kind: 'runs', ok });
            }}
            ongoal={(done) => {
              runState = nextRunState(runState, { kind: 'goal', done });
              // A missed goal is a failed check: Bona says what to look at (CE-7).
              if (!done) bona = t('code_bona_missed');
            }}
            machine={drivenMachine}
            onboard={liveShare ? shareBoard : undefined}
            speak={robotSpeak}
            onproblem={(p) => {
              runProblem = p;
              // The error the run stopped on, as Bona's tip (CE-7, the Nuggets' words, NG-13).
              if (p && !p.tip) bona = describe(p, t);
            }}
            extras={extrasHost ?? null}
          />
        </div>
        {#if two}
          <p class="second-title">{t('code_microbit_n').replace('{n}', '2')}</p>
          <Sim
            bind:this={sim2}
            src={simulatorSrc}
            {labels}
            second
            tool
            files={() => filesOf(2)}
            check={() => blocker(2)}
            onradio={(d) => relay(2, d)}
            onrun={() => sim?.flash(true)}
            onstop={() => sim?.stop()}
            speak={robotSpeak}
            extras={extrasHost2 ?? null}
          />
        {/if}
      {:else}
        <p class="sim-wait">{t('code_world_loading')}</p>
      {/if}
      {#if checks.length}
        <section class="lesson-checks" aria-labelledby="lesson-checks-title">
          <h2 id="lesson-checks-title">{t('code_checks_title')}</h2>
          <ul>
            {#each checks as c (checkKey(c))}
              {@const done = ticked.includes(checkKey(c))}
              <li data-done={done}>
                <span aria-hidden="true">{done ? '✓' : '○'}</span>
                <span>{checkLabel(c)}</span>
                <span class="visually-hidden">
                  {t(done ? 'code_check_passed' : 'code_check_not_yet')}
                </span>
              </li>
            {/each}
          </ul>
          <p role="status">{allTicked ? t('code_checks_all') : ''}</p>
        </section>
      {/if}
      {#if nugget && nuggetResult && nuggetGoals}
        {@const goals = [
          { id: 'works', done: nuggetGoals.works, words: t('code_nugget_works') },
          {
            id: 'short',
            done: nuggetGoals.short,
            words: t('code_nugget_short').replace('{n}', String(nugget.short))
          },
          { id: 'every', done: nuggetGoals.everyMap, words: t('code_nugget_every_map') }
        ]}
        <section class="lesson-checks" aria-labelledby="nugget-title" data-testid="nugget-panel">
          <h2 id="nugget-title">{t('code_nugget_title')}</h2>
          {#if !nugget.ticks}
            {@const n = starsOf(nuggetResult, nugget)}
            <p class="nugget-stars" data-testid="nugget-stars" data-count={n}>
              <span aria-hidden="true">{'★'.repeat(n)}{'☆'.repeat(3 - n)}</span>
              {t('code_nugget_stars').replace('{n}', String(n))}
            </p>
          {/if}
          <ul>
            {#each goals as g (g.id)}
              <li data-done={g.done} data-goal={g.id}>
                <span aria-hidden="true">{g.done ? '✓' : '○'}</span>
                <span>{g.words}</span>
                <span class="visually-hidden">
                  {t(g.done ? 'code_nugget_done' : 'code_nugget_not_yet')}
                </span>
              </li>
            {/each}
          </ul>
          {#if bonaTip}
            <p class="nugget-bona" data-testid="nugget-bona">
              <strong>{t('code_nugget_bona')}:</strong>
              {bonaTip}
            </p>
          {/if}
          <p class="nugget-maps">{t('code_nugget_maps')}</p>
          <div class="nugget-map-buttons">
            {#each [nugget.world, ...nugget.maps] as w (w)}
              <button
                type="button"
                aria-pressed={shownWorld === w}
                onclick={() => tryNuggetMap(w)}
                data-testid="nugget-map"
              >
                {t(`world_${w.replace(/-/g, '_')}_name`)}
                {nuggetResult.maps.includes(w) ? ' ✓' : ''}
              </button>
            {/each}
          </div>
          <div class="nugget-clock" data-testid="nugget-clock">
            <p>{t('code_nugget_clock_intro')}</p>
            <button
              type="button"
              class="secondary"
              onclick={startClock}
              data-testid="nugget-clock-start"
            >
              {t('code_nugget_clock')}
            </button>
            <p role="status">
              {#if clockStart !== null}
                {t('code_nugget_clock_running')}
              {:else if clockTime !== null}
                {t('code_nugget_clock_time').replace('{t}', timeSaid(clockTime))}
              {/if}
            </p>
            {#if clockBest !== null}
              <p data-testid="nugget-clock-best">
                {t('code_nugget_clock_best').replace('{t}', timeSaid(clockBest))}
              </p>
            {/if}
          </div>
          <div class="nugget-board" data-testid="nugget-board">
            <h3>{t('code_nugget_board_title')}</h3>
            <p>{t('code_nugget_board_intro')}</p>
            {#if nugget.givenMap || nugget.givenPosts}
              <p>{t(nugget.givenMap ? 'code_nugget_board_maze' : 'code_nugget_board_posts')}</p>
            {/if}
            {#if mpWiring}
              <p data-testid="nugget-board-wiring">
                {t('code_nugget_board_wiring').replace('{n}', mpWiring)}
              </p>
            {/if}
            <p>{t('code_nugget_board_timing')}</p>
            {#if boardDone}
              <p data-testid="nugget-board-done">
                <span aria-hidden="true">✓</span>
                {t('code_nugget_board_done')}
              </p>
            {:else}
              <button
                type="button"
                class="secondary"
                onclick={() => {
                  if (!nugget) return;
                  markBoardDone(storage() ?? null, nugget.id);
                  boardDone = true;
                }}
                data-testid="nugget-board-mark"
              >
                {t('code_nugget_board_mark')}
              </button>
            {/if}
          </div>
          <p>
            <!-- A class's own Nugget (NG-h1, ids cn-…) has no page of its own: back to /nuggets/. -->
            <a
              href={nugget.id.startsWith('cn-')
                ? `${langPrefix}/nuggets/`
                : `${langPrefix}/nuggets/${nugget.id}/`}
            >
              {t('code_nugget_back')}
            </a>
          </p>
        </section>
      {/if}
    </Sheet>
  </div>

  <!-- More (CE-9): every other control of the editor, nothing dropped. -->
  <div data-sheet="more" class="sheet-host">
    <Sheet
      id="more"
      open={moreOpen}
      title={t('code_more')}
      closeLabel={t('code_close')}
      onclose={() => (moreOpen = false)}
    >
      <section class="more-group" aria-labelledby="more-program">
        <h3 id="more-program">{t('code_more_program')}</h3>
        <label class="name" data-guide="code-name">
          <span>{t('code_program_name')}</span>
          <input type="text" bind:value={name} oninput={rename} maxlength="60" />
        </label>
        <div class="actions" data-guide="code-actions">
          <button type="button" class="plain" onclick={openPrograms} data-guide="code-programs">
            {t('code_programs')}
          </button>
          <button type="button" class="primary" onclick={download} data-guide="code-download">
            {t(serialBoard ? 'code_download_main' : 'code_download_hex')}
          </button>
          {#if canSend}
            <button type="button" class="secondary" onclick={sendNow}>{sendLabel}</button>
          {/if}
          {#if handInLesson}
            <button type="button" class="secondary" onclick={handIn}>{t('code_hand_in')}</button>
          {/if}
        </div>
        {#if !hasUsb}
          <p class="note">{t('code_no_usb')}</p>
        {/if}
        {#if serialBoard && (hasSerial || hasUsb) && featureOn('send_to_microbit')}
          <BoardSetup {labels} profile={serialBoard} />
        {/if}
      </section>

      <section class="more-group" aria-labelledby="more-world">
        <h3 id="more-world">{t('code_more_world')}</h3>
        <div class="actions">
          <button type="button" class="secondary" onclick={openPanel}>
            {t('code_open_world')}
          </button>
        </div>
        {#if !SimComp}
          <!-- Sound and the sensors come with the simulator, loaded when first used (CE-13). -->
          <div class="actions">
            <button
              type="button"
              class="plain"
              onclick={() => void ensureSim().then(() => sim?.testSound())}
            >
              🔊 {t('sim_sound_test')}
            </button>
            <button type="button" class="plain" onclick={() => void ensureSim()}>
              {t('code_show_sensors')}
            </button>
          </div>
        {/if}
        <div class="extras" bind:this={extrasHost} data-testid="more-sensors"></div>
        {#if two}
          <p class="second-title">{t('code_microbit_n').replace('{n}', '2')}</p>
          <div class="extras" bind:this={extrasHost2}></div>
        {/if}
      </section>

      <section class="more-group" aria-labelledby="more-microbits">
        <h3 id="more-microbits">{t('code_microbits')}</h3>
        {#if two}
          <div class="boards" role="group" aria-label={t('code_microbits')}>
            {#each [1, 2] as const as n (n)}
              <button
                type="button"
                class="board-tab"
                aria-pressed={active === n}
                onclick={() => switchTo(n)}
              >
                {t('code_microbit_n').replace('{n}', String(n))}
              </button>
            {/each}
          </div>
          <fieldset class="target">
            <legend>{t('code_which_microbit')}</legend>
            {#each [1, 2] as const as n (n)}
              <label>
                <input type="radio" name="target" value={n} bind:group={target} />
                {t('code_microbit_n').replace('{n}', String(n))}
              </label>
            {/each}
          </fieldset>
          <button type="button" class="plain" onclick={removeSecond}>
            {t('code_second_remove')}
          </button>
        {:else}
          <button type="button" class="plain" onclick={addSecond}>{t('code_second_add')}</button>
        {/if}
      </section>

      <section class="more-group" aria-labelledby="more-settings">
        <h3 id="more-settings">{t('code_more_settings')}</h3>
        {#if !voiceOff && voice.available}
          <label class="toggle">
            <input
              type="checkbox"
              checked={sayBlocks}
              onchange={(e) => setSayBlocks(e.currentTarget.checked)}
            />
            <span>{t('code_say_blocks')}</span>
          </label>
        {/if}
        <label class="toggle">
          <input
            type="checkbox"
            checked={talkTabs}
            onchange={(e) => setTalkTabs(e.currentTarget.checked)}
          />
          <span>{t('code_radio_tabs')}</span>
        </label>
        {#if studioNear}
          <label class="toggle">
            <input type="checkbox" bind:checked={liveShare} onchange={() => shareLive()} />
            <span>{t('code_live_share')}</span>
          </label>
        {/if}
      </section>

      {#if canBuildTogether}
        <section class="more-group">
          <button
            type="button"
            class="secondary together-open"
            onclick={() => {
              moreOpen = false;
              togetherOpen = true;
              if (!together) openTogether();
            }}
          >
            {t('rooms_title')}
          </button>
        </section>
      {/if}

      <section class="more-group" aria-labelledby="more-help">
        <h3 id="more-help">{t('code_more_help')}</h3>
        {#if GuideHelp && ((codeHelp && codeHelp.howTo.length) || (simReady && simHelp && simHelp.howTo.length))}
          <!-- The editor's Help and the simulator's (guides GD-d1, GD-d2). Their bubbles go on the
               page itself, as a step may close this sheet to show its control. -->
          <div class="guide-row">
            {#if codeHelp && codeHelp.howTo.length}
              <GuideHelp
                tool="code"
                guides={codeHelp.howTo}
                words={codeHelp.howToWords}
                tour={false}
                counts={codeHelp.counts}
                scope={editorRoot}
                reveal={revealForGuide}
                layer={guideOnBody}
                voice={codeHelp.voice}
              />
            {/if}
            {#if simReady && simHelp && simHelp.howTo.length}
              <GuideHelp
                tool="sim"
                guides={simHelp.howTo}
                words={simHelp.howToWords}
                tour={simHelp.tour}
                tourOnTouch
                counts={simHelp.counts}
                scope={simArea}
                find={editorRoot}
                reveal={revealForGuide}
                layer={guideOnBody}
                voice={simHelp.voice}
              />
            {/if}
          </div>
        {/if}
        <div class="help-extra" use:helpHere={helpExtra}></div>
        <!-- Junior (Grades R–2) is its own page, so this is a link (ADR-0019). -->
        <p><a class="junior-link" href={juniorHref}>{t('code_tab_junior')}</a></p>
      </section>
    </Sheet>
  </div>

  <!-- The long-press menu on a block (CE-11). -->
  {#if blockMenu}
    {@const can = blockMenu.can}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="menu-catch" onclick={closeBlockMenu}></div>
    <div
      class="block-menu"
      role="menu"
      aria-label={t('code_block_menu')}
      tabindex="-1"
      bind:this={blockMenuBox}
      style:left={`${blockMenu.x}px`}
      style:top={`${blockMenu.y}px`}
      data-testid="block-menu"
    >
      <button
        type="button"
        role="menuitem"
        disabled={!can.duplicate}
        onclick={() => onBlockMenu('duplicate')}
      >
        {t('code_block_duplicate')}
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!can.delete}
        onclick={() => onBlockMenu('delete')}
      >
        {t('code_block_delete')}
      </button>
      <button type="button" role="menuitem" disabled={!can.up} onclick={() => onBlockMenu('up')}>
        {t('code_block_up')}
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!can.down}
        onclick={() => onBlockMenu('down')}
      >
        {t('code_block_down')}
      </button>
    </div>
  {/if}

  <!-- Bona's tip (CE-7): above the controls, or above the robot world panel when it is open. -->
  {#if bona}
    <div class={['bona', panelOpen && 'over-panel']} role="status" data-testid="bona-toast">
      <span class="char-ent seen bona-ent" aria-hidden="true" use:entrance={'bona-tip'}>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own art file -->
        {@html BONA}
      </span>
      <p><strong>{t('code_nugget_bona')}:</strong> {bona}</p>
      <button
        type="button"
        class="round"
        aria-label={t('code_bona_close')}
        onclick={() => (bona = null)}
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own brand icon files -->
        {@html editorIcon('close', 20)}
      </button>
    </div>
  {/if}

  <!-- Send to micro:bit (CE-10): four steps, ticked off as they finish, one gold button. -->
  <div data-sheet="send" class="sheet-host">
    <Sheet
      id="send"
      open={sendOpen}
      title={serialBoard
        ? t('code_send_title_board').replace('{n}', boardName)
        : t('code_send_title')}
      closeLabel={t('code_close')}
      onclose={() => (sendOpen = false)}
    >
      {@const at = SEND_STEPS.indexOf(sendStep)}
      <ol class="send-steps">
        {#each SEND_STEPS as step, i (step)}
          {@const done = i < at || (step === 'done' && sendStep === 'done')}
          <li
            data-step={step}
            data-done={done}
            aria-current={step === sendStep ? 'step' : undefined}
          >
            <span class="send-mark" aria-hidden="true">{done ? '✓' : i + 1}</span>
            <span>
              {stepWords(step)}
              {#if done}<span class="visually-hidden">: {t('code_send_done_mark')}</span>{/if}
            </span>
          </li>
        {/each}
      </ol>
      {#if sendStep === 'sending' || (sendStep === 'done' && progress !== null)}
        <progress
          class="send-progress"
          max="100"
          value={progress ?? 100}
          aria-label={t('code_progress')}
        >
          {progress ?? 100}%
        </progress>
      {/if}
      {#if sendError}
        <p class="send-error" role="alert" data-testid="send-error">{sendError}</p>
      {/if}
      <div class="send-actions">
        <button
          type="button"
          class="run small"
          disabled={sendStep === 'sending'}
          onclick={() => void sendGo()}
          data-testid="send-go"
        >
          {#if sendStep === 'plug'}
            {sendError ? t('code_send_again') : t('code_send_next')}
          {:else if sendStep === 'connect'}
            {sendError ? t('code_send_again') : t('code_send_connect')}
          {:else if sendStep === 'sending'}
            {t('code_send_busy')}
          {:else}
            {t('code_send_finish')}
          {/if}
        </button>
        {#if sendError}
          <button
            type="button"
            class="secondary"
            onclick={sendDownload}
            data-testid="send-download"
          >
            {t(serialBoard ? 'code_send_main_instead' : 'code_send_hex_instead')}
          </button>
        {/if}
      </div>
      {#if sendError && !serialBoard}
        <p class="note">{t('code_send_hex_help')}</p>
      {/if}
    </Sheet>
  </div>

  {#if together}
    {@const Panel = together}
    <div data-sheet="together" class="sheet-host">
      <Sheet
        id="together"
        size="panel"
        modal={false}
        titleHidden
        open={togetherOpen}
        title={t('rooms_title')}
        closeLabel={t('code_close')}
        onclose={() => (togetherOpen = false)}
      >
        <Panel
          {labels}
          workspace={() => workspace}
          newCopy={() => newProgram(NEW_PROGRAM, t('rooms_copy_name'))}
          run={() => void runProgram()}
          changed={() => {
            refresh();
            scheduleSave();
            scheduleSimulator();
          }}
          qr={roomQr}
          onclose={() => {
            together = null;
            togetherOpen = false;
          }}
        />
      </Sheet>
    </div>
  {/if}
</div>

<dialog bind:this={dialog} class="light-only" aria-labelledby="programs-title">
  <h2 id="programs-title">{t('code_programs')}</h2>
  <p class="note">{t('code_saved_here')}</p>
  <PhoneOnlyNote text={t('phone_only_text')} link={t('phone_only_link')} />
  <ul class="list">
    {#each programs as saved (saved.id)}
      <li>
        <span>{saved.name}</span>
        <button type="button" class="plain" onclick={() => openProgram(saved.id)}>
          {t('code_open')}
        </button>
        <button type="button" class="plain" onclick={() => deleteProgram(saved.id)}>
          {t('code_delete')}
        </button>
      </li>
    {/each}
  </ul>
  <div class="actions">
    <button type="button" class="primary" onclick={startNew}>{t('code_new')}</button>
    <button type="button" class="secondary" onclick={exportFile}>{t('code_export')}</button>
    <label class="file plain">
      {t('code_import')}
      <input
        type="file"
        accept=".json,application/json"
        bind:this={fileInput}
        onchange={importFile}
      />
    </label>
    <button type="button" class="plain" onclick={closeDialog}>{t('code_close')}</button>
  </div>
</dialog>

<style>
  /* Bona beside the words (CHAR-ENT, character/bona.ts). */
  .bona-ent {
    flex: none;
    display: inline-block;
    inline-size: 34px;
  }
  .bona-ent :global(svg) {
    display: block;
    inline-size: 100%;
    block-size: auto;
    overflow: visible;
  }

  /* The editor as a full-screen tool (code editor redesign CE-R1), in brand colours: a petrol
     toolbar, the grey dotted workspace, the gold Run, white drawer bar. The blocks keep their
     MakeCode-style category colours (owner decision 2026-11-22, orange replaced 2026-12-07). */
  .editor {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    block-size: 100dvh;
    overflow: hidden;
    background: var(--color-bg);
    color: var(--color-text);
  }
  .toolbar {
    grid-row: 1;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-block-size: 56px;
    padding-inline: 0.25rem;
    background: var(--color-banner-schools);
    color: var(--color-on-banner);
  }
  .tb-button,
  .tb-name {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 48px;
    min-block-size: 48px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-decoration: none;
  }
  .tb-name {
    flex: 1;
    min-inline-size: 0;
    flex-direction: column;
    align-items: flex-start;
    padding-inline: 0.5rem;
    line-height: 1.2;
    text-align: start;
  }
  .tb-title {
    max-inline-size: 100%;
    overflow: hidden;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tb-saved {
    font-size: 0.75rem;
  }
  .tb-button:focus-visible,
  .tb-name:focus-visible {
    outline: 3px solid var(--color-on-banner);
    outline-offset: -3px;
  }
  .run :global(svg polygon) {
    fill: currentColor;
  }
  .strips {
    grid-row: 2;
  }
  /* The mission strip (CE-3): 52 px, gold wash, the goal on the left, the checks as pills. */
  .mission {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 52px;
    padding-inline: 0.75rem 0.5rem;
    background: var(--color-gold-wash);
    color: var(--color-on-gold);
    border-block-end: 1px solid var(--color-gold-tint);
  }
  .mission-goal {
    flex: 1 1 40%;
    min-inline-size: 0;
    min-block-size: 44px;
    padding: 0.25rem 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
  }
  .goal-words {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  .whole .goal-words {
    display: block;
    -webkit-line-clamp: unset;
    line-clamp: none;
  }
  .mission-goal:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .pills {
    flex: 0 1 auto;
    display: flex;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    overflow-x: auto;
    list-style: none;
    scrollbar-width: none;
  }
  .pill {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-block-size: 32px;
    padding-inline: 0.5rem 0.625rem;
    border: 1px solid var(--color-accent);
    border-radius: 16px;
    background: var(--color-surface);
    color: var(--color-link);
    font-size: 0.8125rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .pill[data-done='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  /* The selected block's gold ring (CE-11), with a thin ink edge so it shows on any colour. */
  .tool :global(.blocklySelected > .blocklyPath.blocklyPathSelected),
  .tool :global(.rfaPicked > .blocklyPath) {
    stroke: var(--color-gold);
    stroke-width: 5px;
    filter: drop-shadow(0 0 1px var(--color-on-gold));
  }
  /* The long-press menu on a block (CE-11). */
  .menu-catch {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .block-menu {
    position: fixed;
    z-index: 41;
    display: flex;
    flex-direction: column;
    min-inline-size: 200px;
    padding: 0.25rem;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    box-shadow: 0 4px 16px color-mix(in srgb, var(--color-on-soft) 30%, transparent);
  }
  .block-menu button {
    min-block-size: 48px;
    padding-inline: 1rem;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .block-menu button:disabled {
    color: var(--color-muted);
    cursor: default;
  }
  .block-menu button:not(:disabled):hover,
  .block-menu button:focus-visible {
    background: var(--color-tint);
    color: var(--color-on-tint);
    outline: none;
  }
  .block-menu button:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: -3px;
  }
  /* Bona's tip (CE-7): above Run and the drawer bar, or above the robot world panel. */
  .bona {
    position: fixed;
    z-index: 35;
    inset-inline: 0.75rem;
    inset-block-end: calc(76px + 60px + 1.5rem);
    max-inline-size: 38rem;
    margin-inline: auto;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.25rem 0.5rem 0.875rem;
    border-radius: 12px;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--color-on-soft) 30%, transparent);
  }
  .bona.over-panel {
    inset-block-end: calc(min(430px, 85dvh) + 0.5rem);
  }
  .bona p {
    flex: 1;
    margin: 0;
    padding-block: 0.375rem;
    font-size: 0.9375rem;
  }
  .bona .round {
    color: var(--color-on-gold);
  }
  /* The send sheet (CE-10). */
  .send-steps {
    display: grid;
    gap: 0.5rem;
    margin: 0 0 0.75rem;
    padding: 0;
    list-style: none;
  }
  .send-steps li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-block-size: 44px;
    color: var(--color-muted);
  }
  .send-steps li[aria-current='step'],
  .send-steps li[data-done='true'] {
    color: var(--color-text);
  }
  .send-steps li[aria-current='step'] {
    font-weight: 700;
  }
  .send-mark {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 32px;
    block-size: 32px;
    border: 2px solid var(--color-control);
    border-radius: 16px;
    font-weight: 700;
  }
  [data-done='true'] > .send-mark {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  [aria-current='step'] > .send-mark {
    border-color: var(--color-accent);
    color: var(--color-link);
  }
  .send-progress {
    inline-size: 100%;
    block-size: 12px;
    margin-block-end: 0.75rem;
    accent-color: var(--color-accent);
  }
  .send-error {
    margin: 0 0 0.75rem;
    padding: 0.5rem 0.75rem;
    border-inline-start: 4px solid var(--color-error);
    background: var(--color-surface-2);
    color: var(--color-text);
  }
  .send-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .send-actions .run {
    margin-inline-start: 0;
  }
  .run:disabled {
    opacity: 0.7;
    cursor: default;
  }
  .notes {
    padding: 0.25rem 1rem;
    background: var(--color-gold-tint);
    color: var(--color-on-gold);
  }
  .notes p {
    margin: 0;
    font-size: 0.875rem;
  }
  /* The workspace fills the rest of the screen; the switch and the buttons float over it. */
  /* Its own layer: Blockly's scrollbars (z 20) and flyout (25, 30) stay under the floating
     controls, and the whole workspace stays under the sheets. */
  .main {
    grid-row: 3;
    position: relative;
    isolation: isolate;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .switch {
    position: absolute;
    z-index: 50;
    inset-block-start: 0.5rem;
    inset-inline-end: 0.5rem;
    display: flex;
    border-radius: 22px;
    box-shadow: 0 1px 4px color-mix(in srgb, var(--color-on-soft) 25%, transparent);
  }
  .switch button {
    min-block-size: 44px;
    padding-inline: 0.875rem;
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }
  .switch button:first-child {
    border-radius: 22px 0 0 22px;
  }
  .switch button:last-child {
    border-radius: 0 22px 22px 0;
  }
  .switch button:only-child {
    border-radius: 22px;
  }
  .switch button[aria-selected='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .floating {
    position: absolute;
    z-index: 50;
    inset-inline: 0.75rem;
    inset-block-end: 0.75rem;
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
    pointer-events: none;
  }
  .floating[hidden] {
    display: none;
  }
  .floating > * {
    pointer-events: auto;
  }
  .round-48 {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 48px;
    block-size: 48px;
    border: 1px solid var(--color-border);
    border-radius: 24px;
    background: var(--color-surface);
    color: var(--color-link);
    box-shadow: 0 1px 4px color-mix(in srgb, var(--color-on-soft) 25%, transparent);
    cursor: pointer;
  }
  .round-48:disabled {
    color: var(--color-muted);
    cursor: default;
  }
  /* The gold Run, 60 px tall, always bottom right (CE-5). */
  .run {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 60px;
    margin-inline-start: auto;
    padding-inline: 1.25rem 1.5rem;
    border: none;
    border-radius: 30px;
    background: var(--color-gold);
    color: var(--color-on-gold);
    font: inherit;
    font-size: 1.125rem;
    font-weight: 700;
    box-shadow: 0 2px 6px color-mix(in srgb, var(--color-on-soft) 30%, transparent);
    cursor: pointer;
  }
  .run.small {
    min-block-size: 48px;
    margin-inline-start: 0;
    font-size: 1rem;
  }
  .run:focus-visible,
  .round-48:focus-visible,
  .chip:focus-visible,
  .round:focus-visible,
  .chip-button:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .toast {
    position: absolute;
    z-index: 51;
    inset-inline: 1rem;
    inset-block-end: 5.5rem;
  }
  .status {
    position: absolute;
    z-index: 51;
    inset-inline: 1rem;
    inset-block-end: 5rem;
    margin: 0;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    background: var(--color-ink);
    color: var(--color-on-ink);
    font-size: 0.875rem;
  }
  .toast:has(+ .status:not(:empty)) {
    inset-block-end: 8rem;
  }
  /* The drawer bar (CE-6): white, chips scrolling sideways. */
  .drawer-bar {
    grid-row: 4;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 76px;
    padding-inline: 0.5rem;
    overflow-x: auto;
    border-block-start: 1px solid var(--color-border);
    background: var(--color-surface);
    scrollbar-width: thin;
  }
  .drawer-bar[hidden] {
    display: none;
  }
  .chip {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 48px;
    padding-inline: 0.75rem 1rem;
    border: 1px solid var(--color-border);
    border-radius: 24px;
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    font-size: 0.9rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .chip[aria-pressed='true'] {
    border-color: var(--color-accent);
    background: var(--color-tint);
    color: var(--color-on-tint);
  }
  .swatch {
    inline-size: 1rem;
    block-size: 1rem;
    border-radius: 4px;
  }
  /* The block drawer's top; Blockly's flyout is its lower part (CE-6). */
  .drawer-dim {
    position: absolute;
    z-index: 50;
    inset-inline: 0;
    inset-block-start: 0;
    background: color-mix(in srgb, var(--color-on-soft) 40%, transparent);
  }
  .drawer-head {
    position: absolute;
    z-index: 50;
    inset-inline: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    min-block-size: 64px;
    padding: 0.75rem 0.25rem 0.25rem 0.75rem;
    border-radius: 16px 16px 0 0;
    background: var(--color-surface);
    box-shadow: 0 -4px 12px color-mix(in srgb, var(--color-on-soft) 20%, transparent);
  }
  .drawer-head[hidden] {
    display: none;
  }
  .drawer-head .handle {
    position: absolute;
    inset-block-start: 6px;
    inset-inline-start: calc(50% - 20px);
    inline-size: 40px;
    block-size: 4px;
    border-radius: 2px;
    background: var(--color-control);
  }
  .drawer-title {
    margin: 0;
    font-size: 1rem;
  }
  .search {
    flex: 1 1 8rem;
    min-inline-size: 6rem;
  }
  .search input {
    inline-size: 100%;
    min-block-size: 44px;
    padding-inline: 0.5rem;
    border: 1px solid var(--color-control);
    border-radius: 8px;
    font: inherit;
    font-size: 0.9rem;
  }
  .search input:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 1px;
  }
  .chip-button {
    min-block-size: 44px;
    padding-inline: 0.75rem;
    border: 1px solid var(--color-accent);
    border-radius: 22px;
    background: var(--color-surface);
    color: var(--color-link);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }
  .round {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 48px;
    block-size: 48px;
    border: none;
    border-radius: 24px;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }
  /* Blockly's own category list is hidden: the drawer bar stands in for it. */
  .tool :global(.blocklyToolbox) {
    display: none !important;
  }
  /* The bin and the zoom buttons sit above the floating Run (CE-5), not under it. */
  .tool :global(.blocklyZoom),
  .tool :global(.blocklyTrash) {
    translate: 0 -76px;
  }
  .sheet-host {
    display: contents;
  }
  .panel-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-block-end: 0.5rem;
  }
  .panel-actions button {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding-inline: 0.75rem;
    font-size: 0.9rem;
  }
  .more-group {
    display: grid;
    gap: 0.5rem;
    padding-block: 0.75rem;
    border-block-end: 1px solid var(--color-border);
  }
  .more-group:last-child {
    border-block-end: none;
  }
  .more-group h3 {
    margin: 0;
    font-size: 0.95rem;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-block-size: 48px;
    font-size: 0.95rem;
  }
  .toggle input {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    accent-color: var(--color-accent);
  }
  .boards {
    display: flex;
    gap: 0.5rem;
  }
  .board-tab {
    min-block-size: 44px;
    padding-inline: 1rem;
    border: 1px solid var(--color-accent);
    border-radius: 8px;
    background: var(--color-surface);
    color: var(--color-link);
    font: inherit;
    font-weight: 600;
  }
  .board-tab[aria-pressed='true'] {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .target {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    margin: 0;
    border: 1px solid var(--color-border);
    border-radius: 8px;
  }
  .target label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 44px;
  }
  .junior-link {
    display: inline-flex;
    align-items: center;
    min-block-size: 44px;
    padding-inline: 0.75rem;
    font-weight: 700;
    color: var(--color-on-gold);
    background: var(--color-gold);
    border-radius: 6px;
    text-decoration: none;
  }
  .second-title {
    margin: 0.5rem 0 0;
    font-weight: 600;
  }
  .help-extra :global(p) {
    margin: 0 0 0.5rem;
  }
  .workspace,
  .python {
    position: absolute;
    inset: 0;
  }
  /* Python pathway stage 1 (Read): the blocks above, the Python they make below. */
  .main.side .workspace {
    inset: 0 0 45% 0;
  }
  .main.side .python {
    inset: 55% 0 0 0;
    border-top: 1px solid var(--color-border);
  }
  .stage-note {
    flex-basis: 100%;
    margin: 0;
    font-size: 0.875rem;
    text-align: center;
  }
  .workspace[hidden],
  .python[hidden] {
    display: none;
  }
  .workspace {
    display: flex;
    flex-direction: column;
  }
  .blockly {
    flex: 1;
    min-block-size: 0;
    inline-size: 100%;
    background: var(--color-surface-2);
  }
  /* The dotted grey workspace (CE-4): Blockly's grid, drawn as dots. */
  .tool :global(.blocklyMainBackground) {
    stroke: none;
  }
  progress {
    inline-size: 100%;
    block-size: 0.75rem;
    margin-block-start: 0.5rem;
    accent-color: var(--color-accent);
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  /* MakeCode-style toolbox: white, a coloured bar, an icon and a coloured name per category. */
  :global(.blocklyToolbox) {
    background: var(--color-surface);
  }
  :global(.rfaCategory) {
    min-block-size: 2.5rem;
  }
  :global(.rfaIcon) {
    display: inline-block;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    margin-inline: 0.25rem 0.5rem;
    background-position: center;
    background-repeat: no-repeat;
    background-size: contain;
    vertical-align: middle;
  }
  :global(.rfaLabel) {
    font-weight: 600;
  }
  .running-what {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 600;
    text-align: center;
  }
  .notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0.5rem 1rem;
    background: var(--color-gold-tint);
    font-size: 0.875rem;
  }
  .code-label {
    display: block;
    margin-block-end: 0.25rem;
    font-weight: 600;
  }
  .code-wrap {
    display: flex;
    border: 1px solid var(--color-control);
    border-radius: 6px;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
    line-height: 1.5;
  }
  .gutter {
    display: flex;
    flex-direction: column;
    flex: none;
    min-inline-size: 2.25em;
    max-block-size: 18rem;
    overflow: hidden;
    padding: 0.75rem 0.375rem;
    border-inline-end: 1px solid var(--color-border);
    background: var(--color-surface-2);
    color: var(--color-muted);
    text-align: end;
    user-select: none;
  }
  .lesson-checks h2 {
    margin: 0.75rem 0 0;
    font-size: 1rem;
  }
  .lesson-checks ul {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 0.25rem;
  }
  .lesson-checks li {
    display: grid;
    grid-template-columns: 1.25rem minmax(0, 1fr);
    gap: 0.25rem;
  }
  .lesson-checks li[data-done='true'] {
    color: var(--color-link);
    font-weight: 600;
  }
  .lesson-checks p {
    margin: 0.25rem 0 0;
    font-weight: 600;
  }
  .lesson-checks p:empty {
    display: none;
  }
  .nugget-board h3 {
    margin: 0.75rem 0 0;
    font-size: 1rem;
  }
  .nugget-board p {
    font-weight: 400;
  }
  .nugget-map-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .code-problem {
    margin: 0.25rem 0 0;
    color: var(--color-error);
    font-weight: 600;
  }
  .code-problem:empty {
    display: none;
  }
  .code-problem.tip {
    color: inherit;
    font-weight: 400;
  }
  .code-keys,
  .code-suggest {
    display: flex;
    gap: 0.25rem;
    overflow-x: auto;
    padding-block: 0.375rem;
  }
  .code-keys button,
  .code-suggest button {
    flex: none;
    min-inline-size: 2.75rem;
    min-block-size: 2.75rem;
    padding: 0 0.5rem;
    border: 1px solid var(--color-control);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-text);
    font-family: ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
    font-size: 1rem;
    white-space: pre;
  }
  .code {
    flex: 1;
    min-inline-size: 0;
    inline-size: 100%;
    block-size: 18rem;
    min-block-size: 18rem;
    padding: 0.75rem;
    border: 0;
    border-radius: 0 6px 6px 0;
    font: inherit;
    line-height: 1.5;
    tab-size: 4;
    white-space: pre;
  }
  .code:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .python .actions {
    margin-block-start: 0.5rem;
  }
  /* The Python scrolls clear of the floating Run (CE-5), and of the robot world panel (CE-8). */
  .main .python {
    padding-block-end: 6rem;
  }
  /* With the robot world panel up, the Python can still be scrolled clear of it (CE-8). */
  .under-panel .python {
    padding-block-end: calc(min(430px, 85dvh) + 1rem);
  }
  .python {
    overflow: auto;
    padding: var(--space-4, 1rem);
    background: var(--color-surface);
  }
  .python pre {
    margin: 0 0 var(--space-4, 1rem);
    padding: var(--space-4, 1rem);
    border-radius: 6px;
    background: var(--color-surface-2);
    overflow: auto;
    font-size: 0.9rem;
    line-height: 1.5;
  }
  /* Holds the simulator's place for the moment before it joins (PERF-1). */
  /* Help sits at the simulator's end; each menu opens from the row's end, over the simulator,
     never off screen. */
  .guide-row {
    position: relative;
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .guide-row :global(.guide-help) {
    position: static;
  }
  .sim-wait {
    min-block-size: 15rem;
  }
  .name {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-block-end: var(--space-2, 0.5rem);
    font-size: 0.875rem;
  }
  .name input {
    min-block-size: 40px;
    padding-inline: 0.5rem;
    border: 1px solid var(--color-control);
    border-radius: 6px;
    font: inherit;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2, 0.5rem);
  }
  button.primary,
  button.secondary,
  button.plain,
  .file {
    min-block-size: 44px;
    padding-inline: var(--space-4, 1rem);
    border-radius: 6px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .primary {
    border: none;
    color: var(--color-on-accent);
  }
  .primary {
    flex: 1 1 auto;
    background: var(--color-accent);
  }
  .primary:hover {
    background: var(--color-link);
  }
  .secondary {
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
  }
  .secondary:hover {
    background: var(--color-surface-2);
  }
  .plain,
  .file {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--color-accent);
    background: var(--color-surface);
    color: var(--color-link);
  }
  .file input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    opacity: 0;
  }
  .file:focus-within {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  button:focus-visible,
  .name input:focus-visible {
    outline: 3px solid var(--color-focus);
    outline-offset: 2px;
  }
  .note,
  .status {
    margin: var(--space-2, 0.5rem) 0 0;
    font-size: 0.875rem;
  }
  .status:empty {
    display: none;
  }
  dialog {
    inline-size: min(32rem, calc(100vw - 2rem));
    padding: var(--space-4, 1rem);
    border: none;
    border-radius: 8px;
    background: var(--color-bg);
    color: var(--color-text);
  }
  dialog::backdrop {
    background: color-mix(in srgb, var(--color-on-soft) 40%, transparent);
  }
  dialog h2 {
    margin-block-start: 0;
  }
  .list {
    margin: var(--space-4, 1rem) 0;
    padding: 0;
    list-style: none;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: var(--space-2, 0.5rem);
    padding-block: 0.25rem;
    border-block-end: 1px solid var(--color-border);
  }
  .list li span {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .board {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin: 0 0 0.5rem;
  }
</style>
