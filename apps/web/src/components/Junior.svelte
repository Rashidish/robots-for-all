<script lang="ts">
  // Junior (Grades R–2; spec docs/specs/junior.md, ADR-0019): a tap-to-add row of picture cards
  // that drives a robot on a grid. Tap a picture to add it; tap a card in the row to take it out.
  // A repeat number goes under the last card, as CAPS shows it (FR-11): tap the arrow, then "×3".
  // No dragging and no reading: every block has a picture, a colour and a spoken name. The program
  // runs one step at a time with the current block lit up (FR-3). Stars are kept on this phone.
  import JuniorGuide from './JuniorGuide.svelte';
  // Bona points beside the guide's finger (JT-9, JT-d).
  import { BONA } from '../character/bona';
  import type { JuniorPageGuide } from '../junior/guide';
  import { onMount } from 'svelte';
  import JuniorTryPanel from './JuniorTryPanel.svelte';
  import { addGrownWays, gateLocks } from '../access/gate-start';
  import type { JuniorGateSetup } from '../access/junior-gate';
  import { browserClock, browserLog, browserSpeaker, oneVoice } from '../junior/one-voice';
  import { clipSpeaker, type PageVoice } from '../voice/clip-speaker';
  import { voiceOffForMe } from '../voice/module';
  import { canPlayOpus } from '../voice/opus';
  import {
    type Action,
    type Block,
    cardCount,
    cellName,
    isRepeat,
    MAX_BLOCKS,
    type Mission,
    MOVES,
    parseCell,
    type Run,
    runJunior,
    startState,
    cardBlocks,
    cardsLeft,
    chooseAnswer,
    checkPattern,
    parsonsLeft,
    predictAnswer
  } from '../../../../packages/sim/src/junior';
  import {
    BLOCK_ICON,
    CLEAR_ICON,
    cardStyle,
    PLAY_ICON,
    ROCK_ICON,
    COLLECT_ICON,
    FIRE_ICON,
    LOG_ICON,
    SPEAK_ICON,
    START_ICON,
    STAR_ICON,
    THEME,
    UNDO_ICON,
    BIG_ICON,
    PAIRS_ICON
  } from '../junior/icons';

  interface Props {
    labels: Record<string, string>;
    missions: Mission[];
    language: string;
    /**
     * Voice VO-c1: the voice module's site switch, and the reviewed phrase recordings in the
     * page's language (played before the phone's voice; `ai` when made with AI).
     */
    voice?: PageVoice;
    /** The picture guide (guides GD-c5), or null when this build has none. */
    guide?: JuniorPageGuide | null;
    /** Access tiers (AP-a2b2): the Junior picture gate's set-up, or null when it can't run. */
    tryGate?: JuniorGateSetup | null;
  }
  let {
    labels,
    missions,
    language,
    guide = null,
    tryGate = null,
    voice: voiceSetup = { on: true, phrases: null }
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const STARS_KEY = 'rfa-junior-stars';
  const STEP_MS = 600;
  const REPEAT_WORD: Record<string, string> = { x2: 'two', x3: 'three', x4: 'four', x5: 'five' };
  const blockName = (b: Block) =>
    t(b.startsWith('x') ? `junior_block_${REPEAT_WORD[b] ?? 'two'}` : `junior_block_${b}`);
  const missionName = (m: Mission) => t(`junior_mission_${m.id.replace(/-/g, '_')}`);

  let index = $state(0);
  const mission = $derived(missions[index] as Mission);
  // Access tiers (AP-1, AP-4, AP-a2b2): signed out, the first missions of the list are tries; past
  // them, the picture gate takes the mission's place until someone is registered on this phone.
  let gated = $state(false);
  const locked = $derived(gated && tryGate !== null && index >= tryGate.limit);
  // The learner's program. In a "complete" mission it is made from the given program, with each
  // gap filled from `fills` (FR-12); in other kinds it is edited freely (fix and shorten start
  // from the given program). Predict and choose missions have no row to edit.
  let free = $state<Block[]>([]);
  let fills = $state<(Block[] | null)[]>([]);
  /** The gap filled last (a repeat number goes under its card). */
  let lastGap = $state<number | null>(null);
  // "Complete" missions and "complete the pattern" both fill the gaps in a given row (FR-12).
  const rowGiven = (m: Mission) =>
    m.kind === 'pattern' ? (m.task === 'complete' ? m.pattern : undefined) : m.given;
  const filling = (m: Mission) =>
    m.kind === 'complete' || (m.kind === 'pattern' && m.task === 'complete');
  const editable = $derived(
    mission.kind !== 'predict' &&
      mission.kind !== 'choose' &&
      !(mission.kind === 'pattern' && mission.task === 'error')
  );
  const program = $derived.by((): Block[] => {
    if (!filling(mission)) return mission.kind === 'predict' ? given() : free;
    let g = 0;
    return (rowGiven(mission) ?? []).flatMap((b) => (b === null ? (fills[g++] ?? []) : [b]));
  });
  const given = () => (mission.given ?? []).filter((b): b is Block => b !== null);
  const gapsLeft = $derived(filling(mission) ? fills.filter((f) => f === null).length : 0);
  /** Predict: the square the learner tapped. Choose: the way they picked. */
  let guess = $state<{ col: number; row: number } | null>(null);
  let picked = $state<number | null>(null);
  let running = $state(false);
  let lit = $state<number | null>(null);
  let robot = $state({ col: 0, row: 0, heading: 'E' as Mission['start']['heading'] });
  /** Things collected so far in this run (FR-13), by their place in `collect`. */
  let got = $state(0);
  let flash = $state<'light' | 'bump' | null>(null);
  let result = $state<Run | null>(null);
  let stars = $state<Record<string, number>>({});
  let speak = $state(false);
  /** Voice VO-11: off on the site, or for the learner's school (from the kept module list). */
  let voiceOn = $state(voiceSetup.on);
  let announce = $state('');
  // Projector layout (FR-8): a big board and blocks, full screen where the browser allows it.
  let big = $state(false);
  // Pairs mode (FR-16): one child is the robot, one the programmer; swap after each run.
  let pairs = $state(false);
  let root: HTMLDivElement | undefined = $state();
  async function toggleBig() {
    big = !big;
    try {
      if (big && root?.requestFullscreen && !document.fullscreenElement)
        await root.requestFullscreen();
      else if (!big && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Full screen not allowed here: the big layout is enough.
    }
  }

  const place = () => {
    // Pattern missions have no board, and so no robot.
    const s =
      mission.kind === 'pattern'
        ? { cell: { col: 0, row: 0 }, heading: 'E' as const }
        : startState(mission);
    robot = { ...s.cell, heading: s.heading };
    got = 0;
    lit = null;
    flash = null;
  };
  const choose = (i: number) => {
    if (running) return;
    index = i;
    const m = missions[i] as Mission;
    free = m.kind === 'fix' || m.kind === 'shorten' ? [...((m.given ?? []) as Block[])] : [];
    fills = (rowGiven(m) ?? []).filter((b) => b === null).map(() => null);
    lastGap = null;
    guess = null;
    picked = null;
    result = null;
    place();
    say(locked && tryGate ? tryGate.words.say : taskText(m));
  };
  const taskText = (m: Mission) =>
    [
      t(m.kind === 'pattern' ? `junior_task_pattern_${m.task ?? 'copy'}` : `junior_task_${m.kind}`),
      m.collect ? t(m.in_order ? 'junior_task_collect_order' : 'junior_task_collect') : '',
      m.leave ? t('junior_task_leave') : '',
      m.cards ? t('junior_task_pack') : '',
      m.max_cards !== undefined ? t('junior_task_max').replace('{n}', String(m.max_cards)) : ''
    ]
      .filter(Boolean)
      .join(' ');

  onMount(() => {
    try {
      stars = JSON.parse(localStorage.getItem(STARS_KEY) ?? '{}') as Record<string, number>;
    } catch {
      stars = {};
    }
    const fromHash = missions.findIndex((m) => `#${m.id}` === location.hash);
    choose(fromHash >= 0 ? fromHash : 0);
    if (tryGate) {
      const setup = tryGate;
      void gateLocks(setup.switchOn, setup.drafts).then((locks) => {
        if (!locks) return;
        gated = true;
        addGrownWays(setup.ways);
        if (locked) say(setup.words.say);
      });
    }
  });

  // One voice at a time (junior-stories S-10): directions wait while the robot runs and beeps.
  // A reviewed recording of the words plays when there is one, else the phone says them (VO-c1).
  const voice = oneVoice(
    clipSpeaker(
      browserSpeaker(language === 'zu' ? 'zu-ZA' : 'en-ZA'),
      voiceSetup.phrases,
      canPlayOpus()
    ),
    browserClock,
    browserLog
  );
  const aiVoice = Object.keys(voiceSetup.phrases?.clips ?? {}).length > 0 && voiceSetup.phrases?.ai;
  onMount(() => {
    if (!voiceSetup.on) return;
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        voiceOn = !off;
        if (off) {
          speak = false;
          voice.clear();
        }
      });
    } catch {
      // Storage blocked: nothing is kept about the learner, so the voice stays.
    }
  });
  $effect(() => {
    const leave = () => voice.clear();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  });
  function say(text: string, kind = 'other') {
    announce = text;
    if (speak) voice.helper(text, kind);
  }

  // The row as cards: a repeat number belongs to the move card after it (stored just before it).
  interface Card {
    action: Action | null;
    times: Block | null;
    /** The program indexes this card covers (its repeat number and itself). */
    from: number;
    to: number;
    /** "complete": the gap this card fills (null when it is still empty), or kept (given). */
    gap?: number;
    kept?: boolean;
  }
  function toCards(list: readonly Block[], at = 0): Card[] {
    const out: Card[] = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i] as Block;
      if (isRepeat(b)) {
        const next = list[i + 1];
        if (next !== undefined && !isRepeat(next)) {
          out.push({ action: next as Action, times: b, from: at + i, to: at + i + 1 });
          i++;
        }
        continue;
      }
      out.push({ action: b as Action, times: null, from: at + i, to: at + i });
    }
    return out;
  }
  const cards = $derived.by((): Card[] => {
    if (!filling(mission)) return toCards(program);
    // Given cards stay; each gap is an empty box until it is filled.
    const out: Card[] = [];
    const gv = rowGiven(mission) ?? [];
    let at = 0;
    let g = 0;
    for (let i = 0; i < gv.length; i++) {
      const b = gv[i];
      if (b === undefined) continue;
      if (b === null) {
        const f = fills[g];
        if (f) {
          for (const c of toCards(f, at)) out.push({ ...c, gap: g });
          at += f.length;
        } else out.push({ action: null, times: null, from: -1, to: -1, gap: g });
        g++;
        continue;
      }
      const pair: Block[] = isRepeat(b) ? [b, gv[i + 1] as Block] : [b];
      for (const c of toCards(pair, at)) out.push({ ...c, kept: true });
      at += pair.length;
      if (isRepeat(b)) i++;
    }
    return out;
  });
  const cardName = (c: Card) =>
    c.action === null
      ? t('junior_gap')
      : c.times
        ? `${blockName(c.action)}, ${blockName(c.times)}`
        : blockName(c.action);
  // Card limits (FR-14): how many of each card are left, or how many cards in all.
  const left = $derived(parsonsLeft(mission, program));
  const allLeft = $derived(cardsLeft(mission, program));
  /** The palette: the mission's cards (a Parsons set shows each card once, with its count). */
  const palette = $derived(
    mission.cards ? [...new Set(mission.cards)].map(cardBlocks) : mission.blocks.map((b) => [b])
  );
  const fitsLimits = (next: Block[]) => {
    const l = parsonsLeft(mission, next);
    if (l && [...l.values()].some((n) => n < 0)) return 'junior_none_left';
    const a = cardsLeft(mission, next);
    if (a !== null && a < 0) return 'junior_full';
    return null;
  };

  function addCard(blocks: Block[]) {
    if (blocks.length === 1) {
      add(blocks[0] as Block);
      return;
    }
    // A Parsons card with its repeat number: added as one card.
    if (running || !editable) return;
    result = null;
    place();
    const next = [...free, ...blocks];
    const no = fitsLimits(next);
    if (no) {
      say(t(no));
      return;
    }
    free = next;
    say(cardName(toCards(blocks)[0] as Card));
  }
  function fillGap(b: Block) {
    if (isRepeat(b)) {
      const g = lastGap;
      const f = g === null ? null : fills[g];
      const action = f?.at(-1);
      if (g === null || !f || !action || !MOVES.includes(action as Action)) {
        say(t('junior_repeat_first'));
        return;
      }
      fills = fills.map((x, k) => (k === g ? [b, action] : x));
      say(`${blockName(action)}, ${blockName(b)}`);
      return;
    }
    const g = fills.findIndex((f) => f === null);
    if (g < 0) {
      say(t('junior_full'));
      return;
    }
    fills = fills.map((x, k) => (k === g ? [b] : x));
    lastGap = g;
    say(blockName(b));
  }
  function add(b: Block) {
    if (running || !editable) return;
    result = null;
    place();
    if (filling(mission)) {
      fillGap(b);
      return;
    }
    if (isRepeat(b)) {
      // The number goes under the last card, if that card moves or turns the robot.
      const last = cards.at(-1);
      if (!last || last.action === null || !MOVES.includes(last.action)) {
        say(t('junior_repeat_first'));
        return;
      }
      const next: Block[] = [...free.slice(0, last.from), b, last.action];
      const no = fitsLimits(next);
      if (no) {
        say(t(no));
        return;
      }
      free = next;
      say(cardName({ ...last, times: b }));
      return;
    }
    if (cardCount(free) >= MAX_BLOCKS) {
      say(t('junior_full'));
      return;
    }
    const next = [...free, b];
    const no = fitsLimits(next);
    if (no) {
      say(t(no));
      return;
    }
    free = next;
    say(blockName(b));
  }
  function removeCard(c: Card) {
    if (running || !editable) return;
    result = null;
    place();
    if (c.kept) {
      say(t('junior_kept'));
      return;
    }
    if (c.gap !== undefined) {
      if (c.action === null) return;
      fills = fills.map((x, k) => (k === c.gap ? null : x));
      lastGap = null;
      say(cardName(c));
      return;
    }
    free = free.filter((_, k) => k < c.from || k > c.to);
    say(cardName(c));
  }
  const undo = () => {
    const last = [...cards].reverse().find((c) => !c.kept && c.action !== null);
    if (last) removeCard(last);
  };
  const clear = () => {
    if (running) return;
    free = [];
    fills = fills.map(() => null);
    lastGap = null;
    result = null;
    place();
  };
  /** Back to the program the mission started with (fix and shorten). */
  const reset = () => {
    if (running) return;
    free = [...((mission.given ?? []) as Block[])];
    result = null;
    place();
  };

  let audio: AudioContext | null = null;
  /** The robot's beep: waits for the helper to be silent (S-10 e); resolves when it ends. */
  async function beep(): Promise<void> {
    const end = voice.character();
    await voice.ready();
    try {
      audio ??= new AudioContext();
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = 660;
      g.gain.value = 0.15;
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.25);
    } catch {
      // No sound on this phone.
    }
    await new Promise((r) => setTimeout(r, 300));
    end();
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function run(prog: readonly Block[] = program) {
    if (running) return;
    if (gapsLeft > 0) {
      say(t('junior_fill_first'));
      return;
    }
    place();
    result = null;
    // Patterns are checked, not run: is the row right (copy, complete) or a pattern (make)?
    if (mission.kind === 'pattern') {
      const right = checkPattern(mission, prog);
      finish(
        { steps: [], outcome: right ? 'reached' : 'not-there', stars: right ? 2 : 0 },
        right ? t('junior_right') : t('junior_wrong')
      );
      return;
    }
    const r = runJunior(mission, prog);
    running = true;
    voice.clear();
    voice.setPlaying(true);
    // The run ends when the last beep has (S-10 c).
    const beeps: Promise<void>[] = [];
    for (const step of r.steps) {
      lit = step.block;
      robot = { ...step.cell, heading: step.heading };
      got = step.got ?? got;
      flash = step.blocked ? 'bump' : step.action === 'light' ? 'light' : null;
      if (step.action === 'beep') beeps.push(beep());
      await wait(STEP_MS);
    }
    lit = null;
    await Promise.all(beeps);
    voice.setPlaying(false);
    flash = r.outcome === 'bumped' || r.outcome === 'off' || r.outcome === 'burnt' ? 'bump' : null;
    running = false;
    // Predict and choose are right or not (FR-12); shorten needs fewer cards than it started with.
    if (mission.kind === 'predict' || mission.kind === 'choose') {
      const right =
        mission.kind === 'predict'
          ? (() => {
              const end = predictAnswer(mission);
              return !!guess && !!end && guess.col === end.col && guess.row === end.row;
            })()
          : picked === chooseAnswer(mission);
      finish({ ...r, stars: right ? 2 : 0 }, right ? t('junior_right') : t('junior_wrong'));
      return;
    }
    if (
      mission.kind === 'shorten' &&
      r.outcome === 'reached' &&
      cardCount(prog) >= cardCount(given())
    ) {
      finish({ ...r, stars: 0 }, t('junior_not_shorter'));
      return;
    }
    const message =
      r.outcome === 'reached'
        ? r.stars === 2
          ? t('junior_best')
          : t('junior_reached')
        : r.outcome === 'bumped'
          ? t('junior_bumped')
          : r.outcome === 'off'
            ? t('junior_off')
            : r.outcome === 'burnt'
              ? t('junior_nogo')
              : r.outcome === 'missed'
                ? t(mission.in_order ? 'junior_missed_order' : 'junior_missed')
                : t('junior_not_there');
    finish(r, message);
  }
  function finish(r: Run, message: string) {
    result = r;
    say(pairs ? `${message} ${t('junior_pairs_swap')}` : message, 'result');
    if (r.stars > (stars[mission.id] ?? 0)) {
      stars = { ...stars, [mission.id]: r.stars };
      try {
        localStorage.setItem(STARS_KEY, JSON.stringify(stars));
      } catch {
        // Private browsing: stars last for this visit only.
      }
    }
  }

  // Predict: tap the square where it will stop, then watch.
  function predict(col: number, row: number) {
    if (running || result) return;
    guess = { col, row };
    void run(given());
  }
  // Choose: tap the way you think works best, then watch it.
  function pick(i: number) {
    if (running) return;
    picked = i;
    void run(mission.options?.[i] ?? []);
  }
  // "Find the odd one": tap the card that breaks the pattern.
  function tapOdd(i: number) {
    if (running) return;
    picked = i;
    const right = checkPattern(mission, i);
    finish(
      { steps: [], outcome: right ? 'reached' : 'not-there', stars: right ? 2 : 0 },
      right ? t('junior_right') : t('junior_wrong')
    );
  }
  const showGoal = $derived(mission.kind !== 'predict' || result !== null);

  const SIZE = 64;
  // Room around the board when the robot starts or finishes outside it (FR-13 enter and leave).
  const pad = $derived(mission.start.outside || mission.leave ? SIZE : 0);
  const onBoard = (c: { col: number; row: number }) =>
    c.col >= 0 && c.row >= 0 && c.col < mission.grid.cols && c.row < mission.grid.rows;
  const where = $derived(
    onBoard(robot) ? `${t('junior_robot_at')} ${cellName(robot)}` : t('junior_outside')
  );
  const target = $derived(parseCell(mission.target) ?? { col: 0, row: 0 });
  const theme = $derived(THEME[mission.theme]);
  // The board's picture colours: fire, logs, rocks, the robot's arrow and body, the gold ring.
  const PIC = {
    fire: '#c43c00', // real colour
    log: '#8a5a2b', // real colour
    rock: '#7d6e5e', // real colour
    arrow: '#222', // real colour
    robot: '#fff', // real colour
    gold: '#f7c11a' // real colour: the gold token's value
  };
  const angle = { N: 0, E: 90, S: 180, W: 270 } as const;
