<script lang="ts">
  // Robots that learn (docs/specs/ai-lab.md AI-16, AI-17): one grid world, two ways to get to the
  // goal. *Find the shortest path* searches step by step and shows where it has looked; *Learn by
  // reward* lets a robot try the maze round after round, scoring points, so learners watch the
  // score rise and change the rewards. Tap a square to add or remove a wall. Nothing is saved.
  import { countAiModel } from '../../ai/counts';
  import { onDestroy } from 'svelte';
  import {
    DEFAULT_REWARDS,
    exampleGrid,
    Learner,
    searchFrames,
    type Grid,
    type SearchFrame
  } from '../../ai/grid';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  type Tab = 'search' | 'learn';
  let tab = $state<Tab>('search');
  let grid = $state<Grid>(exampleGrid());

  // Path finding.
  let frames = $state<SearchFrame[]>([]);
  let shown = $state(0);
  let timer: ReturnType<typeof setInterval> | undefined;
  const frame = $derived(frames[shown] ?? null);

  // Learning by reward.
  let goal = $state(DEFAULT_REWARDS.goal);
  let bump = $state(DEFAULT_REWARDS.bump);
  let cost = $state(DEFAULT_REWARDS.step);
  let learner = $state<Learner | null>(null);
  let scores = $state<number[]>([]);
  let route = $state<number[]>([]);

  function stop() {
    clearInterval(timer);
    timer = undefined;
  }

  function resetAll() {
    stop();
    frames = [];
    shown = 0;
    learner = null;
    scores = [];
    route = [];
  }

  function toggle(i: number) {
    if (i === grid.start || i === grid.goal) return;
    grid.walls[i] = !grid.walls[i];
    resetAll();
  }

  function search() {
    stop();
    frames = searchFrames($state.snapshot(grid) as Grid);
    shown = 0;
    timer = setInterval(() => {
      if (shown >= frames.length - 1) stop();
      else shown += 1;
    }, 250);
  }

  function stepOnce() {
    stop();
    if (!frames.length) frames = searchFrames($state.snapshot(grid) as Grid);
    else if (shown < frames.length - 1) shown += 1;
  }

  function train(rounds: number) {
    if (!learner) learner = new Learner($state.snapshot(grid) as Grid);
    learner.rewards = { goal, bump, step: cost };
    for (let i = 0; i < rounds; i++) learner.round();
    countAiModel('maze', 'trained');
    scores = learner.rounds.map((r) => r.score);
    route = learner.route();
  }

  const found = $derived(frame?.path ?? null);
  const reached = $derived(route.length > 0 && route[route.length - 1] === grid.goal);
  const lastScore = $derived(scores.length ? scores[scores.length - 1] : null);
  const best = $derived(scores.length ? Math.max(...scores) : null);

  function cellClass(i: number): string {
    if (grid.walls[i]) return 'wall';
    const out: string[] = [];
    if (tab === 'search' && frame) {
      if (found?.includes(i)) out.push('path');
      else if (frame.visited.includes(i)) out.push('visited');
      else if (frame.frontier.includes(i)) out.push('frontier');
    }
    if (tab === 'learn' && route.includes(i)) out.push('path');
    return out.join(' ');
  }

  function cellName(i: number): string {
    const col = (i % grid.size) + 1;
    const row = Math.floor(i / grid.size) + 1;
    const what =
      i === grid.start
        ? t('ai_robots_start')
        : i === grid.goal
          ? t('ai_robots_goal')
          : grid.walls[i]
            ? t('ai_robots_wall')
            : t('ai_robots_open');
    return t('ai_robots_cell', { col, row, what });
  }

  // The score chart: one bar per round (the last 40), drawn on a canvas in the theme's colours;
  // the sentence under it says the same for screen readers.
  const CW = 320;
  const CH = 100;
  let chart: HTMLCanvasElement | undefined = $state();
  $effect(() => {
    const c = chart?.getContext('2d');
    if (!c || !chart) return;
    const last = scores.slice(-40);
    const style = getComputedStyle(chart);
    const ink = style.color;
    const accent = style.getPropertyValue('--color-accent').trim() || ink;
    const ratio = window.devicePixelRatio || 1;
    chart.width = CW * ratio;
    chart.height = CH * ratio;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, CW, CH);
    if (!last.length) return;
    const lo = Math.min(0, ...last);
    const hi = Math.max(1, ...last);
    const zero = CH - ((0 - lo) / (hi - lo)) * CH;
    const w = CW / 40;
    c.fillStyle = accent;
    last.forEach((s, i) => {
      const y = CH - ((s - lo) / (hi - lo)) * CH;
      c.fillRect(i * w + 1, Math.min(y, zero), w - 2, Math.max(2, Math.abs(zero - y)));
    });
    c.strokeStyle = ink;
    c.beginPath();
    c.moveTo(0, zero);
    c.lineTo(CW, zero);
    c.stroke();
  });

  onDestroy(stop);
