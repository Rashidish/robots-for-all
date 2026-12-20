<script lang="ts">
  // Big screen CI v1.1 §2a: several events on one screen. One panel per event (2, 3 or 4 across;
  // 5 to 8 as two rows of four), each with its header band in its own CI colour, a gold status
  // chip, the live timer (or how many teams are judged), now and next, and the top three. A
  // Coming up strip runs across the bottom. With ?rotate=<20–60> each event fills the screen in
  // turn, then the All events view again. Each event keeps its own news: when one event's
  // connection drops, only its panel shows the gold "Reconnecting…" chip. EV-BS3: the day's name
  // in the header when every event gives the same one, where each event runs, and the round.
  import { onDestroy, onMount } from 'svelte';
  import { shownName } from '../competitions/board';
  import { whoEnters } from '../competitions/entrant';
  import { arenas, mmss, tableNow, venueTime, type Slot } from '../competitions/eventday';
  import {
    asker,
    boardValue,
    comingUp,
    judged,
    loadScreen,
    panelBand,
    panelColumns,
    type ScreenState,
    sharedDayName
  } from '../competitions/screen-data';

  interface Props {
    events: string[];
    rotate: number | null;
    labels: Record<string, string>;
  }
  let { events, rotate, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key));
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let states = $state<Record<string, ScreenState>>({});
  let now = $state(Date.now());
  // Rotation: -1 is the All events view, 0..n-1 one event full screen.
  let focus = $state(-1);
  let grid = $state<HTMLElement | undefined>();

  const shown = $derived(
    events.map((id, i) => {
      const s = states[id];
      const news = s && (s.kind === 'live' || s.kind === 'stale') ? s : null;
      return { id, i, state: s, news, display: news?.news.display ?? null };
    })
  );
  const dayName = $derived(sharedDayName(shown.map((p) => p.display)));
  const live = $derived(shown.filter((p) => p.state?.kind === 'live' && p.display).length);
  const visible = $derived(focus < 0 ? shown : shown.filter((p) => p.i === focus));
  const strip = $derived(
    comingUp(
      shown.flatMap((p) => (p.display ? [p.display] : [])),
      now
    )
  );

  // The columns are set through the style object (the page's security policy allows no style
  // attributes).
  $effect(() => {
    grid?.style.setProperty('--cols', String(panelColumns(visible.length)));
  });

  const slotText = (s: Slot | null) =>
    !s
      ? '–'
      : s.kind === 'break'
        ? t('comp_event_break')
        : `${s.team ?? t('comp_board_team')} (${t('comp_judge_run')} ${s.run})`;

  async function refresh() {
    const who = await whoEnters();
    await Promise.all(
      events.map(async (id) => {
        const s = await loadScreen(id, asker(id, who?.token), store());
        states = { ...states, [id]: s };
      })
    );
  }

  let ticker: ReturnType<typeof setInterval> | undefined;
  let poller: ReturnType<typeof setInterval> | undefined;
  let turner: ReturnType<typeof setInterval> | undefined;
  onMount(() => {
    void refresh();
    ticker = setInterval(() => (now = Date.now()), 1000);
    poller = setInterval(() => void refresh(), 20_000);
    if (rotate !== null)
      turner = setInterval(() => {
        focus = focus + 1 >= events.length ? -1 : focus + 1;
      }, rotate * 1000);
  });
  onDestroy(() => {
    clearInterval(ticker);
    clearInterval(poller);
    clearInterval(turner);
  });
</script>

