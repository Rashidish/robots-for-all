<script lang="ts">
  // Competitions CPT-4c (spec CP-21): the referee's screen in the judge app for match play. Open
  // it once with a connection; the bracket stays on the phone and each result is kept until the
  // database has it, so a venue without internet works. The referee picks the match, enters the
  // score, penalties and any disqualification (with a reason), and saves; the database checks
  // every rule again and moves the winner on.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    type Bracket,
    dropResult,
    keepBracket,
    keepResult,
    keptBracket,
    type Match,
    type MatchResult,
    readyMatches,
    resultProblem,
    scoreLine,
    sendResults,
    waitingResults
  } from '../competitions/bracket';

  interface Props {
    id: string;
    labels: Record<string, string>;
  }
  let { id, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  let bracket = $state<Bracket | null>(null);
  let fromPhone = $state(false);
  let matchId = $state('');
  let scoreA = $state(0);
  let scoreB = $state(0);
  let penA = $state(0);
  let penB = $state(0);
  let winner = $state<'a' | 'b' | 'draw'>('draw');
  let dq = $state<'' | 'a' | 'b'>('');
  let dqReason = $state('');
  let waiting = $state<MatchResult[]>([]);
  let message = $state('');
  let busy = $state(false);

  const ready = $derived(bracket ? readyMatches(bracket) : []);
  const match = $derived(ready.find((m) => m.id === matchId) ?? null);
  const mine = $derived(waiting.filter((r) => r.competition === id));
  const label = (m: Match) =>
    `${m.a ?? t('comp_board_team')} – ${m.b ?? t('comp_board_team')}${m.result ? ` (${scoreLine(m)})` : ''}`;
  const nameOf = (match: string) => {
    const m = bracket?.matches.find((x) => x.id === match);
    return m ? label(m) : '';
  };

  // The result follows the score unless a team is disqualified or a knockout is level.
  $effect(() => {
    if (dq) winner = dq === 'a' ? 'b' : 'a';
    else if (scoreA !== scoreB) winner = scoreA > scoreB ? 'a' : 'b';
    else if (match && match.stage === 'group') winner = 'draw';
  });

  async function load() {
    try {
      const b = await client.rpc<Bracket | null>('competition_bracket', { p_id: id });
      if (b) {
        bracket = b;
        keepBracket(store(), id, b);
        fromPhone = false;
      }
    } catch {
      bracket = keptBracket(store(), id);
      fromPhone = bracket !== null;
      if (!bracket) message = t('comp_judge_not_judge');
    }
    waiting = waitingResults(store());
  }

  async function send() {
    busy = true;
    const n = await sendResults(
      store(),
      async (r) => {
        await client.rpc('save_match_results', { p_results: [r] });
      },
      (err) =>
        err instanceof AccountError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 401 &&
        err.status !== 429
          ? err.message || t('comp_error')
          : null
    );
    busy = false;
    if (n > 0) {
      message = `${t('comp_judge_sent')} ${n}`;
      await load();
    } else waiting = waitingResults(store());
  }

  function pick(m: Match | null) {
    scoreA = m?.score_a ?? 0;
    scoreB = m?.score_b ?? 0;
    penA = m?.penalties_a ?? 0;
    penB = m?.penalties_b ?? 0;
    dq = m?.dq ?? '';
    dqReason = '';
    winner = m?.result === 'a' || m?.result === 'b' ? m.result : 'draw';
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!match) return;
    const r: MatchResult = {
      match: match.id,
      competition: id,
      score_a: scoreA,
      score_b: scoreB,
      penalties_a: penA,
      penalties_b: penB,
      result: winner,
      dq: dq || null,
      dq_reason: dq ? dqReason.trim() : null,
      scored_at: new Date().toISOString()
    };
    const why = resultProblem(r, match.stage);
    if (why) {
      message = t(why);
      return;
    }
    if (!keepResult(store(), r)) {
      message = t('comp_judge_full');
      return;
    }
    message = `${t('comp_judge_saved')} ${label(match)}`;
    matchId = '';
    waiting = waitingResults(store());
    void send();
  }

  const remove = (r: MatchResult) => {
    dropResult(store(), r.match);
    waiting = waitingResults(store());
  };

  onMount(() => {
    void load().then(send);
    const online = () => void send();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

<div class="referee">
  <h3>{t('comp_match_referee')}</h3>
  {#if fromPhone}<p class="muted">{t('comp_judge_offline')}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if bracket && ready.length === 0}<p class="muted">{t('comp_match_none_ready')}</p>{/if}
  {#if bracket && ready.length > 0}
    <form onsubmit={save}>
      <label for="ref-match">{t('comp_match_which')}</label>
      <select
        id="ref-match"
        bind:value={matchId}
        onchange={() => pick(ready.find((m) => m.id === matchId) ?? null)}
        required
      >
        <option value="">{t('comp_choose')}</option>
        {#each ready as m (m.id)}
          <option value={m.id}>{label(m)}</option>
        {/each}
      </select>
      {#if match}
        <div class="sides">
          {#each [{ side: 'a', name: match.a } as const, { side: 'b', name: match.b } as const] as x (x.side)}
            <fieldset>
              <legend>{x.name ?? t('comp_board_team')}</legend>
              <label>
                {t('comp_match_score')}
                {#if x.side === 'a'}
                  <input type="number" min="0" max="999" bind:value={scoreA} />
                {:else}
                  <input type="number" min="0" max="999" bind:value={scoreB} />
                {/if}
              </label>
              <label>
                {t('comp_judge_penalties')}
                {#if x.side === 'a'}
                  <input type="number" min="0" max="50" bind:value={penA} />
                {:else}
                  <input type="number" min="0" max="50" bind:value={penB} />
                {/if}
              </label>
            </fieldset>
          {/each}
        </div>
        <label for="ref-dq">{t('comp_match_dq')}</label>
        <select id="ref-dq" bind:value={dq}>
          <option value="">{t('comp_match_dq_none')}</option>
          <option value="a">{match.a ?? t('comp_board_team')}</option>
          <option value="b">{match.b ?? t('comp_board_team')}</option>
        </select>
        {#if dq}
          <label for="ref-dq-reason">{t('comp_match_dq_why')}</label>
          <input id="ref-dq-reason" bind:value={dqReason} maxlength="300" required />
        {/if}
        <fieldset>
          <legend>{t('comp_match_result')}</legend>
          <label class="check">
            <input type="radio" bind:group={winner} value="a" disabled={dq === 'a'} />
            {match.a ?? t('comp_board_team')}
          </label>
          <label class="check">
            <input type="radio" bind:group={winner} value="b" disabled={dq === 'b'} />
            {match.b ?? t('comp_board_team')}
          </label>
          {#if match.stage === 'group'}
            <label class="check">
              <input type="radio" bind:group={winner} value="draw" disabled={dq !== ''} />
              {t('comp_match_draw')}
            </label>
          {/if}
        </fieldset>
        <button type="submit" class="big">{t('comp_judge_save')}</button>
      {/if}
    </form>
  {/if}

  <h3>{t('comp_judge_waiting')}: {mine.length}</h3>
  {#if mine.length > 0}
    <button type="button" disabled={busy} onclick={() => void send()}>
      {t('comp_judge_send')}
    </button>
    <ul role="list">
      {#each mine as r (r.match)}
        <li class:error={!!r.problem}>
          {nameOf(r.match)}: {r.score_a} – {r.score_b}{#if r.problem}: {r.problem}
            <button type="button" onclick={() => remove(r)}>{t('comp_team_remove')}</button>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  fieldset label {
    display: block;
  }
  input[type='number'] {
    width: 5em;
    min-height: 44px;
  }
  select,
  button {
    min-height: 44px;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .big {
    font-size: 1.2rem;
    min-height: 56px;
  }
</style>
