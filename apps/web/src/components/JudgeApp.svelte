<script lang="ts">
  // Competitions CPT-4 (spec CP-7, CP-8): the judge app. Open it once with a connection; the
  // competition and its teams stay on the phone, and scores are kept until the database has them,
  // so a venue without internet works. The judge picks the team, times the run (or scores the
  // showcase), adds penalties and saves. The database checks every rule again. With an
  // exhibition, judges score its projects here too (EV-SF-b2).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import {
    clock,
    CRITERIA,
    dropScore,
    type JudgeEvent,
    keepEvent,
    keepScore,
    keptEvent,
    loggedScores,
    logScore,
    nextRun,
    parseClock,
    type Rubric,
    rubricPoints,
    type Score,
    type Scoring,
    sendScores,
    timedTotal,
    waitingScores
  } from '../competitions/judging';
  import { newEntryId } from '../competitions/entries';
  import MatchReferee from './MatchReferee.svelte';
  import MissionSheet from './MissionSheet.svelte';
  import { scoreSheet, sheetFor } from '../../../../packages/events/src/scoring';
  import JudgeInterviews from './JudgeInterviews.svelte';
  import ProjectJudging from './ProjectJudging.svelte';
  import RemoteBuildView from './RemoteBuildView.svelte';
  import RoleGate from './RoleGate.svelte';
  import TimingGate from './TimingGate.svelte';

  interface Props {
    labels: Record<string, string>;
    /** The editor link to the timing gate's program (CPT-4e). */
    gate?: string | undefined;
  }
  let { labels, gate }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let id = $state('');
  let event = $state<JudgeEvent | null>(null);
  let problem = $state('');
  let fromPhone = $state(false);
  let team = $state('');
  let run = $state(1);
  // Timer: performance.now() when started; the time so far when stopped.
  let startedAt = $state<number | null>(null);
  let elapsed = $state(0);
  let now = $state(0);
  let typed = $state('');
  let penalties = $state(0);
  let dnf = $state(false);
  let head = $state(false);
  let rubric = $state<Rubric>({ works: 0, design: 0, explain: 0, teamwork: 0 });
  let counts = $state<Record<string, number>>({});
  let log = $state<Score[]>([]);
  let waiting = $state<Score[]>([]);
  let message = $state('');
  let busy = $state(false);

  const shown = $derived(startedAt === null ? elapsed : elapsed + now - startedAt);
  const typedMs = $derived(typed.trim() ? parseClock(typed) : null);
  const runMs = $derived(typed.trim() ? typedMs : shown);
  const teamName = (tid: string) => event?.teams.find((x) => x.id === tid)?.name ?? '';
  const teamCategory = (tid: string) => event?.teams.find((x) => x.id === tid)?.category ?? null;
  const mineWaiting = $derived(waiting.filter((s) => s.competition === id));

  function refresh() {
    log = loggedScores(store(), id);
    waiting = waitingScores(store());
    if (team) run = nextRun(log, team);
  }

  async function send() {
    const s = await client.session().catch(() => null);
    if (!s) {
      message = t('comp_judge_sign_in');
      return;
    }
    busy = true;
    const r = await sendScores(store(), s.accessToken, fetch);
    busy = false;
    refresh();
    if (r.signedOut) message = t('comp_judge_sign_in');
    else if (r.sent > 0) message = `${t('comp_judge_sent')} ${r.sent}`;
  }

  let frame = 0;
  function tick() {
    now = performance.now();
    if (startedAt !== null) frame = requestAnimationFrame(tick);
  }
  function start() {
    typed = '';
    startedAt = performance.now();
    now = startedAt;
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    if (startedAt === null) return;
    elapsed += performance.now() - startedAt;
    startedAt = null;
    cancelAnimationFrame(frame);
  }
  /** A time from the timing gate goes in the time box; the judge can still change it. */
  function fromGate(ms: number) {
    stop();
    typed = clock(ms);
  }
  function reset() {
    stop();
    elapsed = 0;
    typed = '';
    penalties = 0;
    dnf = false;
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!event || !team) return;
    stop();
    const base = {
      id: newEntryId(),
      competition: event.id,
      team,
      run,
      judged_at: new Date().toISOString(),
      ...(head ? { head: true } : {})
    };
    let score: Score;
    if (event.format === 'robot_timed') {
      if (!dnf && (runMs === null || runMs <= 0)) {
        message = t('comp_judge_no_time');
        return;
      }
      score = {
        ...base,
        penalties,
        did_not_finish: dnf,
        ...(dnf ? {} : { time_ms: Math.round(runMs ?? 0) })
      };
    } else if (event.format === 'robot_missions') score = { ...base, counts: { ...counts } };
    else score = { ...base, rubric: { ...rubric } };
    if (!keepScore(store(), score)) {
      message = t('comp_judge_full');
      return;
    }
    logScore(store(), score);
    message = `${t('comp_judge_saved')} ${teamName(team)}, ${t('comp_judge_run')} ${run}`;
    reset();
    rubric = { works: 0, design: 0, explain: 0, teamwork: 0 };
    counts = {};
    refresh();
    void send();
  }

  const missionTotal = (c: Record<string, number>, tid: string) => {
    const sheet = event?.scoring ? sheetFor(event.scoring, teamCategory(tid)) : undefined;
    return sheet ? scoreSheet(sheet, c).total : '—';
  };

  const remove = (s: Score) => {
    dropScore(store(), s.id);
    refresh();
  };

  onMount(() => {
    id = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(id)) {
      problem = t('comp_judge_none');
      return;
    }
    void (async () => {
      try {
        const [row] = await client.rpc<JudgeEvent[]>('judge_competition', { p_id: id });
        if (!row) throw new Error('none');
        if (row.format === 'robot_missions')
          row.scoring = await client
            .rpc<Scoring | null>('competition_scoring', { p_id: id })
            .catch(() => keptEvent(store(), id)?.scoring ?? null);
        event = row;
        keepEvent(store(), row);
      } catch {
        event = keptEvent(store(), id);
        fromPhone = event !== null;
        if (!event) problem = t('comp_judge_not_judge');
      }
      refresh();
      void send();
    })();
    const online = () => void send();
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      cancelAnimationFrame(frame);
    };
  });
