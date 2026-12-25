<script lang="ts">
  // Competitions CPT-4b (spec CP-17 to CP-19): the big screen and on deck. Any laptop, TV,
  // projector or phone opens /competitions/screen/?c=<id> (no install): the timer and what each
  // table runs now, next and on deck, the live leaderboard, the schedule, and award slides once
  // the results are confirmed; it turns through them by itself. With &table=<n> it shows one
  // table, large, on a phone beside it. Team names and nicknames only. It asks for news every 20
  // seconds and keeps the last state, so a dropped connection doesn't blank the screen.
  // Projector mode (event builder EV-51): ?full=1 or the Full screen button fills the whole
  // screen (no site header or menu, text sized to the screen), in the browser's full-screen view
  // where it has one; Escape leaves it. The screen is kept awake while the page is shown.
  // Big screen CI v1.1 (owner, 2026-12-20): always dark; a petrol header band with the reverse
  // logo, the event, its kind, the view and the clock; table cards with a gold Running chip; the
  // leaderboard beside the tables with gold and petrol rank chips; the bracket with the
  // champion's path in gold; the awards as a podium; a gold "Reconnecting…" chip when the
  // connection drops. With ?events=a,b,c (2 or more events) it is the All events view instead.
  // EV-BS3: the hall in the header, the round in each Running chip, the scored run's items at the
  // foot of a table's card (Rhinos found ●●○ 2 of 3), a Last run strip, and special awards cards.
  // EV-SF-e (EV-91): a Tables view with each hall's tables and the project ID on each. EV-SF-f
  // (EV-92): a gold chip in the header while a hall is learners and judges only.
  import { onDestroy, onMount } from 'svelte';
  import EventBrand from './EventBrand.svelte';
  import AllEvents from './AllEvents.svelte';
  import ScreenPicker from './ScreenPicker.svelte';
  import { type Branding, loadBranding, shows } from '../competitions/branding';
  import type { Bracket as BracketData } from '../competitions/bracket';
  import { whoEnters } from '../competitions/entrant';
  import { fetchEventNames } from '../competitions/event-names';
  import Bracket from './Bracket.svelte';
  import { type BoardRow, bracketKey, byBracket, shownName } from '../competitions/board';
  import {
    arenas,
    type Display,
    mmss,
    type Slot,
    tableNow,
    keep,
    kept,
    venueTime
  } from '../competitions/eventday';
  import {
    callout,
    callsTeams,
    dueAnnouncements,
    type EventVoice,
    queueCalls,
    type ScreenVoice,
    type SpokenAnnouncement
  } from '../competitions/callouts';
  import { browserSpeaker, type Speaker } from '../junior/one-voice';
  import { clipSpeaker } from '../voice/clip-speaker';
  import { canPlayOpus } from '../voice/opus';
  import { keepAwake, wantsProjector, withProjector } from '../competitions/projector';
  import { clock, nowAndNext, type NowNextSession } from '../competitions/programme';
  import {
    asker,
    boardValue,
    loadScreen,
    podium,
    progressDots,
    rotateSeconds,
    runValue,
    screenEvents,
    secondsSince,
    tableProgress
  } from '../competitions/screen-data';
  import {
    closedNow,
    type HallClosure,
    hallBoard,
    type TablePlan,
    timeSpan
  } from '../competitions/table-plan';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
    voice?: ScreenVoice | null;
  }
  let { labels, voice = null }: Props = $props();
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

  let id = $state('');
  // Several events (big screen CI §2a): the All events view takes over.
  let events = $state<string[]>([]);
  let picking = $state(false);
  let rotate = $state<number | null>(null);
  let branding = $state<Branding | null>(null);
  let table = $state<number | null>(null);
  let display = $state<Display | null>(null);
  let rows = $state<BoardRow[]>([]);
  // Match play (CPT-4c): the bracket is a view of its own.
  let bracket = $state<BracketData | null>(null);
  // EV-k2b: today's programme sessions still to finish (null without a programme).
  let programme = $state<NowNextSession[] | null>(null);
  const sessions = $derived(nowAndNext(programme ?? [], now));
  // EV-SF-e, EV-SF-f: the table plan and judging times, as a signed-out visitor sees them.
  let plan = $state<TablePlan | null>(null);
  let hallTimes = $state<HallClosure[] | null>(null);
  const board = $derived(
    plan?.on && plan.projects.some((p) => p.table_id) ? hallBoard(plan) : null
  );
  const shutNow = $derived((hallTimes ?? []).filter((c) => closedNow([c], c.hall, now) !== null));
  let now = $state(Date.now());
  let view = $state(0);
  let stale = $state(false);
  // When the news on screen was seen (big screen CI §3: "results as at 10:41").
  let newsAt = $state(0);
  let problem = $state('');
  let projector = $state(false);
  // In the browser's own full-screen view (not every browser or TV has one).
  let browserFull = $state(false);
  let root = $state<HTMLElement | undefined>();
  let band = $state<HTMLElement | undefined>();
  const canFill = () => typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const VIEWS = ['deck', 'programme', 'tables', 'bracket', 'schedule', 'awards'] as const;
  const views = $derived(
    VIEWS.filter((v) =>
      v === 'awards'
        ? display?.confirmed && rows.length > 0
        : v === 'bracket'
          ? bracket !== null
          : v === 'programme'
            ? sessions.now.length + sessions.next.length > 0
            : v === 'tables'
              ? board !== null
              : v !== 'schedule' || (display?.slots.length ?? 0) > 0
    )
  );
  const current = $derived(
    table !== null ? 'deck' : (views[view % Math.max(1, views.length)] ?? 'deck')
  );
  const viewName: Record<(typeof VIEWS)[number], string> = {
    deck: 'comp_screen_live',
    programme: 'comp_screen_programme',
    tables: 'comp_tp_screen',
    bracket: 'comp_match_knockout',
    schedule: 'comp_screen_schedule',
    awards: 'comp_screen_awards'
  };
  const kindKey = $derived(display ? `comp_format_${display.format.replaceAll('_', '')}` : '');
  const groups = $derived(byBracket(rows));
  // The tables share the screen with the leaderboard when there is one (screen 1 of the mock-up).
  const withBoard = $derived(table === null && rows.length > 0);

  // Children's names on the big screen (EN-b2): only for a signed-in adult who may see the
  // results, only where the approval lists the big screen; in memory only, asked again every five
  // minutes so a parent's Stop reaches the screen.
  let realNames = $state<Map<string, string>>(new Map());
  let namesAt = 0;
  const nameOf = (r: BoardRow) =>
    (r.kind === 'learner' && r.name && realNames.get(r.name)) || shownName(r, t);

  async function refresh() {
    const who = await whoEnters();
    if (who?.owner === 'adult' && Date.now() - namesAt > 5 * 60_000) {
      namesAt = Date.now();
      void fetchEventNames(id, 'big_screen', who.token).then((n) => (realNames = n));
    }
    const ask = asker(id, who?.token);
    if (branding === null)
      void loadBranding(() => ask<Branding | null>('competition_branding_of'), store(), id).then(
        (b) => (branding = b)
      );
    // EV-VA-a (migration 0457): the event's call-outs; kept as they were when offline.
    if (voice?.on)
      void dbCall<EventVoice | null>('event_voice', { p_comp: id }, who?.token ?? null)
        .then((v) => (eventVoice = v))
        .catch(() => {});
    // EV-VA-b1 (migration 0461): the programme announcements, kept on the screen so the timed
    // ones still play offline.
    if (voice?.on) {
      announcements ??= kept<SpokenAnnouncement[]>(store(), SPOKEN_KEY, id)?.value ?? null;
      void dbCall<SpokenAnnouncement[] | null>(
        'spoken_announcements',
        { p_comp: id },
        who?.token ?? null
      )
        .then((list) => {
          announcements = list ?? [];
          keep(store(), SPOKEN_KEY, id, announcements);
        })
        .catch(() => {});
    }
    void Promise.all([
      dbCall<TablePlan | null>('table_plan', { p_comp: id }).catch(() => plan),
      dbCall<HallClosure[] | null>('hall_closures', { p_comp: id }).catch(() => hallTimes)
    ]).then(([p, c]) => {
      plan = p;
      hallTimes = c;
    });
    const s = await loadScreen(id, ask, store());
    if (s.kind === 'refused') {
      problem = t('comp_board_refused');
      return;
    }
    if (s.kind === 'offline') {
      problem = t('comp_event_offline');
      stale = true;
      return;
    }
    ({ display, rows, bracket, programme } = s.news);
    newsAt = s.at;
    stale = s.kind === 'stale';
    problem = display ? '' : t('comp_screen_no_event_day');
  }

  // An outside organiser's colour (EV-26, big screen CI §1) on the header band, set through the
  // style object (the page's security policy allows no style attributes).
  $effect(() => {
    const colour = shows(branding, 'big_screen') ? branding?.colour : null;
    if (band) {
      if (colour) band.style.setProperty('--band', colour);
      else band.style.removeProperty('--band');
    }
  });

  const slotText = (s: Slot | null) =>
    !s
      ? '–'
      : s.kind === 'break'
        ? t('comp_event_break')
        : `${s.team ?? t('comp_board_team')} (${t('comp_judge_run')} ${s.run})`;
  const upcoming = (arena: number) =>
    (display?.slots ?? [])
      .filter(
        (s) =>
          s.arena === arena && Date.parse(s.starts_at) + (display?.cycle_seconds ?? 0) * 1000 > now
      )
      .slice(0, 8);

  // Voice VO-d5: spoken countdowns, off until someone at the screen turns Sound on (browsers
  // only let a page speak after a tap). Each call is said once, however many tables cross it.
  let sound = $state(false);
  let speaker: Speaker | null = null;
  let lastLeft = new Map<number, number>();
  // EV-VA-a (EV-94): teams called to their table as they become next or on deck, once each;
  // the teams already waiting when Sound goes on aren't called (primed).
  let eventVoice = $state<EventVoice | null>(null);
  let called = new Set<string>();
  let primed = false;
  // EV-VA-b1 (EV-95): programme announcements, each said once at its time or after a tap.
  const SPOKEN_KEY = 'rfa-screen-spoken';
  let announcements: SpokenAnnouncement[] | null = null;
  let announced = new Set<string>();
  function toggleSound() {
    sound = !sound;
    primed = false;
    if (sound && voice)
      speaker ??= clipSpeaker(browserSpeaker(voice.lang), voice.phrases, canPlayOpus());
    if (!sound) speaker?.cancel();
  }
  function tick() {
    now = Date.now();
    // Announcements come before the queue: they are said even with no schedule on the screen.
    if (sound && speaker && eventVoice?.on && announcements) {
      const due = dueAnnouncements(announced, announcements, now);
      if (due.length) {
        speaker.speak(due.join(' '), () => {});
        return;
      }
    }
    const d = display;
    if (!d) return;
    const left = new Map(
      (table !== null ? [table] : arenas(d.slots)).map((a) => [
        a,
        tableNow(d.slots, a, d.cycle_seconds, now).secondsLeft
      ])
    );
    const say = sound ? callout(lastLeft, left) : null;
    lastLeft = left;
    if (say && speaker) speaker.speak(t(say), () => {});
    if (sound && speaker && eventVoice && callsTeams(eventVoice)) {
      const tables = (table !== null ? [table] : arenas(d.slots)).map((a) =>
        tableNow(d.slots, a, d.cycle_seconds, now)
      );
      // A countdown said this second goes first; the calls wait for the next second. Several
      // calls together are said as one, so none cuts another off.
      if (!primed) queueCalls(called, tables, eventVoice.moments, true);
      else if (!say) {
        const calls = queueCalls(called, tables, eventVoice.moments);
        if (calls.length)
          speaker.speak(
            calls.map((c) => fill(c.key, { team: c.team, table: c.table })).join(' '),
            () => {}
          );
      }
      primed = true;
    }
  }

  function remember(on: boolean) {
    history.replaceState(history.state, '', location.pathname + withProjector(location.search, on));
  }
  function enterProjector() {
    projector = true;
    remember(true);
    if (canFill() && root && !document.fullscreenElement)
      root.requestFullscreen().catch(() => {
        // Refused (no tap, or a TV browser without it): the layout still fills the window.
      });
  }
  function exitProjector() {
    projector = false;
    remember(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  function onFullChange() {
    const was = browserFull;
    browserFull = !!document.fullscreenElement;
    // Leaving the browser's full-screen view (its own Escape) leaves projector mode too.
    if (was && !browserFull && projector) {
      projector = false;
      remember(false);
    }
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && projector && !browserFull) exitProjector();
  }

  let ticker: ReturnType<typeof setInterval> | undefined;
  let poller: ReturnType<typeof setInterval> | undefined;
  let turner: ReturnType<typeof setInterval> | undefined;
  let stopAwake = () => {};
  onMount(() => {
    projector = wantsProjector(location.search);
    stopAwake = keepAwake(navigator, document);
    document.addEventListener('fullscreenchange', onFullChange);
    document.addEventListener('keydown', onKey);
    const q = new URLSearchParams(location.search);
    const list = screenEvents(location.search);
    if (q.has('events') && list.length > 1) {
      events = list;
      rotate = rotateSeconds(location.search);
      return;
    }
    id = list[0] ?? q.get('c') ?? '';
    const n = Number(q.get('table'));
    table = Number.isInteger(n) && n > 0 ? n : null;
    if (!id) {
      // No event in the address: the organiser picks the events to show (§2a).
      picking = true;
      return;
    }
    void refresh();
    ticker = setInterval(tick, 1000);
    poller = setInterval(() => void refresh(), 20_000);
    turner = setInterval(() => (view += 1), 15_000);
  });
  onDestroy(() => {
    stopAwake();
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', onFullChange);
      document.removeEventListener('keydown', onKey);
    }
    clearInterval(ticker);
    clearInterval(poller);
    clearInterval(turner);
    speaker?.cancel();
  });
