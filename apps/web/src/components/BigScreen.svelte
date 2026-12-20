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
  import { onDestroy, onMount } from 'svelte';
  import EventBrand from './EventBrand.svelte';
  import { type Branding, loadBranding, shows } from '../competitions/branding';
  import type { Bracket as BracketData } from '../competitions/bracket';
  import { whoEnters } from '../competitions/entrant';
  import Bracket from './Bracket.svelte';
  import { type BoardRow, bracketKey, byBracket, runText, shownName } from '../competitions/board';
  import {
    arenas,
    DISPLAY_STORE,
    type Display,
    keep,
    kept,
    mmss,
    type Slot,
    tableNow,
    venueTime
  } from '../competitions/eventday';
  import { callout, type ScreenVoice } from '../competitions/callouts';
  import { browserSpeaker, type Speaker } from '../junior/one-voice';
  import { clipSpeaker } from '../voice/clip-speaker';
  import { canPlayOpus } from '../voice/opus';
  import { keepAwake, wantsProjector, withProjector } from '../competitions/projector';
  import { clock, nowAndNext, type NowNextSession } from '../competitions/programme';

  interface Props {
    labels: Record<string, string>;
    voice?: ScreenVoice | null;
  }
  let { labels, voice = null }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let id = $state('');
  let branding = $state<Branding | null>(null);
  let table = $state<number | null>(null);
  let display = $state<Display | null>(null);
  let rows = $state<BoardRow[]>([]);
  // Match play (CPT-4c): the bracket is a view of its own.
  let bracket = $state<BracketData | null>(null);
  // EV-k2b: today's programme sessions still to finish (null without a programme).
  let programme = $state<NowNextSession[] | null>(null);
  const sessions = $derived(nowAndNext(programme ?? [], now));
  let now = $state(Date.now());
  let view = $state(0);
  let stale = $state(false);
  let problem = $state('');
  let projector = $state(false);
  // In the browser's own full-screen view (not every browser or TV has one).
  let browserFull = $state(false);
  let root = $state<HTMLElement | undefined>();
  const canFill = () => typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const VIEWS = ['deck', 'programme', 'board', 'bracket', 'schedule', 'awards'] as const;
  const views = $derived(
    VIEWS.filter((v) =>
      v === 'awards'
        ? display?.confirmed && rows.length > 0
        : v === 'bracket'
          ? bracket !== null
          : v === 'programme'
            ? sessions.now.length + sessions.next.length > 0
            : v !== 'board' || rows.length > 0
    )
  );
  const current = $derived(
    table !== null ? 'deck' : (views[view % Math.max(1, views.length)] ?? 'deck')
  );

  async function ask<T>(fn: string, token: string | undefined): Promise<T> {
    const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ p_id: id })
    });
    if (res.status === 401 || res.status === 403) throw new Error('refused');
    if (!res.ok) throw new Error(res.statusText);
    return (await res.json()) as T;
  }
  async function refresh() {
    const who = await whoEnters();
    if (branding === null)
      void loadBranding(
        () => ask<Branding | null>('competition_branding_of', who?.token),
        store(),
        id
      ).then((b) => (branding = b));
    try {
      const [d, b, k, n] = await Promise.all([
        ask<Display | null>('competition_display', who?.token),
        ask<BoardRow[]>('competition_leaderboard', who?.token),
        ask<BracketData | null>('competition_bracket', who?.token).catch(() => null),
        ask<NowNextSession[] | null>('event_now_next', who?.token).catch(() => null)
      ]);
      programme = n;
      display = d;
      rows = b;
      bracket = k;
      stale = false;
      problem = d ? '' : t('comp_screen_no_event_day');
      if (d) keep(store(), DISPLAY_STORE, id, { display: d, rows: b, bracket: k });
    } catch (err) {
      if (err instanceof Error && err.message === 'refused') {
        problem = t('comp_board_refused');
        return;
      }
      const old = kept<{ display: Display; rows: BoardRow[]; bracket?: BracketData | null }>(
        store(),
        DISPLAY_STORE,
        id
      );
      if (old) {
        display = old.value.display;
        rows = old.value.rows;
        bracket = old.value.bracket ?? null;
      } else problem = t('comp_event_offline');
      stale = true;
    }
  }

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
  function toggleSound() {
    sound = !sound;
    if (sound && voice)
      speaker ??= clipSpeaker(browserSpeaker(voice.lang), voice.phrases, canPlayOpus());
    if (!sound) speaker?.cancel();
  }
  function tick() {
    now = Date.now();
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
    id = q.get('c') ?? '';
    const n = Number(q.get('table'));
    table = Number.isInteger(n) && n > 0 ? n : null;
    if (!id) {
      problem = t('comp_event_which');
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
  {#if problem}<p role="alert">{problem}</p>{/if}
  {#if display}
    <header>
      {#if shows(branding, 'big_screen')}<EventBrand {branding} {labels} big />{/if}
      <h2>{display.name}</h2>
      {#if stale}<p class="stale">{t('comp_screen_stale')}</p>{/if}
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
      <div class="tables">
        {#each table !== null ? [table] : arenas(display.slots) as arena (arena)}
          {@const s = tableNow(display.slots, arena, display.cycle_seconds, now)}
          <section aria-label={`${t('comp_event_table')} ${arena}`}>
            <h3>{t('comp_event_table')} {arena}</h3>
            <p class="timer" aria-live="off">{mmss(s.secondsLeft)}</p>
            <p><span class="tag">{t('comp_screen_now')}</span> {slotText(s.now)}</p>
            <p><span class="tag">{t('comp_screen_next')}</span> {slotText(s.next)}</p>
            <p><span class="tag">{t('comp_screen_on_deck')}</span> {slotText(s.onDeck)}</p>
          </section>
        {/each}
        {#if display.slots.length === 0}<p>{t('comp_screen_no_schedule')}</p>{/if}
      </div>
    {:else if current === 'programme'}
      <h3>{t('comp_screen_programme')}</h3>
      <div class="tables" data-testid="screen-programme">
        {#each [{ key: 'comp_screen_prog_now', list: sessions.now }, { key: 'comp_screen_prog_next', list: sessions.next }] as part (part.key)}
          {#if part.list.length}
            <section aria-label={t(part.key)}>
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
    {:else if current === 'board'}
      <h3>{t('comp_board_title')}</h3>
      {#each byBracket(rows) as g (g.bracket)}
        <h4>{t(bracketKey(g.bracket))}</h4>
        <ol>
          {#each g.rows.slice(0, 8) as r (r.place)}
            <li>{r.place}. {shownName(r, t)} · {runText(r, t)}</li>
          {/each}
        </ol>
      {/each}
    {:else if current === 'bracket' && bracket}
      <h3>{t('comp_match_bracket')}</h3>
      <Bracket {bracket} {labels} big />
    {:else if current === 'schedule'}
      <h3>{t('comp_screen_schedule')}</h3>
      <div class="tables">
        {#each arenas(display.slots) as arena (arena)}
          <section>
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
      <h3>{t('comp_screen_awards')}</h3>
      {#each byBracket(rows) as g (g.bracket)}
        <h4>{t(bracketKey(g.bracket))}</h4>
        <ol class="awards">
          {#each g.rows.filter((r) => r.place <= 3) as r (r.place)}
            <li>
              {t(`comp_cert_${['', 'first', 'second', 'third'][r.place]}`)}: {shownName(r, t)}
            </li>
          {/each}
        </ol>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .screen {
    font-size: clamp(1rem, 2.4vw, 2.2rem);
    line-height: 1.3;
  }
  .screen h2 {
    font-size: 1.6em;
    margin: 0;
  }
  .tables {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-4);
  }
  section {
    border: 2px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-4);
  }
  .timer {
    font-size: 2.6em;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    margin: 0;
  }
  .tag {
    display: inline-block;
    min-width: 5.5em;
    font-weight: 700;
  }
  .one {
    font-size: clamp(1.25rem, 6vw, 3rem);
  }
  .stale {
    font-size: 0.7em;
  }
  .sound {
    font-size: 0.6em;
    min-height: 44px;
  }
  ol {
    padding-left: 0;
    list-style: none;
  }
  .awards {
    font-size: 1.3em;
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