</script>

<div class="junior light-only" class:big bind:this={root}>
  <nav class="missions" aria-label={t('junior_missions')} data-guide="junior-missions">
    {#each missions as m, i (m.id)}
      <button
        type="button"
        class="mission"
        aria-current={i === index ? 'true' : undefined}
        aria-label={`${i + 1}. ${missionName(m)}${stars[m.id] ? ` (${stars[m.id]} ${t('junior_stars')})` : ''}`}
        onclick={() => choose(i)}
      >
        <span aria-hidden="true">{i + 1}</span>
        <span class="earned" aria-hidden="true">
          {#each [1, 2] as s (s)}
            <svg viewBox="0 0 24 24" class:on={(stars[m.id] ?? 0) >= s}><path d={STAR_ICON} /></svg>
          {/each}
        </span>
      </button>
    {/each}
  </nav>

  <div class="head">
    <h2 class="title">{missionName(mission)}</h2>
    {#if guide}
      <JuniorGuide
        {guide}
        {root}
        onsay={(text) => say(text)}
        nextLabel={t('junior_guide_next')}
        bona={BONA}
      />
    {/if}
  </div>
  {#if locked && tryGate}
    <JuniorTryPanel setup={tryGate} onsay={(words) => say(words)} />
  {:else}
    <p class="task">{taskText(mission)}</p>
    {#if pairs}
      <p class="pairs" role="note">{t('junior_pairs_on')}</p>
    {/if}

    {#if mission.kind === 'pattern'}
      {#if mission.task === 'copy' || mission.task === 'error'}
        <!-- The pattern to copy, or to find the odd card in (FR-12 pattern). -->
        <ol class="strip" aria-label={t('junior_pattern')}>
          {#each mission.pattern ?? [] as b, i (i)}
            <li>
              {#if mission.task === 'error'}
                <button
                  type="button"
                  class="block"
                  class:picked={picked === i}
                  style={cardStyle(b ?? 'start')}
                  aria-label={`${i + 1}. ${b ? blockName(b) : ''}`}
                  disabled={running}
                  onclick={() => tapOdd(i)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={BLOCK_ICON[b as keyof typeof BLOCK_ICON]} />
                  </svg>
                </button>
              {:else}
                <span
                  class="block"
                  style={cardStyle(b ?? 'start')}
                  role="img"
                  aria-label={b ? blockName(b) : ''}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={BLOCK_ICON[b as keyof typeof BLOCK_ICON]} />
                  </svg>
                </span>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    {:else}
      <div class="boardwrap" data-guide="junior-board">
        <svg
          class="board"
          class:bump={flash === 'bump'}
          viewBox={`${-pad} ${-pad} ${mission.grid.cols * SIZE + 2 * pad} ${mission.grid.rows * SIZE + 2 * pad}`}
          role="img"
          aria-label={`${missionName(mission)}. ${where}, ${t('junior_goal_at')} ${mission.target}.`}
        >
          {#each Array.from({ length: mission.grid.rows }, (_, r) => r) as r (r)}
            {#each Array.from({ length: mission.grid.cols }, (_, c) => c) as c (c)}
              <rect
                class="cell"
                x={c * SIZE + 2}
                y={r * SIZE + 2}
                width={SIZE - 4}
                height={SIZE - 4}
                rx="8"
              />
            {/each}
          {/each}
          {#each mission.tiles ?? [] as o (o)}
            {@const p = parseCell(o)}
            {#if p}
              <rect
                class="tile"
                x={p.col * SIZE + 2}
                y={p.row * SIZE + 2}
                width={SIZE - 4}
                height={SIZE - 4}
                rx="8"
              />
            {/if}
          {/each}
          {#each mission.no_go ?? [] as o (o)}
            {@const p = parseCell(o)}
            {#if p}
              <rect
                class="fire"
                x={p.col * SIZE + 2}
                y={p.row * SIZE + 2}
                width={SIZE - 4}
                height={SIZE - 4}
                rx="8"
              />
              <g transform={`translate(${p.col * SIZE + 8} ${p.row * SIZE + 8}) scale(2)`}>
                <path d={FIRE_ICON} fill={PIC.fire} />
              </g>
            {/if}
          {/each}
          {#each mission.logs ?? [] as o (o)}
            {@const p = parseCell(o)}
            {#if p}
              <g transform={`translate(${p.col * SIZE + 8} ${p.row * SIZE + 8}) scale(2)`}>
                <path d={LOG_ICON} fill={PIC.log} fill-rule="evenodd" />
              </g>
            {/if}
          {/each}
          {#each mission.collect ?? [] as o, k (o)}
            {@const p = parseCell(o)}
            {#if p && !(got & (1 << k))}
              <g transform={`translate(${p.col * SIZE + 14} ${p.row * SIZE + 14}) scale(1.5)`}>
                <path d={COLLECT_ICON} fill={theme.targetColour} />
              </g>
              {#if mission.in_order}
                <text class="order" x={p.col * SIZE + 52} y={p.row * SIZE + 20}>{k + 1}</text>
              {/if}
            {/if}
          {/each}
          {#each mission.obstacles as o (o)}
            {@const p = parseCell(o)}
            {#if p}
              <g transform={`translate(${p.col * SIZE + 8} ${p.row * SIZE + 8}) scale(2)`}>
                <path d={ROCK_ICON} fill={PIC.rock} />
              </g>
            {/if}
          {/each}
          {#if showGoal}
            <rect
              class="goal"
              x={target.col * SIZE + 2}
              y={target.row * SIZE + 2}
              width={SIZE - 4}
              height={SIZE - 4}
              rx="8"
            />
            <g transform={`translate(${target.col * SIZE + 8} ${target.row * SIZE + 8}) scale(2)`}>
              <path d={theme.target} fill={theme.targetColour} />
            </g>
          {/if}
          {#if guess}
            <rect
              class="guess"
              x={guess.col * SIZE + 6}
              y={guess.row * SIZE + 6}
              width={SIZE - 12}
              height={SIZE - 12}
              rx="6"
            />
          {/if}
          <g
            class="robot"
            style={`transform: translate(${robot.col * SIZE}px, ${robot.row * SIZE}px)`}
          >
            <g transform={`rotate(${angle[robot.heading]} 32 32)`}>
              <path d="M32 1l7 9H25z" fill={PIC.arrow} />
            </g>
            <circle
              cx="32"
              cy="32"
              r="22"
              fill={PIC.robot}
              stroke={theme.robotColour}
              stroke-width="4"
            />
            <g transform="translate(16 16) scale(1.333)">
              <path
                d={theme.robot}
                fill={theme.robotColour}
                stroke={theme.robotColour}
                stroke-width="0.6"
              />
            </g>
            {#if flash === 'light'}
              <circle cx="32" cy="32" r="28" fill="none" stroke={PIC.gold} stroke-width="6" />
            {/if}
          </g>
        </svg>
        {#if mission.kind === 'predict'}
          <!-- Tap a square: see-through buttons over the board's squares (FR-12 predict). -->
          <div
            class="squares"
            style={`--cols:${mission.grid.cols};--rows:${mission.grid.rows}`}
            role="group"
            aria-label={t('junior_task_predict')}
          >
            {#each Array.from({ length: mission.grid.rows }, (_, r) => r) as r (r)}
              {#each Array.from({ length: mission.grid.cols }, (_, c) => c) as c (c)}
                <button
                  type="button"
                  class="square"
                  class:chosen={guess?.col === c && guess?.row === r}
                  aria-label={t('junior_square').replace('{cell}', cellName({ col: c, row: r }))}
                  disabled={running || result !== null}
                  onclick={() => predict(c, r)}
                ></button>
              {/each}
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if mission.kind === 'choose'}
      <div class="options" role="group" aria-label={t('junior_task_choose')}>
        {#each mission.options ?? [] as option, i (i)}
          {@const label = toCards(option)
            .map((c) => cardName(c))
            .join(', ')}
          <button
            type="button"
            class="option"
            class:picked={picked === i}
            aria-label={`${t('junior_option').replace('{n}', String(i + 1))}: ${label}`}
            disabled={running}
            onclick={() => pick(i)}
          >
            <span class="way" aria-hidden="true">{i + 1}</span>
            {#each toCards(option) as c (c.from)}
              <span
                class="block small"
                class:lit={picked === i && lit !== null && lit >= c.from && lit <= c.to}
                style={cardStyle(c.action ?? 'start')}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24">
                  <path d={BLOCK_ICON[c.action as keyof typeof BLOCK_ICON]} />
                </svg>
                {#if c.times}<span class="under">{c.times.slice(1)}</span>{/if}
              </span>
            {/each}
          </button>
        {/each}
      </div>
    {/if}

    {#if mission.kind !== 'choose' && editable}
      <p class="label">{t('junior_program')}</p>
      <!-- The blocks keep their own colours (brand §2.6, Junior cards v1.7). -->
      <ol class="row" aria-label={t('junior_program')} data-real-colour data-guide="junior-row">
        <li>
          <span
            class="block start"
            style={cardStyle('start')}
            role="img"
            aria-label={t('junior_start')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={START_ICON} /></svg>
          </span>
        </li>
        {#each cards as c, k (`${k}-${c.from}`)}
          <li>
            {#if c.action === null}
              <span class="block gap" role="img" aria-label={t('junior_gap')}></span>
            {:else}
              <button
                type="button"
                class="block"
                class:kept={c.kept}
                class:lit={lit !== null && lit >= c.from && lit <= c.to}
                style={cardStyle(c.action)}
                aria-label={`${cardName(c)}. ${c.kept ? t('junior_kept') : editable ? t('junior_take_out') : ''}`}
                disabled={running || !editable}
                onclick={() => removeCard(c)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={BLOCK_ICON[c.action as keyof typeof BLOCK_ICON]} />
                </svg>
                {#if c.times}
                  <span class="under" aria-hidden="true">{c.times.slice(1)}</span>
                {/if}
              </button>
            {/if}
          </li>
        {/each}
      </ol>
    {/if}

    {#if editable}
      {#if allLeft !== null}
        <p class="left" aria-live="polite">
          {t('junior_left').replace('{n}', String(Math.max(0, allLeft)))}
        </p>
      {/if}
      <div
        class="palette"
        aria-label={t('junior_blocks')}
        role="group"
        data-real-colour
        data-guide="junior-palette"
      >
        {#each palette as bs (bs.join(' '))}
          {@const b = bs.at(-1) as Block}
          {@const count = left?.get(bs.join(' '))}
          {@const name =
            bs.length === 2 ? `${blockName(b)}, ${blockName(bs[0] as Block)}` : blockName(b)}
          <button
            type="button"
            class="block big"
            style={cardStyle(b)}
            aria-label={count === undefined
              ? name
              : `${name}, ${t('junior_left').replace('{n}', String(count))}`}
            disabled={running || count === 0}
            onclick={() => addCard(bs)}
          >
            {#if b.startsWith('x')}
              <span class="times" aria-hidden="true">×{b.slice(1)}</span>
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={BLOCK_ICON[b as keyof typeof BLOCK_ICON]} />
              </svg>
            {/if}
            {#if bs.length === 2}
              <span class="under" aria-hidden="true">{(bs[0] as string).slice(1)}</span>
            {/if}
            {#if count !== undefined}
              <span class="count" aria-hidden="true">{count}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}

    <div class="controls">
      {#if mission.kind === 'fix' || mission.kind === 'shorten'}
        <button
          type="button"
          class="tool"
          aria-label={t('junior_reset')}
          disabled={running}
          onclick={reset}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={START_ICON} /></svg>
        </button>
      {/if}
      {#if editable}
        <button
          type="button"
          class="tool"
          aria-label={t('junior_undo')}
          data-guide="junior-undo"
          disabled={running || !program.length}
          onclick={undo}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={UNDO_ICON} fill-rule="evenodd" />
          </svg>
        </button>
        <button
          type="button"
          class="tool"
          aria-label={t('junior_clear')}
          disabled={running || !program.length}
          onclick={clear}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CLEAR_ICON} /></svg>
        </button>
      {/if}
      {#if voiceOn}
        <button
          type="button"
          class="tool"
          aria-label={t('junior_say')}
          aria-pressed={speak}
          onclick={() => (speak = !speak)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SPEAK_ICON} /></svg>
        </button>
      {/if}
      <button
        type="button"
        class="tool"
        aria-label={t('junior_big')}
        aria-pressed={big}
        onclick={toggleBig}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={BIG_ICON} /></svg>
      </button>
      <button
        type="button"
        class="tool"
        aria-label={t('junior_pairs')}
        aria-pressed={pairs}
        onclick={() => (pairs = !pairs)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PAIRS_ICON} /></svg>
      </button>
      {#if editable}
        <button
          type="button"
          class="play"
          data-real-colour
          data-guide="junior-play"
          aria-label={t('junior_run')}
          disabled={running}
          onclick={() => run()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PLAY_ICON} /></svg>
        </button>
      {/if}
    </div>
    {#if speak && voiceOn && aiVoice}
      <p class="ai-voice">{t('junior_voice_ai')}</p>
    {/if}

    <p class="result" aria-live="polite">
      {#if result}
        {#if result.stars > 0}
          <span aria-hidden="true" class="won">
            {#each Array.from({ length: result.stars }, (_, s) => s) as s (s)}
              <svg viewBox="0 0 24 24"><path d={STAR_ICON} /></svg>
            {/each}
          </span>
        {/if}
        {announce}
      {:else}
        <span class="visually-hidden">{announce}</span>
      {/if}
    </p>
  {/if}
</div>

<style>
  /* Projector layout: board beside the blocks on a wide screen, everything bigger. */
  .junior.big {
    max-width: none;
    /* Full screen shows only this element: let it scroll when there are many missions. */
    overflow-y: auto;
    max-height: 100vh;
    background: var(--color-bg);
    padding: var(--space-4);
  }
  .junior.big .block {
    width: 72px;
    height: 72px;
  }
  .junior.big .block svg {
    width: 48px;
    height: 48px;
  }
  .junior.big .block.big {
    width: 100%;
    height: 88px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .junior.big .title {
    font-size: 2rem;
  }
  .junior.big .boardwrap {
    width: min(100%, 40rem);
  }
  @media (min-width: 60rem) {
    .junior.big {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      align-items: start;
      align-content: start;
    }
    .junior.big > .missions,
    .junior.big > .head {
      grid-column: 1 / -1;
    }
    .junior.big > .board {
      grid-row: span 6;
    }
  }
  .junior {
    display: grid;
    gap: var(--space-2);
    justify-items: center;
    max-width: 30rem;
    margin-inline: auto;
    padding: var(--space-2);
    /* Light only, like the code editor: a white panel in dark mode too. */
    border-radius: var(--radius-card);
    background: var(--color-bg);
    color: var(--color-text);
  }
  .missions {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
    justify-content: center;
  }
  .mission {
    min-width: 56px;
    min-height: 56px;
    border-radius: 14px;
    border: 3px solid var(--color-soft-2);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    font-weight: 800;
    font-size: 1.3rem;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .mission[aria-current='true'] {
    background: var(--color-gold-tint);
    border-color: var(--color-accent);
  }
  .earned {
    display: flex;
  }
  .earned svg {
    width: 16px;
    height: 16px;
    fill: var(--color-border);
  }
  .earned svg.on,
  .won svg {
    fill: var(--color-gold);
  }
  .title {
    flex: 1;
    margin: 0;
    font-size: 1.2rem;
    text-align: center;
  }
  .board {
    display: block;
    width: 100%;
    height: auto;
    background: var(--color-surface-2);
    border-radius: 12px;
  }
  .board.bump {
    animation: shake 0.3s;
  }
  @keyframes shake {
    25% {
      transform: translateX(-6px);
    }
    75% {
      transform: translateX(6px);
    }
  }
  .cell {
    fill: #e4efd6; /* real colour */
  }
  .goal {
    fill: #d6ebf7; /* real colour */
  }
  .robot {
    transition: transform 0.45s ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .robot {
      transition: none;
    }
    .board.bump {
      animation: none;
    }
  }
  .label {
    margin: 0;
    font-size: 0.9rem;
  }
  .strip {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: center;
    padding: 0;
    margin: 0;
    list-style: none;
  }
  .block.picked {
    outline: 4px solid var(--color-accent);
    outline-offset: 2px;
  }
  .tile {
    fill: var(--color-gold);
    stroke: var(--color-on-gold);
    stroke-width: 2;
  }
  .fire {
    fill: #ffd9c2; /* real colour */
  }
  .order {
    font:
      800 16px system-ui,
      sans-serif;
    fill: #222; /* real colour */
    text-anchor: middle;
  }
  .boardwrap {
    position: relative;
    width: min(100%, 22rem);
    margin-inline: auto;
  }
  .squares {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(var(--cols), 1fr);
    grid-template-rows: repeat(var(--rows), 1fr);
  }
  .square {
    background: transparent;
    border: 0;
    margin: 0;
    padding: 0;
    cursor: pointer;
    min-width: 44px;
    min-height: 44px;
  }
  .square:focus-visible,
  .square.chosen {
    outline: 4px solid var(--color-accent);
    outline-offset: -6px;
    border-radius: 8px;
  }
  .guess {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 5;
    stroke-dasharray: 8 5;
  }
  .pairs a {
    display: block;
    font-weight: 400;
    font-size: var(--text-sm);
  }
  .pairs {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: 12px;
    background: var(--color-surface-2);
    text-align: center;
    font-weight: 700;
  }
  .task {
    margin: 0;
    text-align: center;
    font-weight: 600;
  }
  .left {
    margin: 0;
    text-align: center;
    font-weight: 700;
  }
  .block.gap {
    border: 3px dashed var(--color-control);
    background: var(--color-surface);
  }
  .block.kept {
    outline: 3px solid var(--color-text);
    outline-offset: 1px;
  }
  .count {
    position: absolute;
    top: 2px;
    right: 4px;
    min-width: 1.4em;
    border-radius: 999px;
    background: var(--color-surface);
    color: var(--color-text);
    font-weight: 800;
    font-size: 0.9rem;
    line-height: 1.4em;
    text-align: center;
  }
  .options {
    display: grid;
    gap: var(--space-3);
  }
  .option {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: 56px;
    padding: 6px 8px;
    border: 3px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    cursor: pointer;
  }
  .option.picked {
    border-color: var(--color-accent);
  }
  .way {
    font-weight: 800;
    font-size: 1.4rem;
    min-width: 1.5em;
  }
  .block.small {
    width: 40px;
    height: 40px;
  }
  .block.small svg {
    width: 26px;
    height: 26px;
  }
  .row {
    list-style: none;
    margin: 0;
    padding: var(--space-2);
    display: flex;
    flex-wrap: wrap;
    gap: 16px 6px;
    min-height: 68px;
    width: 100%;
    box-sizing: border-box;
    border: 3px dashed var(--color-soft-2);
    border-radius: 14px;
    background: var(--color-surface);
  }
  .block {
    width: 52px;
    height: 52px;
    border-radius: 12px;
    border: 0;
    background: var(--c);
    color: var(--on, #fff); /* real colour */
    display: grid;
    place-items: center;
    cursor: pointer;
    padding: 0;
  }
  .block svg {
    width: 34px;
    height: 34px;
    fill: var(--on, #fff); /* real colour */
  }
  .block.start {
    cursor: default;
  }
  .block.lit {
    outline: 5px solid var(--color-accent);
    outline-offset: 2px;
    transform: scale(1.1);
  }
  .times {
    font-weight: 900;
    font-size: 1.35rem;
  }
  /* The repeat number under its card, as CAPS writes it (FR-11). */
  .block {
    position: relative;
  }
  .under {
    position: absolute;
    bottom: -12px;
    left: 50%;
    transform: translateX(-50%);
    min-width: 24px;
    height: 24px;
    border-radius: 12px;
    border: 2px solid var(--color-on-gold);
    background: var(--color-surface);
    color: var(--color-text);
    font-weight: 900;
    font-size: 0.95rem;
    line-height: 20px;
  }
  .palette {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
    width: 100%;
  }
  .block.big {
    width: 100%;
    height: 64px;
  }
  .block.big svg {
    width: 40px;
    height: 40px;
  }
  .controls {
    display: grid;
    grid-template-columns: 56px 56px 56px 56px 1fr;
    gap: var(--space-2);
    width: 100%;
  }
  .tool,
  .play {
    min-height: 56px;
    border-radius: 14px;
    border: 0;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .tool {
    background: var(--color-surface-2);
  }
  .tool svg {
    width: 28px;
    height: 28px;
    fill: var(--color-text);
    stroke: var(--color-text);
    stroke-width: 0.5;
  }
  .tool[aria-pressed='true'] {
    background: var(--color-text);
  }
  .tool[aria-pressed='true'] svg {
    fill: var(--color-bg);
    stroke: var(--color-bg);
  }
  .play {
    background: #2e7d32; /* real colour */
  }
  .play svg {
    width: 36px;
    height: 36px;
    fill: #fff; /* real colour */
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button:focus-visible {
    outline: 4px solid var(--color-accent);
    outline-offset: 2px;
  }
  .result {
    min-height: 2.5rem;
    margin: 0;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .won svg {
    width: 32px;
    height: 32px;
  }
  .ai-voice {
    margin: var(--space-1) 0 0;
    font-size: var(--text-sm);
    color: var(--color-muted);
  }
</style>
