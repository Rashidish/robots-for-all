<script lang="ts">
  // Try it (machines spec §14, TI-4 to TI-8): one machine from a topic's try-it.json, drawn and
  // moving on the phone. Predict first, then Start; sliders below the machine; three levels.
  // Motion pauses off screen and after 60 seconds untouched, and waits for Step when the phone
  // asks for less motion. Nothing leaves the phone, except a signed-in learner's challenge stars,
  // kept with their account (TI-14, migration 0208).
  import { onMount } from 'svelte';
  import GuideHelp from './GuideHelp.svelte';
  import type { ToolHelp } from '../guides/page';
  import {
    ANSWERS,
    type Challenge,
    challengeStars,
    challengeValues,
    drawTarget,
    frameAt,
    onTarget,
    KIND_DEFS,
    type Machine,
    predictionAnswer,
    steadyMeasures,
    valuesOf
  } from '../../../../packages/sim/src/tryit';
  import {
    classLink,
    fixedTarget,
    HOLD_SECONDS,
    hintKey,
    hintsToShow,
    readStars,
    saveStars,
    targetText
  } from '../tryit/challenge';
  import { printLink } from '../tryit/print';
  import { bestOf, fetchStars, queueStars, sendStars } from '../tryit/sync';
  import { fetchSets, keptSets, setTarget, type Sets } from '../tryit/sets';
  import {
    browserStore,
    currentLearner,
    liveSessions,
    type LearnerSession
  } from '../learner/sessions';
  import {
    answerKey,
    changeKey,
    frameBox,
    gearPath,
    meshOffsets,
    GRAPH,
    LEVEL_KEY,
    LEVELS,
    type Level,
    machineKey,
    measureKey,
    measureLines,
    questionKey,
    sliderKey,
    speedArrows,
    TRAIL,
    tryItCsv,
    turnsForOne
  } from '../tryit/view';

  interface Props {
    labels: Record<string, string>;
    machine: Machine;
    /** This machine's named challenges (TI-9). */
    challenges?: Challenge[];
    /** Where Print this machine opens (TI-15), in the page's language. */
    printBase?: string;
    /** How do I…? (guides GD-d3): the Try it's guides, or null when there are none. */
    help?: ToolHelp | null;
  }
  let {
    labels,
    machine,
    challenges = [],
    printBase = '/machines/print/',
    help = null
  }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string) => t(key).replace('{n}', n);

  /** A unique id for this machine's labels on the page. */
  const uid = `tryit-${machine.id}`;

  let level = $state<Level>('middle');
  let values = $state<Record<string, number>>(valuesOf(machine));
  let seconds = $state(0);
  let running = $state(false);
  let idlePaused = $state(false);
  let predicted = $state<string | null>(null);
  let trail = $state(false);
  let arrows = $state(false);
  let reduced = false;
  let visible = true;
  let lastTouch = 0;
  let root: HTMLElement | undefined = $state();

  const answer = predictionAnswer(machine);
  const box = $derived(frameBox(machine, values));
  const frame = $derived(frameAt(machine.kind, values, seconds));
  const lines = $derived(measureLines(machine.kind, level, frame.measures));
  const speeds = $derived(
    arrows && level === 'senior' ? speedArrows(machine.kind, values, seconds) : []
  );
  /** Each gear's turn so the teeth interlock (by its id: g1, g2, …). */
  const mesh = $derived.by(() => {
    const gears = frameAt(machine.kind, values, 0).shapes.filter((x) => x.type === 'gear');
    const offs = meshOffsets(gears.map((g) => (g.type === 'gear' ? g.teeth : 1)));
    return Object.fromEntries(gears.map((g, i) => [g.id, offs[i] ?? 0]));
  });
  const shown = $derived(
    level === 'junior' ? machine.sliders.filter((s) => s.id === machine.junior) : machine.sliders
  );
  const question = $derived.by(() => {
    const q = t(questionKey(machine.predict));
    const change = changeKey(machine);
    if (!change || !machine.change) return q;
    const slider = t(sliderKey(machine.change.slider))
      .replace(/ \(.*\)$/, '')
      .toLowerCase();
    return t('tryit_q_with_change')
      .replace('{change}', t(change).replace('{slider}', slider))
      .replace('{n}', q);
  });

  // The 8+ extras: a path, a graph and the numbers kept for the CSV.
  let path = $state<Array<[number, number]>>([]);
  let rows = $state<Array<{ t: number; m: Record<string, number> }>>([]);
  const graphId = GRAPH[machine.kind];
  const trailId = TRAIL[machine.kind];

  // Named challenges (TI-9 to TI-13).
  interface Go {
    c: Challenge;
    target: number;
    fixed: boolean;
  }
  let go = $state<Go | null>(null);
  let pendingFixed: { c: Challenge; target: number } | null = null;
  let changes = $state(0);
  let tries = $state(0);
  let notYet = $state(false);
  let solved = $state<number | null>(null);
  let stars = $state<Record<string, number>>({});
  /** A learner signed in on this phone: their stars are also kept with their account (TI-14). */
  let learner = $state<LearnerSession | null>(null);
  /** A Machines badge just earned from solved challenges (TI-14). */
  let newBadge = $state(false);
  let onFor = 0;
  let copied = $state(false);
  /** A set challenge handed in (TI-c2c2): '' not yet, 'saved' waiting, 'sent' with the teacher. */
  let handedIn = $state<'' | 'saved' | 'sent' | 'failed'>('');
  /** The slider values when it was solved: what is handed in, even if moved after. */
  let solvedValues: Record<string, number> = {};
  /** A Try it round opened this machine (TI-c2d2): solved, it goes back to the round page. */
  let roundId = '';
  let startedAt = 0;
  let roundHref = $state('');

  async function handInSolved() {
    if (!go || solved === null || !learner || handedIn) return;
    const me = learner;
    const solvedGo = {
      challenge: go.c.id,
      kind: machine.kind,
      values: solvedValues,
      target: go.target,
      stars: solved,
      changes
    };
    const name = t(`tryit_ch_${go.c.id}_name`);
    try {
      // Loaded on the first tap only: the topic page stays inside its size budget (§9.6).
      const [{ challengeHandIn }, { browserHandIns, sendHandIns }] = await Promise.all([
        import('../tryit/handin'),
        import('../submit/outbox')
      ]);
      const store = browserHandIns();
      await store.put(await challengeHandIn(me.learnerId, solvedGo, name));
      handedIn = 'saved';
      if (!navigator.onLine) return;
      const r = await sendHandIns(store, me.learnerId, me.token, fetch);
      if (r.sent > 0 && r.left === 0) handedIn = 'sent';
    } catch {
      handedIn = 'failed';
    }
  }
  /** Challenges a teacher or parent set for the learner's classes (TI-14, TI-c2c1). */
  let sets = $state<Sets>({});
  // Set challenges come first, in the Try it's own order.
  const offered = $derived(
    challenges
      .filter((c) => c.levels.includes(level))
      .sort((a, b) => Number(b.id in sets) - Number(a.id in sets))
  );
  const goal = $derived(
    go ? t(`tryit_ch_${go.c.id}_goal`).replace('{n}', targetText(go.c, go.target)) : ''
  );
  const shownHints = $derived(go ? hintsToShow(go.c, tries) : 0);

  function startChallenge(c: Challenge, fixed: number | null = null) {
    go = { c, target: fixed ?? drawTarget(c, machine), fixed: fixed !== null };
    values = challengeValues(c, machine);
    changes = 0;
    tries = 0;
    notYet = false;
    solved = null;
    handedIn = '';
    roundHref = '';
    startedAt = Date.now();
    onFor = 0;
    copied = false;
    path = [];
    touch();
  }
  function stopChallenge() {
    go = null;
    solved = null;
  }
  function nowOnTarget(): boolean {
    if (!go) return false;
    const m = steadyMeasures(machine, values);
    return !!m && onTarget(go.c, go.target, m);
  }
  function solve() {
    if (!go || solved !== null) return;
    solvedValues = { ...values };
    if (roundId && go.fixed) {
      const q = new URLSearchParams({
        c: roundId,
        v: JSON.stringify(solvedValues),
        ms: String(Date.now() - startedAt),
        at: new Date().toISOString()
      });
      roundHref = `${printBase.replace(/print\/$/, 'round/')}?${q.toString()}`;
    }
    solved = challengeStars(go.c, { solved: true, changes, predictedRight: predicted === answer });
    stars = saveStars(storage(), go.c.id, solved);
    if (learner) {
      queueStars(storage(), learner.learnerId, go.c.id, solved, new Date().toISOString());
      void sendKept(learner);
    }
  }
  /** The learner signed in on this phone right now (ADR-0013), if any. */
  async function signedIn(): Promise<LearnerSession | null> {
    try {
      const id = currentLearner(window.sessionStorage, Date.now());
      if (!id) return null;
      const live = await liveSessions(browserStore(), Date.now() / 1000);
      return live.find((s) => s.learnerId === id) ?? null;
    } catch {
      return null;
    }
  }
  /** Sends the learner's waiting stars and shows the best of the phone's and the account's. */
  async function sendKept(me: LearnerSession) {
    if (!navigator.onLine) return;
    const sent = await sendStars(storage(), me.learnerId, me.token, fetch);
    const kept = await fetchStars(me.token, fetch);
    if (kept) stars = bestOf(stars, kept);
    if (sent.sent > 0) newBadge = (await askBadges(me.token)) || newBadge;
  }
  /** Asks the certificate service for badges the new stars earned; the nightly check otherwise. */
  async function askBadges(token: string): Promise<boolean> {
    try {
      const res = await fetch('/cert/badges', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (!res.ok) return false;
      const { awarded } = (await res.json()) as { awarded?: unknown };
      return Array.isArray(awarded) && awarded.length > 0;
    } catch {
      return false;
    }
  }
  function check() {
    if (!go || solved !== null) return;
    if (nowOnTarget()) return solve();
    tries += 1;
    notYet = true;
  }
  /** A slider let go: one change towards the second star (TI-12). */
  function changed() {
    if (go && solved === null) changes += 1;
    notYet = false;
  }
  function storage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }
  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      // No clipboard: the link is on screen to copy by hand.
    }
  }

  function record() {
    if (level !== 'senior') return;
    rows = [...rows.slice(-1999), { t: seconds, m: { ...frame.measures } }];
    if (trailId) {
      const s = frame.shapes.find((x) => x.id === trailId);
      const p: [number, number] | null =
        s?.type === 'joint' ? [s.x, s.y] : s?.type === 'bar' ? [s.x2, s.y2] : null;
      if (p) path = [...path.slice(-149), p];
    }
  }

  function choose(a: string) {
    predicted = a;
    if (machine.change) values = { ...values, [machine.change.slider]: machine.change.to };
    touch();
    if (!reduced) start();
    if (pendingFixed) {
      startChallenge(pendingFixed.c, pendingFixed.target);
      pendingFixed = null;
    }
  }

  function start() {
    if (frame.lock) return;
    running = true;
    idlePaused = false;
    touch();
  }
  function pause() {
    running = false;
  }
  function step() {
    // A twelfth of the first part's turn.
    seconds += 60 / (values['rpm'] || 1) / 12;
    touch();
    record();
  }
  function reset() {
    running = false;
    seconds = 0;
    path = [];
    rows = [];
    values = valuesOf(machine);
    if (machine.change && predicted) values[machine.change.slider] = machine.change.to;
  }
  function touch() {
    lastTouch = performance.now();
  }
  function setValue(id: string, v: number) {
    values = { ...values, [id]: v };
    path = [];
    touch();
  }
  function setLevel(l: Level) {
    level = l;
    try {
      window.localStorage.setItem(LEVEL_KEY, l);
    } catch {
      // Storage blocked: the level holds for this visit.
    }
  }

  onMount(() => {
    try {
      const saved = window.localStorage.getItem(LEVEL_KEY);
      if (saved && (LEVELS as readonly string[]).includes(saved)) level = saved as Level;
    } catch {
      // As above.
    }
    reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    stars = readStars(storage());
    void signedIn().then((me) => {
      learner = me;
      if (!me) return;
      void sendKept(me);
      sets = keptSets(storage(), me.learnerId);
      if (navigator.onLine)
        void fetchSets(storage(), me.learnerId, me.token, fetch).then((s) => (sets = s));
    });
    const fixed = fixedTarget(window.location.search, challenges);
    const fc = fixed && challenges.find((c) => c.id === fixed.id);
    if (fixed && fc) {
      // The class's target waits until the prediction is answered (predict first, TI-5).
      pendingFixed = { c: fc, target: fixed.target };
      roundId = new URLSearchParams(window.location.search).get('round') ?? '';
    }
    const io =
      'IntersectionObserver' in window && root
        ? new IntersectionObserver((e) => (visible = e.some((x) => x.isIntersecting)))
        : null;
    if (io && root) io.observe(root);
    let last = performance.now();
    let since = 0;
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (running && visible) {
        if (now - lastTouch > 60_000) {
          running = false;
          idlePaused = true;
        } else {
          seconds += dt;
          since += dt;
          // Solved when it runs on target for a moment (TI-11).
          if (go && solved === null) {
            onFor = nowOnTarget() ? onFor + dt : 0;
            if (onFor >= HOLD_SECONDS) solve();
          }
          if (since >= 0.05) {
            since = 0;
            record();
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
    };
  });

  // A lock stops the machine.
  $effect(() => {
    if (frame.lock) running = false;
  });

  /** The words a screen reader hears, at most every 2 seconds while moving (TI-7). */
  let live = $state('');
  let lastLive = 0;
  let lastState = '';
  $effect(() => {
    const now = performance.now();
    const text = [
      running ? t('tryit_moving') : t('tryit_stopped'),
      frame.lock ? t(`tryit_lock_${frame.lock.replace(/-/g, '_')}`) : '',
      ...lines.map((l) => `${t(l.key)}: ${l.yesNo ? t(l.value) : l.value}`)
    ]
      .filter(Boolean)
      .join('. ');
    // Starting, stopping or locking is said at once; changing numbers at most every 2 seconds.
    const state = `${String(running)}|${frame.lock ?? ''}`;
    if (state !== lastState || !running || now - lastLive > 2000) {
      lastState = state;
      lastLive = now;
      live = text;
    }
  });

  function hear(text?: string) {
    try {
      const say = new SpeechSynthesisUtterance(
        text ??
          [question, ...ANSWERS[machine.predict].map((a) => t(answerKey(machine.predict, a)))].join(
            '. '
          )
      );
      say.lang = document.documentElement.lang || 'en';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(say);
    } catch {
      // No speech on this phone: the words are on screen.
    }
  }

  function saveCsv() {
    const ids = Object.keys(frame.measures);
    const csv = tryItCsv(rows, ids, {
      seconds: t('tryit_seconds'),
      labels: Object.fromEntries(ids.map((id) => [id, t(measureKey(id))]))
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `try-it-${machine.id}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** The graph's line: the last few seconds of one measure, scaled to the box. */
  const graph = $derived.by(() => {
    if (!graphId || rows.length < 2) return '';
    const vals = rows.slice(-150).map((r) => r.m[graphId] ?? 0);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = hi - lo || 1;
    return vals
      .map(
        (v, i) =>
          `${((i / (vals.length - 1)) * 300).toFixed(1)},${(70 - ((v - lo) / span) * 60).toFixed(1)}`
      )
      .join(' ');
  });

  const ICONS: Record<string, string> = {
    same: 'M8 20a12 12 0 1 1 6 10M8 20l-3-5M8 20l5-2M40 20a12 12 0 1 1 6 10M40 20l-3-5M40 20l5-2',
    opposite:
      'M8 20a12 12 0 1 1 6 10M8 20l-3-5M8 20l5-2M64 20a12 12 0 1 0 -6 10M64 20l3-5M64 20l-5-2',
    faster: 'M4 20h60M64 20l-8-6M64 20l-8 6',
    slower: 'M24 20h20M44 20l-8-6M44 20l-8 6',
    longer: 'M4 20h60M4 12v16M64 12v16',
    shorter: 'M24 20h20M24 12v16M44 12v16',
    yes: 'M18 22l10 10 22-22',
    no: 'M20 8l28 28M48 8l-28 28'
  };
</script>

<div class="tryit" bind:this={root} aria-labelledby={`${uid}-name`}>
  <div class="head">
    <h3 id={`${uid}-name`}>{t(machineKey(machine.kind))}</h3>
    {#if help && help.howTo.length}
      <GuideHelp
        tool="tryit"
        guides={help.howTo}
        words={help.howToWords}
        tour={false}
        counts={help.counts}
        scope={root}
        voice={help.voice}
      />
    {/if}
  </div>

  <fieldset class="levels" data-guide="tryit-levels">
    <legend>{t('tryit_level')}</legend>
    {#each LEVELS as l (l)}
      <label>
        <input
          type="radio"
          name={`${uid}-level`}
          checked={level === l}
          onchange={() => setLevel(l)}
        />
        {t(`tryit_level_${l}`)}
      </label>
    {/each}
  </fieldset>

  <svg
    class="machine"
    data-guide="tryit-machine"
    viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
    role="img"
    aria-label={fill('tryit_picture', t(machineKey(machine.kind)))}
  >
    <defs>
      <marker
        id={`${uid}-head`}
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="5"
        markerHeight="5"
        orient="auto-start-reverse"
      >
        <path class="arrow-head" d="M0 0L10 5L0 10z" />
      </marker>
    </defs>
    {#if trail && level === 'senior' && path.length > 1}
      <polyline class="trail" points={path.map(([x, y]) => `${x},${y}`).join(' ')} />
    {/if}
    {#each frame.shapes as s (s.id)}
      {#if s.type === 'gear'}
        <g transform={`translate(${s.x} ${s.y}) rotate(${s.angle + (mesh[s.id] ?? 0)})`}>
          <path class="gear" d={gearPath(s.r, s.teeth)} />
          <line class="spoke" x1="0" y1="0" x2={s.r - 3} y2="0" />
        </g>
      {:else if s.type === 'disc' && s.id === 'ring'}
        <!-- A planetary set's ring gear, held still: an outline, so the gears inside show. -->
        <circle class="ring" cx={s.x} cy={s.y} r={s.r} />
      {:else if s.type === 'disc'}
        <g transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`}>
          <circle class="disc" r={s.r} />
          <line class="spoke" x1="0" y1="0" x2={s.r} y2="0" />
        </g>
      {:else if s.type === 'slotted'}
        <g transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`}>
          <circle class="disc" r={s.r} />
          {#each Array.from({ length: s.slots }, (_, i) => i) as i (i)}
            <line
              class="slot"
              x1={Math.cos((i * 2 * Math.PI) / s.slots + Math.PI + Math.PI / s.slots) * s.r}
              y1={Math.sin((i * 2 * Math.PI) / s.slots + Math.PI + Math.PI / s.slots) * s.r}
              x2={Math.cos((i * 2 * Math.PI) / s.slots + Math.PI + Math.PI / s.slots) * s.r * 0.45}
              y2={Math.sin((i * 2 * Math.PI) / s.slots + Math.PI + Math.PI / s.slots) * s.r * 0.45}
            />
          {/each}
        </g>
      {:else if s.type === 'bar'}
        <line
          class="bar"
          class:ground={s.id === 'ground'}
          x1={s.x1}
          y1={s.y1}
          x2={s.x2}
          y2={s.y2}
        />
      {:else if s.type === 'block'}
        <rect class="block" x={s.x} y={s.y} width={s.w} height={s.h} />
      {:else if s.type === 'joint'}
        <circle class="joint" class:fixed={s.fixed} cx={s.x} cy={s.y} r="3" />
      {/if}
    {/each}
    {#each speeds as a (a.id)}
      <line
        class="arrow"
        x1={a.x}
        y1={a.y}
        x2={a.x + a.dx}
        y2={a.y + a.dy}
        marker-end={`url(#${uid}-head)`}
      />
    {/each}
  </svg>

  {#if predicted === null}
    <section class="predict" data-guide="tryit-predict" aria-labelledby={`${uid}-predict`}>
      <h4 id={`${uid}-predict`}>{t('tryit_predict_title')}</h4>
      <p>{question}</p>
      {#if level === 'junior'}
        <button type="button" class="plain" onclick={() => hear()}>{t('tryit_hear')}</button>
      {/if}
      <div class="answers">
        {#each ANSWERS[machine.predict] as a (a)}
          <button type="button" class="answer" onclick={() => choose(a)}>
            {#if level === 'junior' && ICONS[a === 'same' && machine.predict === 'speed' ? 'longer' : a]}
              <svg viewBox="0 0 68 40" aria-hidden="true" class="icon">
                <path d={ICONS[a === 'same' && machine.predict === 'speed' ? 'longer' : a]} />
              </svg>
            {/if}
            {t(answerKey(machine.predict, a))}
          </button>
        {/each}
      </div>
    </section>
  {:else}
    <p class="result" role="status">
      {predicted === answer
        ? fill('tryit_right', t(answerKey(machine.predict, answer)))
        : fill('tryit_wrong', t(answerKey(machine.predict, answer)))}
    </p>
    <div class="controls" data-guide="tryit-controls">
      {#if running}
        <button type="button" onclick={pause}>{t('tryit_pause')}</button>
      {:else}
        <button type="button" class="primary" onclick={start} disabled={!!frame.lock}>
          {t('tryit_start')}
        </button>
      {/if}
      <button type="button" onclick={step} disabled={!!frame.lock}>{t('tryit_step')}</button>
      <button type="button" class="plain" onclick={reset}>{t('tryit_reset')}</button>
    </div>
  {/if}

  {#if idlePaused}
    <p role="status">{t('tryit_paused_idle')}</p>
  {/if}
  {#if frame.lock}
    <p class="lock" role="alert">{t(`tryit_lock_${frame.lock.replace(/-/g, '_')}`)}</p>
  {:else if machine.kind === 'four-bar' && frame.measures['turnsFully'] === 0 && level !== 'junior'}
    <p class="note">{t('tryit_rocks')}</p>
  {/if}

  <div class="sliders" data-guide="tryit-sliders">
    {#each shown as s (s.id)}
      {@const def = KIND_DEFS[machine.kind].params.find((p) => p.id === s.id)}
      {#if def?.unit === 'switch'}
        <label class="check">
          <input
            type="checkbox"
            checked={values[s.id] === 1}
            onchange={(e) => {
              setValue(s.id, e.currentTarget.checked ? 1 : 0);
              changed();
            }}
          />
          {t(sliderKey(s.id))}
        </label>
      {:else}
        <label class:big={level === 'junior'}>
          <span>{t(sliderKey(s.id))}</span>
          <input
            type="range"
            min={s.min}
            max={s.max}
            step={def?.step ?? 1}
            value={values[s.id]}
            oninput={(e) => setValue(s.id, Number(e.currentTarget.value))}
            onchange={changed}
          />
          {#if level !== 'junior'}
            <output>
              {values[s.id]}{def?.unit === 'mm'
                ? ' mm'
                : def?.unit === 'deg'
                  ? '°'
                  : def?.unit === 'g'
                    ? ' g'
                    : ''}
            </output>
          {/if}
        </label>
      {/if}
    {/each}
  </div>

  {#if lines.length}
    <dl class="measures" data-guide="tryit-measures">
      {#each lines as l (l.id)}
        <div>
          <dt>{t(l.key)}</dt>
          <dd>{l.yesNo ? t(l.value) : l.value}</dd>
        </div>
      {/each}
    </dl>
    {#if level === 'middle' && turnsForOne(frame.measures) !== null}
      <p>{fill('tryit_turns_for_one', String(turnsForOne(frame.measures)))}</p>
    {/if}
  {/if}

  {#if level === 'senior'}
    <div class="senior">
      {#if trailId}
        <label class="check">
          <input type="checkbox" bind:checked={trail} />
          {t('tryit_trail')}
        </label>
      {/if}
      <label class="check">
        <input type="checkbox" bind:checked={arrows} />
        {t('tryit_arrows')}
      </label>
      {#if graphId}
        <svg
          class="graph"
          viewBox="0 0 300 80"
          role="img"
          aria-label={fill('tryit_graph', t(measureKey(graphId)))}
        >
          <rect x="0" y="0" width="300" height="80" class="graph-bg" />
          {#if graph}<polyline points={graph} />{/if}
        </svg>
      {/if}
      <button type="button" onclick={saveCsv} disabled={rows.length === 0}>
        {t('tryit_save')}
      </button>
    </div>
  {/if}

  {#if predicted !== null && offered.length > 0}
    <section class="challenges" data-guide="tryit-challenges" aria-labelledby={`${uid}-challenges`}>
      <h4 id={`${uid}-challenges`}>{t('tryit_challenges')}</h4>
      {#if go}
        <p class="goal"><strong>{t(`tryit_ch_${go.c.id}_name`)}:</strong> {goal}</p>
        {#if go.fixed}<p class="note">{t('tryit_teacher_target')}</p>{/if}
        {#if level === 'junior'}
          <button type="button" class="plain" onclick={() => hear(goal)}>
            {t('tryit_hear_goal')}
          </button>
        {/if}
        {#if solved !== null}
          <p class="solved" role="status">{fill('tryit_solved', String(solved))}</p>
        {:else}
          <div class="controls">
            <button type="button" class="primary" onclick={check}>{t('tryit_check')}</button>
            <button type="button" class="plain" onclick={stopChallenge}>
              {t('tryit_stop_challenge')}
            </button>
          </div>
          {#if notYet}<p role="status">{t('tryit_not_yet')}</p>{/if}
          {#if level !== 'junior'}
            <p class="note">{fill('tryit_changes', String(changes))}</p>
          {/if}
        {/if}
        {#each Array.from({ length: shownHints }, (_, i) => i) as i (i)}
          <p class="hint">
            <strong>{t('tryit_hint')}:</strong>
            {t(hintKey(go.c, i)).replace('{n}', targetText(go.c, go.target))}
            {#if level === 'junior'}
              <button
                type="button"
                class="plain"
                onclick={() =>
                  go && hear(t(hintKey(go.c, i)).replace('{n}', targetText(go.c, go.target)))}
              >
                {t('tryit_hear_hint')}
              </button>
            {/if}
          </p>
        {/each}
        {#if roundHref}
          <p class="hand-in">
            <a class="button primary" href={roundHref}>{t('tryit_round_enter')}</a>
          </p>
        {/if}
        {#if solved !== null && learner && go.c.id in sets}
          <p class="hand-in">
            <button type="button" class="primary" disabled={handedIn !== ''} onclick={handInSolved}>
              {t('tryit_hand_in')}
            </button>
            {#if handedIn}<span role="status">{t(`tryit_hand_in_${handedIn}`)}</span>{/if}
          </p>
        {/if}
        {#if solved !== null}
          <p class="print">
            <a class="button" href={printLink(printBase, machine.kind, values)}>
              {t('tryit_print')}
            </a>
            {t('tryit_print_about')}
          </p>
          <button
            type="button"
            onclick={() => go && startChallenge(go.c, go.fixed ? go.target : null)}
          >
            {t('tryit_again')}
          </button>
          <button type="button" class="plain" onclick={stopChallenge}>
            {t('tryit_stop_challenge')}
          </button>
        {/if}
        {#if level !== 'junior' && !go.fixed}
          {@const link = classLink(window.location.href, go.c.id, go.target)}
          <details class="class-link">
            <summary>{t('tryit_class_link')}</summary>
            <p>{fill('tryit_class_link_about', targetText(go.c, go.target))}</p>
            <p class="link"><a href={link}>{link}</a></p>
            <button type="button" onclick={() => copyLink(link)}>{t('tryit_copy')}</button>
            {#if copied}<span role="status">{t('tryit_copied')}</span>{/if}
          </details>
        {/if}
      {:else}
        <ul class="challenge-list">
          {#each offered as c (c.id)}
            <li>
              <button type="button" onclick={() => startChallenge(c, setTarget(sets, c))}>
                {t(`tryit_ch_${c.id}_name`)}
              </button>
              {#if c.id in sets}<span class="set">{t('tryit_set_for_you')}</span>{/if}
              {#if stars[c.id]}
                <span class="stars">{fill('tryit_stars', String(stars[c.id]))}</span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if learner}<p class="kept">{t('tryit_stars_kept')}</p>{/if}
        {#if newBadge}<p class="kept" role="status">{t('tryit_badge_earned')}</p>{/if}
      {/if}
    </section>
  {/if}

  <p class="visually-hidden" aria-live="polite">{live}</p>
</div>

<style>
  .set {
    font-weight: 700;
    color: var(--color-link);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .tryit {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card, 8px);
    padding: var(--space-3, 0.75rem);
    margin-block: var(--space-3, 0.75rem);
    background: var(--color-surface);
  }
  h3,
  h4 {
    margin-block: 0 var(--space-2, 0.5rem);
  }
  .levels {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
    border: 0;
    padding: 0;
    margin: 0 0 var(--space-2, 0.5rem);
  }
  .levels legend {
    font-weight: 600;
    padding: 0;
  }
  .levels label,
  .check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: var(--tap, 44px);
  }
  .machine {
    display: block;
    width: 100%;
    max-height: 50vh;
    background: var(--color-bg);
    border-radius: var(--radius, 4px);
  }
  .ring {
    fill: none;
    stroke: var(--color-text);
    stroke-width: 3;
    stroke-dasharray: 2 2;
  }
  .gear,
  .disc {
    fill: var(--color-soft);
    stroke: var(--color-text);
    stroke-width: 0.8;
  }
  .spoke,
  .slot {
    stroke: var(--color-text);
    stroke-width: 1.5;
  }
  .slot {
    stroke-width: 3;
    stroke: var(--color-bg);
  }
  .bar {
    stroke: var(--color-accent);
    stroke-width: 5;
    stroke-linecap: round;
  }
  .bar.ground {
    stroke: var(--color-control);
    stroke-width: 2;
    stroke-dasharray: 4 3;
  }
  .block {
    fill: var(--color-gold);
    stroke: var(--color-on-gold);
    stroke-width: 1;
  }
  .joint {
    fill: var(--color-surface);
    stroke: var(--color-text);
    stroke-width: 1;
  }
  .joint.fixed {
    fill: var(--color-text);
  }
  .arrow {
    stroke: var(--color-text);
    stroke-width: 1.5;
  }
  .arrow-head {
    fill: var(--color-text);
  }
  .trail {
    fill: none;
    stroke: var(--color-link);
    stroke-width: 1;
    stroke-dasharray: 2 2;
  }
  .predict,
  .challenges {
    margin-block: var(--space-2, 0.5rem);
  }
  .challenge-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-2, 0.5rem);
  }
  .challenge-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2, 0.5rem);
  }
  .stars,
  .solved {
    font-weight: 600;
    color: var(--color-text);
  }
  .hint {
    border-inline-start: 4px solid var(--color-gold);
    padding-inline-start: var(--space-2, 0.5rem);
  }
  .class-link .link {
    overflow-wrap: anywhere;
  }
  .answers,
  .controls,
  .senior {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2, 0.5rem);
    align-items: center;
    margin-block: var(--space-2, 0.5rem);
  }
  button {
    min-height: var(--tap, 44px);
    padding-inline: var(--space-3, 0.75rem);
    font: inherit;
    border-radius: var(--radius, 4px);
    border: 1px solid var(--color-control);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  button.primary,
  .answer {
    background: var(--color-accent);
    border-color: var(--color-accent);
    color: var(--color-on-accent);
    font-weight: 600;
  }
  button.plain {
    border-color: transparent;
    color: var(--color-link);
    text-decoration: underline;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .answer {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
  }
  .icon {
    width: 68px;
    height: 40px;
  }
  .icon path {
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .result {
    font-weight: 600;
  }
  .lock {
    color: var(--color-error);
    font-weight: 600;
  }
  .sliders label:not(.check) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 4.5rem;
    align-items: center;
    gap: 0.25rem var(--space-2, 0.5rem);
    margin-block: var(--space-1, 0.25rem);
  }
  .sliders label span {
    grid-column: 1 / -1;
  }
  .sliders input[type='range'] {
    width: 100%;
    min-height: var(--tap, 44px);
  }
  .sliders label.big input[type='range'] {
    min-height: 56px;
  }
  .measures {
    display: grid;
    gap: var(--space-1, 0.25rem);
    margin: var(--space-2, 0.5rem) 0;
  }
  .measures div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2, 0.5rem);
    border-bottom: 1px solid var(--color-border);
  }
  .measures dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .graph {
    width: 100%;
    max-width: 300px;
  }
  .graph-bg {
    fill: var(--color-bg);
    stroke: var(--color-border);
  }
  .graph polyline {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 2;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
