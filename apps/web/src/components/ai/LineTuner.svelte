<script lang="ts">
  // The self-tuning line follower (docs/specs/ai-lab.md AI-18): the learner picks a speed; the
  // robot tunes how hard it turns by trying a bit more and a bit less and keeping the better run.
  // The track and the paths are drawn on a canvas; the list of tries says the same in words.
  import { buildWorld } from '../../../../../packages/sim/src/index';
  import { worldReview } from '../../../../../packages/sim/src/world';
  import easy from '../../../../../content/worlds/follow-the-line.json';
  import twisty from '../../../../../content/worlds/twisty-line.json';
  import { hidden } from '../../withdrawn';
  import { cost, runOnce, Tuner, type Run } from '../../ai/line-tune';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      labels[key] ?? key
    );

  // The tracks (AI-e2b): Follow the line, and the twisty line once it is published (or on the
  // drafts site), unless withdrawn.
  const tracks = [easy, twisty]
    .filter(
      (spec) =>
        !hidden('world', spec.id) &&
        (spec === easy || __RFA_SHOW_DRAFTS__ || worldReview(spec).status === 'published')
    )
    .map((spec) => ({ id: spec.id, world: buildWorld(spec) }));
  let trackId = $state(easy.id);
  const world = $derived(tracks.find((tr) => tr.id === trackId)?.world ?? buildWorld(easy));
  let speed = $state(60);
  let manual = $state(10);
  let tuner = $state.raw<Tuner | null>(null);
  let tries = $state.raw<Run[]>([]);
  let best = $state.raw<Run | null>(null);
  let last = $state.raw<Run | null>(null);
  let finishedTuning = $state(false);

  function sync() {
    if (!tuner) return;
    tries = [...tuner.tries];
    best = tuner.best;
    last = tuner.tries[tuner.tries.length - 1] ?? null;
    finishedTuning = tuner.done;
  }

  function tryMine() {
    tuner = null;
    finishedTuning = false;
    const run = runOnce(world, { speed, turn: manual });
    tries = [run];
    best = run;
    last = run;
  }

  function tuneRound() {
    if (!tuner || tuner.speed !== speed) tuner = new Tuner(world, speed, manual);
    else tuner.round();
    sync();
  }

  function tuneAll() {
    if (!tuner || tuner.speed !== speed) tuner = new Tuner(world, speed, manual);
    for (let i = 0; i < 20 && !tuner.done; i++) tuner.round();
    sync();
  }

  function reset() {
    tuner = null;
    tries = [];
    best = null;
    last = null;
    finishedTuning = false;
  }

  function result(run: Run): string {
    return run.finished
      ? t('ai_line_finished', { s: (run.timeMs / 1000).toFixed(1) })
      : t('ai_line_lost', { n: Math.round(run.progress * 100) });
  }

  const W = 320;
  const H = $derived(Math.round((W * world.height) / world.width));
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const c = canvas?.getContext('2d');
    if (!c || !canvas) return;
    const style = getComputedStyle(canvas);
    const ink = style.color;
    const accent = style.getPropertyValue('--color-accent').trim() || ink;
    const muted = style.getPropertyValue('--color-muted').trim() || ink;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    const k = W / world.width;
    c.setTransform(ratio * k, 0, 0, ratio * k, 0, 0);
    c.clearRect(0, 0, world.width, world.height);
    // The finish.
    c.strokeStyle = muted;
    c.lineWidth = 8;
    for (const a of world.areas) c.strokeRect(a.x, a.y, a.w, a.h);
    // The black line, drawn grey so the robot's path shows on top of it.
    c.strokeStyle = muted;
    c.globalAlpha = 0.5;
    c.lineWidth = 19;
    for (const l of world.lines) {
      c.beginPath();
      for (const p of l.points) c.lineTo(p.x, p.y);
      c.stroke();
    }
    c.globalAlpha = 1;
    const draw = (run: Run | null, colour: string, width: number, dash: number[]) => {
      if (!run || run.path.length < 2) return;
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.beginPath();
      for (const p of run.path) c.lineTo(p.x, p.y);
      c.stroke();
      c.setLineDash([]);
    };
    if (last && last !== best) draw(last, muted, 10, [30, 20]);
    draw(best, accent, 14, []);
  });

  const shown = $derived(tries.slice(-12).reverse());
</script>

<div class="lab" data-testid="ai-line">
  {#if tracks.length > 1}
    <label class="slider">
      {t('ai_line_track')}
      <select bind:value={trackId} onchange={reset}>
        {#each tracks as tr (tr.id)}
          <option value={tr.id}>{t(`world_${tr.id.replaceAll('-', '_')}_name`)}</option>
        {/each}
      </select>
    </label>
    {#if trackId !== easy.id}<p class="muted">{t('ai_line_track_hint')}</p>{/if}
  {/if}
  <label class="slider">
    {t('ai_line_speed', { n: speed })}
    <input type="range" min="20" max="100" step="10" bind:value={speed} onchange={reset} />
  </label>
  <label class="slider">
    {t('ai_line_turn', { n: manual })}
    <input type="range" min="0" max="100" step="5" bind:value={manual} />
  </label>

  <div class="buttons">
    <button type="button" class="secondary" onclick={tryMine}>{t('ai_line_try_mine')}</button>
    <button type="button" class="button" onclick={tuneRound}>{t('ai_line_tune_round')}</button>
    <button type="button" class="secondary" onclick={tuneAll}>{t('ai_line_tune_all')}</button>
  </div>

  <canvas bind:this={canvas} class="track" aria-hidden="true"></canvas>

  <p aria-live="polite" data-testid="ai-line-best">
    {#if best}
      {t('ai_line_best', { n: best.turn })}
      {result(best)}
      {#if finishedTuning}{t('ai_line_done')}{/if}
    {:else}
      {t('ai_line_start')}
    {/if}
  </p>

  {#if shown.length}
    <h2>{t('ai_line_tries')}</h2>
    <ol class="tries" reversed>
      {#each shown as run, i (tries.length - i)}
        <li class:best={run === best} class:worse={best !== null && cost(run) > cost(best)}>
          {t('ai_line_try', { n: run.turn })}
          {result(run)}
        </li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .lab {
    display: grid;
    gap: var(--space-3);
  }
  .slider {
    display: grid;
    gap: var(--space-1);
    min-height: var(--tap);
  }
  .slider select {
    width: min(100%, 280px);
    min-height: var(--tap);
    font: inherit;
  }
  .slider input {
    width: min(100%, 280px);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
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
  .track {
    width: 100%;
    max-width: 336px;
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  h2 {
    font-size: 1.1rem;
    margin: 0;
  }
  .tries {
    margin: 0;
    padding-left: 2.5em;
  }
  .tries li.best {
    font-weight: 700;
  }
  .tries li.worse {
    color: var(--color-muted);
  }
</style>
