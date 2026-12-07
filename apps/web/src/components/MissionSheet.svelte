<script lang="ts">
  // Event builder EV-d (spec EV-17, EV-18, EV-23): the referee's mission screen. The round timer
  // from the template, the field set-up drawn for this round (the same on every referee's phone),
  // and one counter per item and penalty; the total is worked out here as the database will
  // (scoreSheet), and only the counts are sent. Items and penalties are the template's own words.
  import { onDestroy } from 'svelte';
  import { drawSeed, type Scoring } from '../competitions/judging';
  import {
    clock,
    drawField,
    drawFor,
    scoreSheet,
    sheetFor,
    timerShows
  } from '../../../../packages/events/src/scoring';

  interface Props {
    competition: string;
    scoring: Scoring;
    round: number;
    /** The team's category: its sheet, and the draw when the template draws for it. */
    category: string | null;
    counts: Record<string, number>;
    labels: Record<string, string>;
  }
  let { competition, scoring, round, category, counts = $bindable(), labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // Each team plays its category's sheet (or the one for all), and gets the field draw only
  // when the template draws for its category (EV-23); otherwise the rulebook's fixed layout.
  const sheet = $derived(sheetFor(scoring, category));
  const score = $derived(sheet ? scoreSheet(sheet, counts) : null);
  const ownDraw = $derived(drawFor(scoring.draw, category));
  const draw = $derived(ownDraw ? drawField(ownDraw, drawSeed(competition), round) : null);
  const pieceName = (id: string) => scoring.draw?.pieces.find((p) => p.id === id)?.label ?? id;

  const count = (id: string) => counts[id] ?? 0;
  function change(id: string, by: number, max: number | undefined) {
    const n = Math.max(0, Math.min(max ?? 100, count(id) + by));
    counts = { ...counts, [id]: n };
  }

  // The round timer: performance.now() at the start, the time so far once stopped.
  let startedAt = $state<number | null>(null);
  let stoppedAfter = $state<number | null>(null);
  let now = $state(0);
  let frame = 0;
  const elapsed = $derived(stoppedAfter ?? (startedAt === null ? 0 : Math.max(0, now - startedAt)));
  const shown = $derived(scoring.timer ? timerShows(scoring.timer, elapsed) : null);
  function tick() {
    now = performance.now();
    if (startedAt !== null && stoppedAfter === null) frame = requestAnimationFrame(tick);
  }
  function start() {
    startedAt = performance.now();
    stoppedAfter = null;
    now = startedAt;
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    if (startedAt === null) return;
    stoppedAfter = performance.now() - startedAt;
    cancelAnimationFrame(frame);
  }
  onDestroy(() => cancelAnimationFrame(frame));
</script>

{#if !sheet}
  <p class="error" role="alert">{t('comp_mission_no_sheet')}</p>
{:else}
  {#if scoring.timer && shown}
    <section aria-label={t('comp_mission_timer')}>
      <p class="time" aria-live="off">{clock(shown.seconds)}</p>
      {#if shown.over}<p role="status"><strong>{t('comp_mission_time_up')}</strong></p>{/if}
      <div class="timer">
        {#if startedAt === null || (stoppedAfter !== null && scoring.timer.reset === 'restart')}
          <button type="button" class="big" onclick={start}>{t('comp_mission_start')}</button>
        {:else if stoppedAfter === null && scoring.timer.early_stop && !shown.over}
          <button type="button" class="big" onclick={stop}>{t('comp_mission_stop')}</button>
        {/if}
      </div>
      {#if scoring.timer.reset === 'keep_time_and_penalties'}
        <p class="muted">{t('comp_mission_reset_keeps')}</p>
      {/if}
    </section>
  {/if}

  {#if draw}
    <section>
      <h3>{t('comp_mission_field')}</h3>
      {#if scoring.draw?.mirrored}
        <p class="muted">{t('comp_mission_mirrored')}</p>
      {/if}
      <ul role="list" class="draw">
        {#each draw.a as p (p.position)}
          <li>{t('comp_mission_position')} {p.position}: {pieceName(p.piece)}</li>
        {/each}
      </ul>
      {#if !scoring.draw?.mirrored}
        <h4>{t('comp_mission_half_b')}</h4>
        <ul role="list" class="draw">
          {#each draw.b as p (p.position)}
            <li>{t('comp_mission_position')} {p.position}: {pieceName(p.piece)}</li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  <fieldset>
    <legend>{t('comp_mission_items')}</legend>
    {#each sheet.items as i (i.id)}
      <div class="counter">
        <span>{i.label} <small>({i.points}{i.max ? ` × ${i.max}` : ''})</small></span>
        <button
          type="button"
          aria-label={`${t('comp_mission_less')}: ${i.label}`}
          onclick={() => change(i.id, -1, i.max)}
        >
          −
        </button>
        <strong>{count(i.id)}</strong>
        <button
          type="button"
          aria-label={`${t('comp_mission_more')}: ${i.label}`}
          onclick={() => change(i.id, 1, i.max)}
        >
          +
        </button>
      </div>
    {/each}
  </fieldset>
  {#if sheet.bonuses.length > 0}
    <fieldset>
      <legend>{t('comp_mission_bonuses')}</legend>
      {#each sheet.bonuses as b (b.id)}
        <p>
          {b.label} ({b.points}):
          <strong>
            {score?.lines.find((l) => l.id === b.id)?.count ? t('comp_mission_earned') : '—'}
          </strong>
        </p>
      {/each}
    </fieldset>
  {/if}
  {#if sheet.penalties.length > 0}
    <fieldset>
      <legend>{t('comp_mission_penalties')}</legend>
      {#each sheet.penalties as p (p.id)}
        <div class="counter">
          <span>{p.label} <small>(−{p.points})</small></span>
          <button
            type="button"
            aria-label={`${t('comp_mission_less')}: ${p.label}`}
            onclick={() => change(p.id, -1, p.max)}
          >
            −
          </button>
          <strong>{count(p.id)}</strong>
          <button
            type="button"
            aria-label={`${t('comp_mission_more')}: ${p.label}`}
            onclick={() => change(p.id, 1, p.max)}
          >
            +
          </button>
        </div>
      {/each}
    </fieldset>
  {/if}
  <p>{t('comp_judge_total')} <strong>{score?.total ?? 0}</strong></p>
  <p>
    <a href={`/competitions/sheet/${scoring.template}/?c=${competition}`}>
      {t('comp_mission_print')}
    </a>
  </p>
{/if}

<style>
  .time {
    font-size: 3rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
    margin: 0;
  }
  .timer {
    display: grid;
    gap: var(--space-2);
  }
  .big {
    font-size: 1.25rem;
    min-height: 64px;
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
  .counter {
    display: grid;
    grid-template-columns: 1fr auto 2.5rem auto;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .counter strong {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .draw {
    padding-left: 1.2rem;
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
</style>