</script>

<div class="lab" data-testid="ai-robots">
  <div class="tabs" role="radiogroup" aria-label={t('ai_robots_mode')}>
    <label>
      <input type="radio" value="search" bind:group={tab} onchange={resetAll} />
      {t('ai_robots_search')}
    </label>
    <label>
      <input type="radio" value="learn" bind:group={tab} onchange={resetAll} />
      {t('ai_robots_learn')}
    </label>
  </div>

  <p>{tab === 'search' ? t('ai_robots_search_about') : t('ai_robots_learn_about')}</p>

  <div class="grid" role="group" aria-label={t('ai_robots_world')}>
    {#each grid.walls as wall, i (i)}
      <button
        type="button"
        class="cell {cellClass(i)}"
        aria-label={cellName(i)}
        aria-pressed={wall}
        onclick={() => toggle(i)}
      >
        {#if i === grid.start}<span aria-hidden="true">●</span>{/if}
        {#if i === grid.goal}<span aria-hidden="true">★</span>{/if}
      </button>
    {/each}
  </div>
  <p class="muted">{t('ai_robots_tap')}</p>

  {#if tab === 'search'}
    <div class="buttons">
      <button type="button" class="button" onclick={search}>{t('ai_robots_find')}</button>
      <button type="button" class="secondary" onclick={stepOnce}>{t('ai_robots_step')}</button>
    </div>
    <p aria-live="polite" data-testid="ai-robots-search">
      {#if frame}
        {t('ai_robots_looked', { n: frame.visited.length })}
        {#if found && found.length}
          {t('ai_robots_found', { n: found.length - 1 })}
        {:else if found}
          {t('ai_robots_no_way')}
        {/if}
      {/if}
    </p>
  {:else}
    <fieldset>
      <legend>{t('ai_robots_rewards')}</legend>
      <label>
        {t('ai_robots_reward_goal', { n: goal })}
        <input type="range" min="10" max="200" step="10" bind:value={goal} />
      </label>
      <label>
        {t('ai_robots_reward_bump', { n: bump })}
        <input type="range" min="0" max="50" step="5" bind:value={bump} />
      </label>
      <label>
        {t('ai_robots_reward_step', { n: cost })}
        <input type="range" min="0" max="5" step="1" bind:value={cost} />
      </label>
    </fieldset>
    <div class="buttons">
      <button type="button" class="button" onclick={() => train(1)}>
        {t('ai_robots_one_round')}
      </button>
      <button type="button" class="secondary" onclick={() => train(20)}>
        {t('ai_robots_twenty_rounds')}
      </button>
      <button type="button" class="link" onclick={resetAll}>{t('ai_robots_forget')}</button>
    </div>
    {#if scores.length}
      <canvas bind:this={chart} class="chart" aria-hidden="true"></canvas>
      <p aria-live="polite" data-testid="ai-robots-learn">
        {t('ai_robots_rounds', { n: scores.length, score: lastScore ?? 0, best: best ?? 0 })}
        {reached ? t('ai_robots_knows_way') : t('ai_robots_still_learning')}
      </p>
    {/if}
  {/if}
</div>

<style>
  .lab {
    display: grid;
    gap: var(--space-3);
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .tabs label,
  fieldset label {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
    width: min(100%, 336px);
  }
  .cell {
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: var(--color-bg);
    color: var(--color-text);
    font-size: 1.25rem;
    cursor: pointer;
  }
  .cell.wall {
    background: var(--color-text);
  }
  .cell.frontier {
    background: var(--color-surface-2);
    border-color: var(--color-accent);
    border-width: 2px;
  }
  .cell.visited {
    background: var(--color-surface-2);
  }
  .cell.path {
    background: var(--color-accent);
    color: var(--color-bg);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    display: grid;
    gap: var(--space-1);
  }
  fieldset input {
    width: min(100%, 220px);
  }
  .chart {
    width: 100%;
    max-width: 336px;
    aspect-ratio: 320 / 100;
    color: var(--color-text);
    border-bottom: 1px solid var(--color-border);
  }
  .button {
    min-height: var(--tap);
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
  .link {
    min-height: var(--tap);
    background: none;
    border: none;
    padding: 0;
    color: var(--color-link);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
