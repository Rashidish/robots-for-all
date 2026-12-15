<script lang="ts">
  // Try it rounds (machines spec TI-14, TI-c2d2): the rounds this person may enter, each opening
  // its machine on the round's challenge and target; a round solved in Try it comes back here,
  // is kept on the phone and sent to the competition service, which decides the score.
  import { onMount } from 'svelte';
  import { whoEnters, type Entrant } from '../competitions/entrant';
  import {
    keepRound,
    keepRounds,
    keptRounds,
    newRoundId,
    readEnterLink,
    roundMachineLink,
    roundsOpenNow,
    sendRounds,
    waitingRounds,
    type RoundChoice,
    type RoundEntry,
    type RoundResult,
    type RoundToEnter
  } from '../competitions/rounds';

  interface Props {
    labels: Record<string, string>;
    choices: RoundChoice[];
    machinesBase: string;
  }
  let { labels, choices, machinesBase }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const fill = (key: string, n: string | number) => t(key).replace('{n}', String(n));

  let who = $state<Entrant | null>(null);
  let ready = $state(false);
  let list = $state<RoundToEnter[]>([]);
  let waiting = $state<RoundEntry[]>([]);
  let results = $state<RoundResult[]>([]);
  let message = $state('');
  let busy = $state(false);

  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const mine = $derived(who ? waiting.filter((e) => e.owner === who?.owner) : []);
  const open = $derived(roundsOpenNow(list, mine, Date.now()));
  const choice = (id: string) => choices.find((c) => c.id === id);
  const roundName = (id: string) => list.find((r) => r.id === id)?.name ?? '';
  const targetText = (r: RoundToEnter) =>
    `${Number(r.target)}${choice(r.challenge_id)?.percent ? '%' : ''}`;

  async function fetchList(me: Entrant) {
    try {
      const res = await fetch('/db/rest/v1/rpc/tryit_rounds_to_enter', {
        method: 'POST',
        headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (res.ok) {
        list = (await res.json()) as RoundToEnter[];
        keepRounds(store(), me.owner, list);
      }
    } catch {
      // Offline: the kept list is used.
    }
  }

  async function send() {
    if (!who || busy) return;
    busy = true;
    try {
      const out = await sendRounds(store(), who.owner, who.token, fetch);
      results = [...out.results, ...results].slice(0, 5);
      if (out.signedOut) message = t('tryit_round_sign_in');
      waiting = waitingRounds(store());
      if (out.results.length > 0) await fetchList(who);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void (async () => {
      who = await whoEnters();
      ready = true;
      const solved = readEnterLink(window.location.search);
      if (solved) {
        // The address is read once: going back or reloading doesn't enter it again.
        window.history.replaceState(null, '', window.location.pathname);
        if (!who) message = t('tryit_round_sign_in');
        else if (!keepRound(store(), { id: newRoundId(), owner: who.owner, ...solved }))
          message = t('tryit_round_full');
      }
      waiting = waitingRounds(store());
      if (!who) return;
      list = keptRounds(store(), who.owner);
      await fetchList(who);
      if (navigator.onLine) await send();
    })();
  });
</script>

{#if !ready}
  <p class="muted">{t('tryit_round_loading')}</p>
{:else}
  {#if message}<p role="alert">{message}</p>{/if}
  {#if results.length > 0}
    <section aria-labelledby="round-results">
      <h2 id="round-results">{t('tryit_round_results')}</h2>
      <ul>
        {#each results as r, i (i)}
          <li role="status">
            <strong>{roundName(r.competition) || t('tryit_round_one')}</strong>:
            {#if !r.ok}
              {fill('tryit_round_refused', r.message ?? '')}
            {:else if r.onTarget}
              {fill('tryit_round_scored', r.score ?? 0)}{r.best ? ` ${t('tryit_round_best')}` : ''}
            {:else}
              {t('tryit_round_missed')}
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  {#if mine.length > 0}
    <p>
      {fill('tryit_round_waiting', mine.length)}
      <button type="button" disabled={busy} onclick={send}>{t('tryit_round_send')}</button>
    </p>
  {/if}
  {#if !who}
    <p>{t('tryit_round_sign_in')}</p>
  {:else if open.length === 0}
    <p>{t('tryit_round_none')}</p>
  {:else}
    <ul class="rounds">
      {#each open as r (r.id)}
        {@const c = choice(r.challenge_id)}
        <li>
          <h2>{r.name}</h2>
          <p>
            {c ? c.name : r.challenge_id} · {fill('tryit_round_target', targetText(r))} ·
            {fill('tryit_round_tries', r.max_attempts - r.attempts)}
          </p>
          <p class="muted">
            {fill('tryit_round_closes', new Date(r.closes_at).toLocaleString())}
          </p>
          {#if c}
            <a class="button primary" href={roundMachineLink(machinesBase, c, r)}>
              {t('tryit_round_open')}
            </a>
          {:else}
            <p>{t('tryit_round_missing')}</p>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  .rounds {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 1rem;
  }
  .rounds li {
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    padding: 0.75rem;
  }
  .rounds h2 {
    margin: 0 0 0.25rem;
    font-size: 1.1rem;
  }
  .muted {
    color: var(--color-muted);
  }
</style>