</script>

<div class="judge">
  {#if problem}
    <p class="error" role="alert">{problem}</p>
  {:else if !event}
    <p class="muted">{t('comp_loading')}</p>
  {:else}
    <h2>{event.name}</h2>
    {#if event.teams.some((x) => x.inspection !== undefined && x.inspection !== null)}
      <p><a href={`../event/?c=${event.id}`}>{t('comp_event_link')}</a></p>
    {/if}
    {#if fromPhone}<p class="muted">{t('comp_judge_offline')}</p>{/if}
    {#if event.two_judges}<p class="muted">{t('comp_judge_two')}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}

    <JudgeInterviews id={event.id} {labels} />
    <!-- An exhibition's projects, scored with the event's rubric (EV-88, EV-SF-b2). -->
    <ProjectJudging id={event.id} {labels} />

    <RoleGate
      id={event.id}
      roles={event.format === 'robot_match' || event.format === 'robot_missions'
        ? ['referee']
        : event.format === 'robot_timed'
          ? ['judge', 'scorekeeper']
          : ['judge']}
      {labels}
    >
      {#if event.format === 'robot_match'}
        <MatchReferee id={event.id} {labels} />
      {:else}
        <form onsubmit={save}>
          <label for="judge-team">{t('comp_judge_team')}</label>
          <select
            id="judge-team"
            bind:value={team}
            onchange={() => (run = nextRun(log, team))}
            required
          >
            <option value="">{t('comp_choose')}</option>
            {#each event.teams as x (x.id)}
              <option value={x.id}>
                {x.name} ({x.class ?? t('comp_event_walk_in')}{x.members
                  ? `: ${x.members.join(', ')}`
                  : ''}){x.inspection && x.inspection !== 'passed'
                  ? ` · ${t('comp_event_not_inspected')}`
                  : ''}
              </option>
            {/each}
          </select>
          {#if event.format === 'build_remote'}
            <!-- One score per team for a remote build: the latest hand-in (SUB-4d2). -->
            <RemoteBuildView id={event.id} {team} {labels} />
          {:else}
            <label for="judge-run">{t('comp_judge_run')}</label>
            <input id="judge-run" type="number" min="1" max="10" bind:value={run} />
          {/if}

          {#if event.format === 'robot_timed'}
            <p class="time" aria-live="off">{clock(shown)}</p>
            <div class="timer">
              {#if startedAt === null}
                <button type="button" class="big" onclick={start}>{t('comp_judge_start')}</button>
              {:else}
                <button type="button" class="big" onclick={stop}>{t('comp_judge_stop')}</button>
              {/if}
              <button type="button" onclick={reset}>{t('comp_judge_reset')}</button>
            </div>
            <TimingGate {labels} program={gate} ontime={fromGate} />
            <label for="judge-typed">{t('comp_judge_typed')}</label>
            <input id="judge-typed" bind:value={typed} inputmode="decimal" autocomplete="off" />
            {#if typed.trim() && typedMs === null}<p class="error">
                {t('comp_judge_bad_time')}
              </p>{/if}
            <p>
              {t('comp_judge_penalties')}:
              <button
                type="button"
                aria-label={t('comp_judge_penalty_less')}
                onclick={() => (penalties = Math.max(0, penalties - 1))}
              >
                −
              </button>
              <strong>{penalties}</strong>
              <button
                type="button"
                aria-label={t('comp_judge_penalty_more')}
                onclick={() => (penalties = Math.min(50, penalties + 1))}
              >
                +
              </button>
            </p>
            <label class="check">
              <input type="checkbox" bind:checked={dnf} />
              {t('comp_judge_dnf')}
            </label>
            {#if !dnf && runMs !== null}
              <p>{t('comp_judge_total')} <strong>{clock(timedTotal(runMs, penalties))}</strong></p>
            {/if}
          {:else if event.format === 'robot_missions'}
            {#if event.scoring}
              <MissionSheet
                competition={event.id}
                scoring={event.scoring}
                round={run}
                category={teamCategory(team)}
                bind:counts
                {labels}
              />
            {:else}
              <p class="error" role="alert">{t('comp_mission_no_sheet')}</p>
            {/if}
          {:else}
            {#each CRITERIA as k (k)}
              <fieldset>
                <legend>{t(`comp_judge_${k}`)}</legend>
                <div class="points">
                  {#each [0, 1, 2, 3, 4, 5] as p (p)}
                    <label>
                      <input type="radio" name={`rubric-${k}`} value={p} bind:group={rubric[k]} />
                      {p}
                    </label>
                  {/each}
                </div>
              </fieldset>
            {/each}
            <p>{t('comp_judge_total')} <strong>{rubricPoints(rubric)} / 20</strong></p>
          {/if}

          {#if event.head}
            <label class="check">
              <input type="checkbox" bind:checked={head} />
              {t('comp_judge_head')}
            </label>
          {/if}
          <button
            type="submit"
            class="big"
            disabled={!team || (event.format === 'robot_missions' && !event.scoring)}
          >
            {t('comp_judge_save')}
          </button>
        </form>

        <h3>{t('comp_judge_waiting')}: {mineWaiting.length}</h3>
        {#if mineWaiting.length > 0}
          <button type="button" disabled={busy} onclick={() => void send()}>
            {t('comp_judge_send')}
          </button>
          <ul role="list">
            {#each mineWaiting.filter((s) => s.problem) as s (s.id)}
              <li class="error">
                {teamName(s.team)}, {t('comp_judge_run')}
                {s.run}: {s.problem}
                <button type="button" onclick={() => remove(s)}>{t('comp_team_remove')}</button>
              </li>
            {/each}
          </ul>
        {/if}

        <h3>{t('comp_judge_log')}</h3>
        <ol role="list" class="log">
          {#each [...log].reverse() as s (s.id)}
            <li>
              {teamName(s.team)} · {t('comp_judge_run')}
              {s.run} ·
              {#if s.rubric}{rubricPoints(s.rubric)} / 20
              {:else if s.counts}{missionTotal(s.counts, s.team)}
              {:else if s.did_not_finish}{t('comp_board_not_finished')}
              {:else}{clock(timedTotal(s.time_ms ?? 0, s.penalties ?? 0))}{/if}
              {#if waiting.some((w) => w.id === s.id)}· {t('comp_judge_not_sent')}{/if}
            </li>
          {/each}
        </ol>
      {/if}
    </RoleGate>
  {/if}
</div>

<style>
  form {
    display: grid;
    gap: var(--space-2);
    max-width: 28rem;
  }
  input:not([type='checkbox']):not([type='radio']),
  select {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
  .big {
    font-size: 1.25rem;
    min-height: 64px;
  }
  .time {
    font-size: 3rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
    margin: 0;
  }
  .timer {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: var(--space-2);
  }
  .check,
  .points label {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .points {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  .log {
    padding-left: 1.2rem;
  }
</style>
