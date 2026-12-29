<script lang="ts">
  // Event builder EV-71 (EV-FO): follow this event remotely, /competitions/follow/?c=<id>. A
  // phone-first page in the CI (light and dark, from the site's tokens) for families and fans who
  // are not at the venue: what runs now and next with the timers, the programme, the leaderboard,
  // the knockout and, once confirmed, the results; the organiser's stream link, marked as leaving
  // our site. The news is the big screen's own (screen-data.ts), so visibility and the
  // leaderboard setting are kept. Text only: asked for every 30 seconds while the page is shown,
  // and the last news is kept on this device with "as at <time>" when the connection drops.
  // No chat, comments or video from us; nicknames only. The organiser's short text announcements
  // show at the top (EV-FO-b1), and the organiser posts and removes them here; each opening of the
  // page is counted once per tab, signed out (anonymous follower counts). *Follow a team*
  // (EV-FO-b2): a signed-in adult picks teams by nickname, and their news goes to the inbox.
  // When the organiser asks for a Follow ticket (EV-FO-b3c), the page offers the event's Follow
  // tickets instead until the signed-in adult holds one. Read aloud (EV-96, EV-VA-c): the event,
  // now and next at each table and the latest announcement, with the news's own nicknames (a
  // name waiting for its check is never sent).
  import { onDestroy, onMount } from 'svelte';
  import Bracket from './Bracket.svelte';
  import GuideSpeak from './GuideSpeak.svelte';
  import MyEventPin from './MyEventPin.svelte';
  import { readWords, sentences, type EventVoice } from '../competitions/read-aloud';
  import { idFrom } from '../competitions/my-event';
  import BuyTickets from './BuyTickets.svelte';
  import type { Bracket as BracketData } from '../competitions/bracket';
  import { type BoardRow, bracketKey, byBracket, shownName } from '../competitions/board';
  import { type Display, mmss, type Slot, venueTime } from '../competitions/eventday';
  import { whoEnters } from '../competitions/entrant';
  import { clock, type NowNextSession } from '../competitions/programme';
  import { asker, boardValue, loadScreen, podium } from '../competitions/screen-data';
  import { AccountError, browserClient } from '../account/client';
  import {
    ANNOUNCEMENT_MAX,
    announcementProblem,
    countFollow,
    FOLLOW_POLL_SECONDS,
    type FollowInfo,
    followId,
    followParts,
    needsFollowTicket,
    streamShown
  } from '../competitions/follow';
  import { type FollowTeam, TEAM_FOLLOWS_MAX, teamLabel } from '../competitions/follow-team';

  interface Props {
    labels: Record<string, string>;
    voice?: EventVoice | null;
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

  let id = $state<string | null>(null);
  // EV-ME-a: a learner watching from My event keeps their own slot pinned at the top (EV-80).
  let pin = $state<string | null>(null);
  let info = $state<FollowInfo | null>(null);
  let display = $state<Display | null>(null);
  let rows = $state<BoardRow[]>([]);
  let bracket = $state<BracketData | null>(null);
  let programme = $state<NowNextSession[] | null>(null);
  let now = $state(Date.now());
  let newsAt = $state(0);
  let stale = $state(false);
  let problem = $state('');
  let loaded = $state(false);
  let draft = $state('');
  let posting = $state(false);
  let postMessage = $state('');

  // Follow a team: asked once when the page opens and after each change, not with every refresh.
  let teams = $state<FollowTeam[] | null>(null);
  let adult = $state(false);
  let teamBusy = $state(false);
  let teamMessage = $state('');
  const followed = $derived((teams ?? []).filter((x) => x.following).length);

  async function loadTeams() {
    const who = await whoEnters().catch(() => null);
    adult = who?.owner === 'adult';
    if (!adult || !id || needsFollowTicket(info)) return;
    try {
      teams = await browserClient().rpc<FollowTeam[] | null>('event_follow_teams', { p_comp: id });
    } catch {
      // Offline: the last list stays.
    }
  }

  async function toggleTeam(x: FollowTeam) {
    teamBusy = true;
    teamMessage = '';
    try {
      await browserClient().rpc('follow_event_team', {
        p_comp: id,
        p_team: x.id,
        p_follow: !x.following
      });
      await loadTeams();
    } catch (err) {
      teamMessage = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      teamBusy = false;
    }
  }

  const parts = $derived(followParts({ display, rows, bracket, programme }, now));
  const groups = $derived(byBracket(rows));

  const slotText = (s: Slot | null) =>
    !s
      ? '–'
      : s.kind === 'break'
        ? t('comp_event_break')
        : `${s.team ?? t('comp_board_team')} (${t('comp_judge_run')} ${s.run})`;
  const spoken = $derived(
    sentences([
      info?.name ?? display?.name,
      ...parts.tables.map(
        (x) =>
          `${t('comp_event_table')} ${x.arena}: ${t('comp_screen_now')} ${slotText(x.now)}, ${t('comp_screen_next')} ${slotText(x.next)}`
      ),
      info?.announcements?.[0]?.body
    ])
  );

  async function loadInfo(token: string | undefined) {
    const res = await fetch('/db/rest/v1/rpc/event_follow', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ p_comp: id })
    });
    if (!res.ok) throw new Error(res.statusText);
    return (await res.json()) as FollowInfo | null;
  }

  async function refresh() {
    if (!id) return;
    const who = await whoEnters().catch(() => null);
    // Asked every time, for the organiser's latest announcements; offline, the last stays.
    let fresh: FollowInfo | null | undefined;
    try {
      fresh = await loadInfo(who?.token);
    } catch {
      fresh = undefined;
    }
    if (fresh !== undefined) info = fresh;
    if (info === null && (fresh === null || navigator.onLine)) {
      problem = t('comp_board_refused');
      loaded = true;
      return;
    }
    if ((info && !info.on) || needsFollowTicket(info)) {
      loaded = true;
      return;
    }
    const s = await loadScreen(id, asker(id, who?.token), store());
    loaded = true;
    if (s.kind === 'refused') {
      problem = t('comp_board_refused');
      return;
    }
    if (s.kind === 'offline') {
      problem = t('comp_event_offline');
      stale = true;
      return;
    }
    problem = '';
    ({ display, rows, bracket, programme } = s.news);
    newsAt = s.at;
    stale = s.kind === 'stale';
  }

  async function post(e: SubmitEvent) {
    e.preventDefault();
    const why = announcementProblem(draft);
    if (why) {
      postMessage = t(`comp_follow_news_${why}`);
      return;
    }
    posting = true;
    postMessage = '';
    try {
      await browserClient().rpc('post_event_announcement', { p_comp: id, p_body: draft });
      draft = '';
      postMessage = t('comp_follow_news_posted');
      await refresh();
    } catch (err) {
      postMessage = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      posting = false;
    }
  }

  async function remove(annId: string) {
    posting = true;
    postMessage = '';
    try {
      await browserClient().rpc('delete_event_announcement', { p_comp: id, p_id: annId });
      postMessage = t('comp_follow_news_removed');
      await refresh();
    } catch (err) {
      postMessage = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      posting = false;
    }
  }

  let ticker: ReturnType<typeof setInterval> | undefined;
  let poller: ReturnType<typeof setInterval> | undefined;
  const onShow = () => {
    if (document.visibilityState === 'visible') void refresh();
  };
  onMount(() => {
    id = followId(location.search);
    pin = idFrom(location.search, 'pin');
    if (!id) {
      problem = t('comp_follow_no_event');
      loaded = true;
      return;
    }
    void refresh();
    void loadTeams();
    void countFollow(id);
    ticker = setInterval(() => (now = Date.now()), 1000);
    // Only while the page is shown, to keep the data low.
    poller = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, FOLLOW_POLL_SECONDS * 1000);
    document.addEventListener('visibilitychange', onShow);
  });
  onDestroy(() => {
    clearInterval(ticker);
    clearInterval(poller);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow);
  });