<div class="all" data-testid="all-events">
  <header class="band dots">
    <img class="logo" src="/icons/logo-reverse.svg" alt={t('comp_screen_rfa')} />
    <span class="divider" aria-hidden="true"></span>
    {#if dayName}
      <h2 data-testid="screen-day-name">{dayName}</h2>
      <span class="sub">{t('comp_screen_all_events')}</span>
    {:else}
      <h2>{t('comp_screen_all_events')}</h2>
    {/if}
    <span class="right">
      <span class="count">{fill('comp_screen_events_live', { n: live })}</span>
      {#if rotate !== null}<span class="chip kind">{t('comp_screen_rotating')}</span>{/if}
      <span class="clock" aria-hidden="true">{venueTime(new Date(now).toISOString())}</span>
    </span>
  </header>

  <div class="panels" class:solo={focus >= 0} bind:this={grid}>
    {#each visible as p (p.id)}
      {@const d = p.display}
      <section
        class={`panel band-${panelBand(p.i)}`}
        aria-label={d?.name ?? t('comp_loading')}
        data-testid="event-panel"
      >
        <div class="panel-band">
          <h3>{d?.name ?? t('comp_loading')}</h3>
          {#if d?.venue}<span class="where">{d.venue}</span>{/if}
          {#if d && labels[`comp_format_${d.format.replaceAll('_', '')}`]}
            <span class="chip kind">{t(`comp_format_${d.format.replaceAll('_', '')}`)}</span>
          {/if}
        </div>
        <div class="panel-body">
          {#if p.state?.kind === 'stale'}
            <span class="chip gold" role="status" data-testid="panel-reconnecting">
              {fill('comp_screen_reconnecting', {
                time: venueTime(new Date(p.state.at).toISOString())
              })}
            </span>
          {:else if p.state?.kind === 'refused'}
            <p>{t('comp_board_refused')}</p>
          {:else if p.state?.kind === 'offline'}
            <span class="chip gold" role="status" data-testid="panel-reconnecting">
              {t('comp_screen_reconnecting_now')}
            </span>
          {/if}
          {#if d && p.news}
            {@const rows = p.news.news.rows}
            {#if d.slots.length > 0}
              {#each focus >= 0 ? arenas(d.slots) : arenas(d.slots).slice(0, 1) as arena (arena)}
                {@const s = tableNow(d.slots, arena, d.cycle_seconds, now)}
                <div class="run">
                  {#if p.state?.kind === 'live'}
                    <span class="chip gold">
                      {s.now?.kind === 'run' && s.now.run !== null
                        ? fill('comp_screen_round_running', { n: s.now.run })
                        : s.now
                          ? t('comp_screen_running')
                          : t('comp_screen_live')}
                    </span>
                  {/if}
                  {#if focus >= 0}<h4>{t('comp_event_table')} {arena}</h4>{/if}
                  <p class="timer">{mmss(s.secondsLeft)}</p>
                  <p class="who">
                    <span class="tag now">{t('comp_screen_now')}</span>
                    {slotText(s.now)}
                  </p>
                  <p class="who later">
                    <span class="tag next">{t('comp_screen_next')}</span>
                    {slotText(s.next)}
                  </p>
                </div>
              {/each}
            {:else}
              {@const j = judged(rows)}
              <p class="judged">{fill('comp_screen_judged', { n: j.done, total: j.total })}</p>
            {/if}
            {#if rows.length > 0}
              <ol class="top">
                {#each rows.filter((r) => r.place <= 3).slice(0, 3) as r (r.place)}
                  <li>
                    <span class="rank" class:gold={r.place === 1} class:petrol={r.place !== 1}>
                      {r.place}
                    </span>
                    <span class="name">{shownName(r, t)}</span>
                    <span class="value">{boardValue(r, t)}</span>
                  </li>
                {/each}
              </ol>
            {/if}
            <a class="own" href={`?c=${p.id}`}>{t('comp_screen_this_event')}</a>
          {/if}
        </div>
      </section>
    {/each}
  </div>

  {#if strip.length > 0}
    <section class="strip" aria-label={t('comp_screen_schedule')}>
      <h3><span class="dot" aria-hidden="true"></span>{t('comp_screen_schedule')}</h3>
      <ol>
        {#each strip as c (`${c.event}-${c.arena}-${c.starts_at}`)}
          <li>
            <strong>{venueTime(c.starts_at)}</strong>
            {c.event} · {c.team ?? t('comp_board_team')}
          </li>
        {/each}
      </ol>
    </section>
  {/if}
</div>

<style>
  .all {
    display: flex;
    flex-direction: column;
    gap: calc(var(--h) * 2);
  }
  .band {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 1.5);
    min-height: calc(var(--h) * 11);
    box-sizing: border-box;
    padding: calc(var(--h) * 1.5) calc(var(--h) * 3);
    border-radius: var(--radius-banner);
    background-color: var(--color-brand);
    color: var(--color-on-banner);
  }
  .logo {
    height: calc(var(--h) * 6);
    width: auto;
  }
  .divider {
    align-self: stretch;
    width: 2px;
    background: var(--color-on-banner);
    opacity: 0.5;
  }
  .band h2 {
    margin: 0;
    color: var(--color-on-banner);
    font-size: max(1.25rem, calc(var(--h) * 4.5));
  }
  .right {
    margin-left: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 2);
  }
  .count,
  .clock {
    font-size: max(1rem, calc(var(--h) * 3));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .chip {
    display: inline-block;
    padding: calc(var(--h) * 0.5) calc(var(--h) * 1.5);
    border-radius: 999px;
    font-size: max(0.875rem, calc(var(--h) * 2.2));
    font-weight: 700;
    line-height: 1.2;
  }
  .chip.kind {
    background: var(--color-banner-schools);
    color: var(--color-on-banner);
    border: 2px solid var(--color-on-banner);
  }
  .gold {
    background: var(--color-gold);
    color: var(--color-on-gold);
  }
  .petrol {
    background: var(--color-brand);
    color: var(--color-on-banner);
  }

  .panels {
    --cols: 1;
    display: grid;
    grid-template-columns: 1fr;
    gap: calc(var(--h) * 2);
  }
  @media (min-width: 48rem) {
    .panels {
      grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    }
  }
  .panel {
    --panel: var(--color-brand);
    display: flex;
    flex-direction: column;
    background: var(--color-screen-card);
    border: 2px solid var(--color-screen-edge);
    border-radius: var(--radius-banner);
    overflow: hidden;
  }
  .band-schools {
    --panel: var(--color-banner-schools);
  }
  .band-families {
    --panel: var(--color-banner-families);
  }
  .band-clubs {
    --panel: var(--color-banner-clubs);
  }
  .panel-band {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 1);
    padding: calc(var(--h) * 1.5) calc(var(--h) * 2);
    background: var(--panel);
    color: var(--color-on-banner);
  }
  .panel-band h3 {
    margin: 0;
    color: var(--color-on-banner);
    font-size: max(1.125rem, calc(var(--h) * 3.4));
    overflow-wrap: anywhere;
  }
  .where,
  .band .sub {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .panel-body {
    display: flex;
    flex-direction: column;
    gap: calc(var(--h) * 1);
    padding: calc(var(--h) * 1.5) calc(var(--h) * 2);
  }
  .panel-body > .chip,
  .run > .chip {
    align-self: flex-start;
  }
  .solo .run {
    display: inline-block;
    margin-right: calc(var(--h) * 4);
  }
  .run h4 {
    margin: calc(var(--h) * 0.5) 0 0;
    color: var(--color-screen-accent);
  }
  .panel-body {
    container-type: inline-size;
  }
  .timer {
    margin: 0;
    font-size: min(calc(var(--h) * 11), 30cqi);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    line-height: 1.05;
  }
  .solo .timer {
    font-size: min(calc(var(--h) * 18), 30cqi);
  }
  .judged {
    margin: 0;
    font-size: max(1.125rem, calc(var(--h) * 4.5));
    font-weight: 700;
  }
  .who {
    margin: 0;
    font-size: max(1rem, calc(var(--h) * 3.2));
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .who.later {
    color: var(--color-screen-muted);
  }
  .tag {
    display: inline-block;
    min-width: 4.8em;
    margin-right: calc(var(--h) * 1);
    padding: calc(var(--h) * 0.3) calc(var(--h) * 1);
    border-radius: calc(var(--h) * 0.8);
    font-size: max(0.75rem, calc(var(--h) * 2));
    font-weight: 800;
    text-align: center;
    text-transform: uppercase;
  }
  .tag.now {
    background: var(--color-brand);
    color: var(--color-on-banner);
  }
  .tag.next {
    border: 2px solid var(--color-screen-accent);
    color: var(--color-screen-accent);
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .top li {
    display: flex;
    align-items: center;
    gap: calc(var(--h) * 1);
    padding: calc(var(--h) * 0.5) 0;
    font-size: max(1rem, calc(var(--h) * 2.8));
  }
  .rank {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.8em;
    height: 1.8em;
    border-radius: 50%;
    font-weight: 800;
  }
  .name {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .value {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .own {
    color: var(--color-screen-accent);
    font-size: max(0.875rem, calc(var(--h) * 2.2));
  }
  .strip {
    background: var(--color-screen-card);
    border: 2px solid var(--color-screen-edge);
    border-radius: var(--radius-banner);
    padding: calc(var(--h) * 1.5) calc(var(--h) * 2.5);
  }
  .strip h3 {
    margin: 0 0 calc(var(--h) * 1);
    color: var(--color-screen-accent);
    font-size: max(1rem, calc(var(--h) * 2.6));
    text-transform: uppercase;
  }
  .strip ol {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--h) * 1) calc(var(--h) * 4);
    font-size: max(1rem, calc(var(--h) * 2.6));
  }
  .dot {
    display: inline-block;
    width: 0.6em;
    height: 0.6em;
    margin-right: 0.4em;
    border-radius: 50%;
    background: var(--color-screen-accent);
  }
</style>