</script>

<div
  class="screen"
  class:one={table !== null}
  class:projector
  bind:this={root}
  data-testid="big-screen"
>
  <div class="controls">
    {#if !projector || (!browserFull && canFill())}
      <button type="button" class="full" data-testid="screen-full" onclick={enterProjector}>
        {t('comp_screen_full')}
      </button>
    {/if}
    {#if projector}
      <button type="button" class="full" data-testid="screen-full-exit" onclick={exitProjector}>
        {t('comp_screen_full_exit')}
      </button>
    {/if}
  </div>
  {#if events.length > 1}
    <AllEvents {events} {rotate} {labels} />
  {/if}
  {#if picking}<ScreenPicker {labels} />{/if}
  {#if problem}<p role="alert" class="problem">{problem}</p>{/if}
  {#if display}
    <header class="band dots" bind:this={band}>
      {#if shows(branding, 'big_screen') && branding}
        <div class="their"><EventBrand {branding} {labels} big /></div>
        <img class="logo small" src="/icons/logo-reverse.svg" alt={t('comp_screen_rfa')} />
      {:else}
        <img class="logo" src="/icons/logo-reverse.svg" alt={t('comp_screen_rfa')} />
      {/if}
      <span class="divider" aria-hidden="true"></span>
      <h2>{display.name}</h2>
      {#if display.venue}<span class="venue" data-testid="screen-venue">{display.venue}</span>{/if}
      {#if labels[kindKey]}<span class="chip kind">{t(kindKey)}</span>{/if}
      <span class="right">
        {#if stale}
          <span class="chip gold stale" role="status">
            {fill('comp_screen_reconnecting', { time: venueTime(new Date(newsAt).toISOString()) })}
          </span>
        {/if}
        {#each shutNow as c (c.id)}
          <span class="chip gold" data-testid="screen-hall-closed">
            {t('comp_hr_screen_closed')}: {c.hall_name ?? t('comp_hr_every_hall')}
            {timeSpan(c.starts_at, c.ends_at)}
          </span>
        {/each}
        <span class="view">{t(viewName[current])}</span>
        <span class="clock" aria-hidden="true">{venueTime(new Date(now).toISOString())}</span>
      </span>
      {#if voice?.on}
        <button
          type="button"
          class="sound"
          aria-pressed={sound}
          data-testid="screen-sound"
          onclick={toggleSound}
        >
          {sound ? t('comp_voice_sound_off') : t('comp_voice_sound_on')}
        </button>
      {/if}
    </header>
    {#if current === 'deck'}
      <div class="live" class:with-board={withBoard}>
        <div class="tables">
          {#each table !== null ? [table] : arenas(display.slots) as arena (arena)}
            {@const s = tableNow(display.slots, arena, display.cycle_seconds, now)}
            {@const p = tableProgress(display, arena, s.now)}
            <section class="card table" aria-label={`${t('comp_event_table')} ${arena}`}>
              <div class="table-head">
                <h3>{t('comp_event_table')} {arena}</h3>
                {#if s.now}
                  <span class="chip gold">
                    {s.now.kind === 'run' && s.now.run !== null
                      ? fill('comp_screen_round_running', { n: s.now.run })
                      : t('comp_screen_running')}
                  </span>
                {/if}
              </div>
              <p class="timer" aria-live="off">{mmss(s.secondsLeft)}</p>
              <p class="who">
                <span class="tag now">{t('comp_screen_now')}</span>
                {slotText(s.now)}
              </p>
              <p class="who">
                <span class="tag next">{t('comp_screen_next')}</span>
                {slotText(s.next)}
              </p>
              <p class="who later">
                <span class="tag deck">{t('comp_screen_on_deck')}</span>
                {slotText(s.onDeck)}
              </p>
              {#if p?.items}
                <div class="progress" data-testid="table-progress">
                  <p class="progress-who">{p.team} · {t('comp_judge_run')} {p.run}</p>
                  {#each p.items as it (it.label)}
                    <p class="item">
                      <span class="item-label">{it.label}</span>
                      <span class="item-dots" aria-hidden="true">
                        {progressDots(it.count, it.max)}
                      </span>
                      <span>{fill('comp_screen_count_of', { count: it.count, max: it.max })}</span>
                    </p>
                  {/each}
                </div>
              {/if}
            </section>
          {/each}
          {#if table === null && display.last_run?.team}
            {@const r = display.last_run}
            <p class="card last-run" data-testid="screen-last-run">
              <span class="tag deck">{t('comp_screen_last_run')}</span>
              <strong>{r.team}</strong>
              <span>{t('comp_judge_run')} {r.run}</span>
              {#if r.arena !== null}<span>{t('comp_event_table')} {r.arena}</span>{/if}
              <span class="value">{runValue(r, t)}</span>
            </p>
          {/if}
          {#if display.slots.length === 0 && !withBoard}<p>{t('comp_screen_no_schedule')}</p>{/if}
        </div>
        {#if withBoard}
          <aside class="card board" aria-label={t('comp_board_title')} data-testid="screen-board">
            {#each groups.slice(0, 1) as g (g.bracket)}
              <div class="board-head">
                <h3>{t('comp_board_title')}</h3>
                {#if groups.length > 1}<span class="sub">{t(bracketKey(g.bracket))}</span>{/if}
              </div>
              <ol>
                {#each g.rows.slice(0, 8) as r (r.place)}
                  <li class:first={r.place === 1} class:top={r.place <= 3}>
                    <span
                      class="rank"
                      class:gold={r.place === 1}
                      class:petrol={r.place === 2 || r.place === 3}
                    >
                      {r.place}
                    </span>
                    <span class="name">{nameOf(r)}</span>
                    <span class="value">{boardValue(r, t)}</span>
                  </li>
                {/each}
              </ol>
            {/each}
            <p class="updated">
              <span class="dot" aria-hidden="true"></span>
              {stale
                ? t('comp_screen_not_live')
                : fill('comp_screen_updated', { n: secondsSince(newsAt, now) })}
            </p>
          </aside>
        {/if}
      </div>
    {:else if current === 'programme'}
      <h3 class="title">{t('comp_screen_programme')}</h3>
      <div class="tables" data-testid="screen-programme">
        {#each [{ key: 'comp_screen_prog_now', list: sessions.now }, { key: 'comp_screen_prog_next', list: sessions.next }] as part (part.key)}
          {#if part.list.length}
            <section class="card" aria-label={t(part.key)}>
              <h4>{t(part.key)}</h4>
              <ol>
                {#each part.list as s (s.id)}
                  <li>
                    {clock(s.starts_at)}–{clock(s.ends_at)} · {s.title}{s.room
                      ? ` · ${s.room}`
                      : ''}
                  </li>
                {/each}
              </ol>
            </section>
          {/if}
        {/each}
      </div>
    {:else if current === 'tables' && board}
      <h3 class="title">{t('comp_tp_screen')}</h3>
      <div class="tables" data-testid="screen-tables">
        {#each board as h (h.id)}
          <section class="card" aria-label={h.name}>
            <h4>{h.name}</h4>
            <ol class="plan">
              {#each h.rows as r (r.label)}
                {#each r.tables.filter((x) => x.project) as x (x.id)}
                  <li>
                    <strong>{r.label}{x.number}</strong>
                    {x.project?.code} · {x.project?.name}
                  </li>
                {/each}
              {/each}
            </ol>
          </section>
        {/each}
      </div>
    {:else if current === 'bracket' && bracket}
      <Bracket {bracket} {labels} big />
    {:else if current === 'schedule'}
      <h3 class="title">{t('comp_screen_schedule')}</h3>
      <div class="tables">
        {#each arenas(display.slots) as arena (arena)}
          <section class="card">
            <h4>{t('comp_event_table')} {arena}</h4>
            <ol>
              {#each upcoming(arena) as s (s.slot)}
                <li>{venueTime(s.starts_at)} · {slotText(s)}</li>
              {/each}
            </ol>
          </section>
        {/each}
      </div>
    {:else}
      <div class="awards-head">
        <span class="chip gold">{t('comp_screen_awards')}</span>
        <h3>{t('comp_screen_final_results')}</h3>
      </div>
      {#each groups as g (g.bracket)}
        {#if groups.length > 1}<h4>{t(bracketKey(g.bracket))}</h4>{/if}
        <ol class="podium" aria-label={t('comp_screen_podium')}>
          {#each podium(g.rows) as r (r.place)}
            <li class={`place-${r.place}`}>
              <span class="podium-name">
                {t(`comp_cert_${['', 'first', 'second', 'third'][r.place]}`)}: {nameOf(r)}
              </span>
              <span class="value">{boardValue(r, t)}</span>
              <span class="step dots" aria-hidden="true">{r.place}</span>
            </li>
          {/each}
        </ol>
      {/each}
      {#if display.special_awards?.length}
        <h4 class="special-title">{t('comp_screen_special_awards')}</h4>
        <ul class="special" data-testid="screen-special-awards">
          {#each display.special_awards as a, i (`${a.kind}-${a.name ?? ''}`)}
            <li class={`card award award-${i % 3}`}>
              <span class="award-name">{a.name ?? t(`comp_award_${a.kind}`)}</span>
              <strong>{a.team}</strong>
            </li>
          {/each}
        </ul>
      {/if}
      <p class="certs">{t('comp_screen_certs_ready')}</p>
    {/if}
  {/if}
</div>

<style>
  /* Sizes come from the screen's height in projector mode (big screen CI §1: timers about 18%,
     team names about 4.5%, nothing under about 2%); on a page they stay readable on a phone. */
  .screen {
    --h: min(0.55rem, 1.2vw);
    --band: var(--color-brand);
    background: var(--color-screen-bg);
    color: var(--color-screen-text);
    border-radius: var(--radius-banner);
    padding: var(--space-3);
    font-size: max(1rem, calc(var(--h) * 3.2));
    line-height: 1.3;
  }
  .projector {
    --h: 1vh;
    position: fixed;
    inset: 0;
    z-index: 1000;
    overflow: auto;
    border-radius: 0;
    padding: calc(var(--h) * 2) calc(var(--h) * 3);
    font-size: calc(var(--h) * 3.2);
  }
  .one {
    --h: min(1rem, 2.6vw);
  }
  .projector.one {
    --h: 1.6vh;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }
  .projector .controls {
    position: absolute;
    bottom: calc(var(--h) * 1);
    right: calc(var(--h) * 1);
    margin: 0;
    z-index: 1;
  }
  .full,
  .sound {
    min-height: 44px;
    font-size: max(0.875rem, calc(var(--h) * 2));
  }
  .problem {
    font-size: max(1rem, calc(var(--h) * 3));
  }

  /* The header band (§1): petrol with the white dot grid, or the outside organiser's colour. */
  .band {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 1.5);
    min-height: calc(var(--h) * 11);
    box-sizing: border-box;
    padding: calc(var(--h) * 1.5) calc(var(--h) * 3);
    border-radius: var(--radius-banner);
    background-color: var(--band);
    color: var(--color-on-banner);
    margin-bottom: calc(var(--h) * 2);
  }
  .logo {
    height: calc(var(--h) * 6);
    width: auto;
  }
  .logo.small {
    height: calc(var(--h) * 3);
  }
  .their {
    flex: none;
  }
  .divider {
    align-self: stretch;
    width: 2px;
    background: var(--color-on-banner);
    opacity: 0.5;
  }
  .band h2 {
    margin: 0;
    font-size: max(1.25rem, calc(var(--h) * 4.5));
    font-weight: 700;
    color: var(--color-on-banner);
  }
  .right {
    margin-left: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 2);
  }
  .view,
  .clock {
    font-size: max(1rem, calc(var(--h) * 3));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  /* Chips (§1): gold only as chips and shapes with gold-ink text. */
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

  .plan {
    padding: 0;
    list-style: none;
  }
  .card {
    background: var(--color-screen-card);
    border: 2px solid var(--color-screen-edge);
    border-radius: var(--radius-banner);
    padding: calc(var(--h) * 2) calc(var(--h) * 2.5);
  }
  .title,
  .card h3,
  .card h4,
  .awards-head h3 {
    margin: 0 0 calc(var(--h) * 1);
    color: var(--color-screen-text);
    font-size: max(1.125rem, calc(var(--h) * 3.4));
  }

  /* Screen 1: the tables, with the leaderboard beside them. */
  .live {
    display: grid;
    gap: calc(var(--h) * 2);
  }
  .live.with-board {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 28rem), 1fr));
  }
  .projector .live.with-board {
    grid-template-columns: 1.7fr 1fr;
  }
  .tables {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: calc(var(--h) * 2);
    align-content: start;
  }
  .projector .tables {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 32vmin), 1fr));
  }
  .table-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: calc(var(--h) * 1);
  }
  .table-head h3 {
    margin: 0;
  }
  /* The timer is about 18% of the screen's height, but never wider than its card. */
  .card.table {
    container-type: inline-size;
  }
  .timer {
    font-size: min(calc(var(--h) * 18), 30cqi);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    line-height: 1.05;
    margin: calc(var(--h) * 0.5) 0;
  }
  .who {
    margin: calc(var(--h) * 0.6) 0;
    font-size: max(1rem, calc(var(--h) * 4.5));
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .who.later {
    color: var(--color-screen-muted);
    font-size: max(1rem, calc(var(--h) * 3.4));
  }
  .tag {
    display: inline-block;
    min-width: 4.8em;
    margin-right: calc(var(--h) * 1);
    padding: calc(var(--h) * 0.3) calc(var(--h) * 1);
    border-radius: calc(var(--h) * 0.8);
    font-size: max(0.75rem, calc(var(--h) * 2.2));
    font-weight: 800;
    text-align: center;
    text-transform: uppercase;
    vertical-align: middle;
  }
  .tag.now {
    background: var(--color-brand);
    color: var(--color-on-banner);
  }
  .tag.next {
    border: 2px solid var(--color-screen-accent);
    color: var(--color-screen-accent);
  }
  .tag.deck {
    border: 2px solid var(--color-screen-edge);
    color: var(--color-screen-muted);
  }

  /* The leaderboard (§2.1): top three larger, 1st on a lighter row. */
  .board-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: calc(var(--h) * 1);
  }
  .sub {
    color: var(--color-screen-accent);
    font-size: max(0.875rem, calc(var(--h) * 2.2));
    font-weight: 700;
    text-transform: uppercase;
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .board li {
    display: flex;
    align-items: center;
    gap: calc(var(--h) * 1.5);
    padding: calc(var(--h) * 0.8) calc(var(--h) * 1);
    border-radius: calc(var(--h) * 1.2);
    font-size: max(1rem, calc(var(--h) * 2.8));
  }
  .board li.top {
    font-size: max(1.0625rem, calc(var(--h) * 3.4));
    font-weight: 700;
  }
  .board li.first {
    background: var(--color-screen-edge);
  }
  .rank {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.8em;
    height: 1.8em;
    border-radius: 50%;
    border: 2px solid var(--color-screen-edge);
    font-weight: 800;
  }
  .rank.gold,
  .rank.petrol {
    border-color: transparent;
  }
  .name {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .value {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .updated {
    margin: calc(var(--h) * 1.5) 0 0;
    color: var(--color-screen-muted);
    font-size: max(0.875rem, calc(var(--h) * 2.2));
  }
  .dot {
    display: inline-block;
    width: 0.6em;
    height: 0.6em;
    margin-right: 0.3em;
    border-radius: 50%;
    background: var(--color-screen-accent);
  }

  /* Screen 3: the awards as a podium (2 · 1 · 3), 1st in gold, 2nd and 3rd in petrol. */
  .awards-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--h) * 2);
    margin-bottom: calc(var(--h) * 2);
  }
  .awards-head h3 {
    margin: 0;
  }
  .podium {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: end;
    gap: calc(var(--h) * 2);
    margin-bottom: calc(var(--h) * 2);
  }
  .podium li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: calc(var(--h) * 0.8);
    text-align: center;
  }
  .podium-name {
    font-size: max(1rem, calc(var(--h) * 4));
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .step {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    border-radius: var(--radius-banner) var(--radius-banner) 0 0;
    background-color: var(--color-brand);
    color: var(--color-on-banner);
    font-size: max(2rem, calc(var(--h) * 10));
    font-weight: 800;
  }
  .place-1 .step {
    height: calc(var(--h) * 30);
    background-color: var(--color-gold);
    background-image: none;
    color: var(--color-on-gold);
  }
  .place-2 .step {
    height: calc(var(--h) * 22);
  }
  .place-3 .step {
    height: calc(var(--h) * 16);
  }
  /* EV-BS3: the run's progress, the Last run strip and the special awards. */
  .venue {
    font-size: max(1rem, calc(var(--h) * 3));
    font-weight: 600;
  }
  .progress {
    margin-top: calc(var(--h) * 1);
    padding-top: calc(var(--h) * 1);
    border-top: 2px solid var(--color-screen-edge);
  }
  .progress p {
    margin: calc(var(--h) * 0.4) 0;
  }
  .progress-who {
    color: var(--color-screen-muted);
  }
  .item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: calc(var(--h) * 1);
  }
  .item-label {
    flex: 1 1 auto;
  }
  .item-dots {
    color: var(--color-gold);
    letter-spacing: 0.1em;
  }
  /* A card beside the tables (in the next free place), so it stays on the screen. */
  .last-run {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: calc(var(--h) * 1);
    margin: 0;
    font-size: max(1rem, calc(var(--h) * 3.6));
  }
  .last-run .value {
    font-size: max(1.25rem, calc(var(--h) * 6));
    font-weight: 800;
  }
  .special-title {
    margin: calc(var(--h) * 2) 0 calc(var(--h) * 1);
    color: var(--color-screen-text);
    font-size: max(1.125rem, calc(var(--h) * 3.4));
  }
  .special {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: calc(var(--h) * 2);
    margin: 0 0 calc(var(--h) * 2);
    padding: 0;
    list-style: none;
  }
  .award {
    display: flex;
    flex-direction: column;
    gap: calc(var(--h) * 0.6);
    border: 0;
    color: var(--color-on-banner);
    font-size: max(1rem, calc(var(--h) * 3.2));
    overflow-wrap: anywhere;
  }
  .award-0 {
    background: var(--color-banner-schools);
  }
  .award-1 {
    background: var(--color-banner-families);
  }
  .award-2 {
    background: var(--color-brand);
  }
  .award-name {
    font-weight: 600;
  }
  .certs {
    color: var(--color-screen-muted);
    font-size: max(1rem, calc(var(--h) * 2.8));
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .full {
    font-size: 0.6em;
    min-height: 44px;
  }
  /* Projector mode (EV-51): the whole screen, above the site's header and menu, with text sized
     to the screen's height so it reads from the back of a hall (landscape, 16:9 and 4:3). */
  .projector {
    position: fixed;
    inset: 0;
    z-index: 1000;
    overflow: auto;
    background: var(--color-bg);
    color: var(--color-text);
    padding: 2vmin 3vmin;
    font-size: clamp(1.25rem, 4.2vmin, 6rem);
  }
  .projector .controls {
    position: absolute;
    top: 1vmin;
    right: 1vmin;
  }
  .projector .full {
    font-size: 0.35em;
  }
  .projector .tables {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 32vmin), 1fr));
  }
  .projector.one {
    font-size: clamp(1.5rem, 9vmin, 10rem);
  }
</style>