</script>

<div class="follow" data-testid="follow">
  {#if pin}<MyEventPin {labels} {pin} />{/if}
  {#if !loaded}<p>{t('comp_loading')}</p>{/if}
  {#if problem}<p role="alert" class="problem">{problem}</p>{/if}
  {#if info && !info.on}
    <p class="card" data-testid="follow-off">{t('comp_follow_off')}</p>
  {:else if info && id && needsFollowTicket(info)}
    <h2>{info.name}</h2>
    <section class="card" aria-labelledby="follow-ticket" data-testid="follow-ticket">
      <h3 id="follow-ticket">{t('comp_follow_ticket_title')}</h3>
      <p>{t('comp_follow_ticket_about')}</p>
      {#if !adult}
        <p>
          {t('comp_follow_ticket_sign_in')}
          <a href="/account/">{t('comp_follow_team_sign_in_link')}</a>
        </p>
      {/if}
      <BuyTickets {id} {labels} followOnly />
    </section>
  {:else if info || display}
    <h2>{info?.name ?? display?.name}</h2>
    {#if display?.venue}<p class="muted">{display.venue}</p>{/if}
    <p class="status" role="status" data-testid="follow-status">
      {#if stale}
        <span class="chip gold">
          {fill('comp_follow_as_at', { time: venueTime(new Date(newsAt).toISOString()) })}
        </span>
      {:else if newsAt}
        <span class="dot" aria-hidden="true"></span>
        {fill('comp_follow_updated', { time: venueTime(new Date(newsAt).toISOString()) })}
      {/if}
    </p>

    {#if info?.on !== false}<GuideSpeak text={spoken} {voice} words={readWords(t)} />{/if}

    {#if streamShown(info?.stream_url)}
      <p class="card" data-testid="follow-stream">
        <a href={info?.stream_url} rel="noopener noreferrer external">{t('comp_prog_watch')}</a>
        <span class="muted">{t('comp_follow_stream_note')}</span>
      </p>
    {/if}

    {#if info?.announcements?.length}
      <section aria-labelledby="follow-news" data-testid="follow-news">
        <h3 id="follow-news">{t('comp_follow_news')}</h3>
        <ul class="list">
          {#each info.announcements as a (a.id)}
            <li class="card news">
              <p><span class="muted">{venueTime(a.at)}</span> {a.body}</p>
              {#if info.can_post}
                <button
                  type="button"
                  class="secondary"
                  disabled={posting}
                  onclick={() => void remove(a.id)}
                >
                  {t('comp_follow_news_remove')}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if info?.can_post}
      <form class="card post" onsubmit={post} data-testid="follow-post">
        <label for="follow-draft">{t('comp_follow_news_label')}</label>
        <p class="muted">{t('comp_follow_news_about')}</p>
        <textarea id="follow-draft" bind:value={draft} maxlength={ANNOUNCEMENT_MAX} rows="3"
        ></textarea>
        <p class="muted" aria-live="polite">{draft.length} / {ANNOUNCEMENT_MAX}</p>
        <button type="submit" disabled={posting}>{t('comp_follow_news_post')}</button>
        {#if postMessage}<p role="status">{postMessage}</p>{/if}
      </form>
    {/if}

    {#if info?.on}
      <section aria-labelledby="follow-team" class="card teams" data-testid="follow-team">
        <h3 id="follow-team">{t('comp_follow_team_title')}</h3>
        <p class="muted">{t('comp_follow_team_about')}</p>
        {#if !adult}
          <p>
            {t('comp_follow_team_sign_in')}
            <a href="/account/">{t('comp_follow_team_sign_in_link')}</a>
          </p>
        {:else if teams && teams.length === 0}
          <p class="muted">{t('comp_follow_team_none')}</p>
        {:else if teams}
          <p class="muted">
            {fill('comp_follow_team_count', { n: followed, max: TEAM_FOLLOWS_MAX })}
          </p>
          <ul class="list">
            {#each teams as x (x.id)}
              <li class="team">
                <span>
                  {teamLabel(x, t)}
                  {#if x.name && x.school}<span class="muted"> · {x.school}</span>{/if}
                </span>
                <button
                  type="button"
                  class={x.following ? 'secondary' : ''}
                  aria-pressed={x.following}
                  disabled={teamBusy}
                  onclick={() => void toggleTeam(x)}
                >
                  {x.following ? t('comp_follow_team_unfollow') : t('comp_follow_team_follow')}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if teamMessage}<p role="status">{teamMessage}</p>{/if}
      </section>
    {/if}

    {#if parts.empty && newsAt}
      <p class="muted" data-testid="follow-empty">{t('comp_follow_nothing_yet')}</p>
    {/if}

    {#if parts.tables.length}
      <section aria-labelledby="follow-now">
        <h3 id="follow-now">{t('comp_follow_now_next')}</h3>
        <ul class="list" data-testid="follow-tables">
          {#each parts.tables as x (x.arena)}
            <li class="card">
              <p class="head">
                <strong>{t('comp_event_table')} {x.arena}</strong>
                <span class="timer" aria-label={t('comp_follow_time_left')}>
                  {mmss(x.secondsLeft)}
                </span>
              </p>
              <p><span class="tag">{t('comp_screen_now')}</span> {slotText(x.now)}</p>
              <p><span class="tag next">{t('comp_screen_next')}</span> {slotText(x.next)}</p>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if parts.sessions.now.length + parts.sessions.next.length}
      <section aria-labelledby="follow-prog">
        <h3 id="follow-prog">{t('comp_screen_programme')}</h3>
        {#each [{ key: 'comp_screen_prog_now', list: parts.sessions.now }, { key: 'comp_screen_prog_next', list: parts.sessions.next }] as part (part.key)}
          {#if part.list.length}
            <h4>{t(part.key)}</h4>
            <ul class="list">
              {#each part.list as s (s.id)}
                <li>
                  {clock(s.starts_at)}–{clock(s.ends_at)} · {s.title}{s.room ? ` · ${s.room}` : ''}
                </li>
              {/each}
            </ul>
          {/if}
        {/each}
      </section>
    {/if}

    {#if parts.results}
      <section aria-labelledby="follow-results" data-testid="follow-results">
        <h3 id="follow-results">{t('comp_screen_final_results')}</h3>
        {#each groups as g (g.bracket)}
          {#if groups.length > 1}<h4>{t(bracketKey(g.bracket))}</h4>{/if}
          <ol class="list">
            {#each [...podium(g.rows)].sort((a, b) => a.place - b.place) as r (r.place)}
              <li>
                <strong>{t(`comp_cert_${['', 'first', 'second', 'third'][r.place]}`)}</strong>:
                {shownName(r, t)} · {boardValue(r, t)}
              </li>
            {/each}
          </ol>
        {/each}
        {#if display?.special_awards?.length}
          <h4>{t('comp_screen_special_awards')}</h4>
          <ul class="list">
            {#each display.special_awards as a (`${a.kind}-${a.name ?? ''}`)}
              <li>{a.name ?? t(`comp_award_${a.kind}`)}: <strong>{a.team}</strong></li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}

    {#if parts.board}
      <section aria-labelledby="follow-board" data-testid="follow-board">
        <h3 id="follow-board">{t('comp_board_title')}</h3>
        {#each groups as g (g.bracket)}
          {#if groups.length > 1}<h4>{t(bracketKey(g.bracket))}</h4>{/if}
          <ol class="board">
            {#each g.rows.slice(0, 20) as r (`${r.place}-${shownName(r, t)}`)}
              <li>
                <span class="rank">{r.place}</span>
                <span class="name">{shownName(r, t)}</span>
                <span class="value">{boardValue(r, t)}</span>
              </li>
            {/each}
          </ol>
        {/each}
      </section>
    {/if}

    {#if parts.bracket && bracket}
      <section aria-labelledby="follow-bracket">
        <h3 id="follow-bracket">{t('comp_match_knockout')}</h3>
        <Bracket {bracket} {labels} />
      </section>
    {/if}
  {/if}
</div>

<style>
  .follow {
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }
  h2,
  h3,
  h4 {
    margin: 0;
  }
  .muted {
    color: var(--color-muted);
  }
  .problem {
    color: var(--color-error);
  }
  .status {
    margin: 0;
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .dot {
    inline-size: 0.6rem;
    block-size: 0.6rem;
    border-radius: 50%;
    background: var(--color-accent);
  }
  .chip {
    border-radius: 999px;
    padding: 0.1rem 0.6rem;
  }
  .gold {
    background: var(--color-gold);
    color: var(--color-on-gold);
  }
  .card {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    padding: var(--space-2) var(--space-3);
    margin: 0;
  }
  .list {
    list-style: none;
    padding: 0;
    margin: var(--space-2) 0 0;
    display: grid;
    gap: var(--space-2);
  }
  .list p {
    margin: 0;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .timer {
    font-size: 1.5rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .tag {
    display: inline-block;
    min-inline-size: 3rem;
    font-weight: 700;
    color: var(--color-link); /* AA on the light petrol-grey page */
  }
  .board {
    list-style: none;
    padding: 0;
    margin: var(--space-2) 0 0;
  }
  .board li {
    display: grid;
    grid-template-columns: 2rem 1fr auto;
    gap: var(--space-2);
    padding: var(--space-1) 0;
    border-block-end: 1px solid var(--color-border);
  }
  .news {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
  .teams {
    display: grid;
    gap: var(--space-1);
  }
  .teams p {
    margin: 0;
  }
  .team {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
  .post {
    display: grid;
    gap: var(--space-1);
  }
  .post p {
    margin: 0;
  }
  textarea {
    font: inherit;
    padding: 0.6rem;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
  }
  .rank {
    font-weight: 700;
  }
  .value {
    font-variant-numeric: tabular-nums;
  }
</style>
