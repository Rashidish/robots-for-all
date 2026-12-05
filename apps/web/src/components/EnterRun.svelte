<script lang="ts">
  // Competitions CPT-2 (spec CP-4 to CP-6): "Enter this run" under the robot world. Shown only to
  // someone who may enter a competition on this course (a learner on this phone, or a signed-in
  // adult in an adults or teachers bracket). The entry is kept on the phone and sent when online;
  // the competition service replays it, so the score shown afterwards is the service's.
  import { onDestroy, onMount } from 'svelte';
  import type { CallRecord } from '../../../../packages/sim/src/index';
  import {
    type Entry,
    type EntryResult,
    type Enterable,
    enterableNow,
    keepEntry,
    keepList,
    keptList,
    newEntryId,
    sendEntries,
    waitingEntries
  } from '../competitions/entries';
  import { whoEnters, type Entrant } from '../competitions/entrant';
  import type { RunInput } from '../../../../packages/rerun/src/inputs';

  interface Props {
    labels: Record<string, string>;
    /** The last run on this course, once it ended. */
    run: {
      worldId: string;
      mazeNumber: number | null;
      program: string;
      calls: CallRecord[];
      endMs?: number;
      seed?: number;
      inputs?: RunInput[];
    } | null;
    seasonCourses: (seasonId: string) => readonly string[];
  }
  let { labels, run, seasonCourses }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let who = $state<Entrant | null>(null);
  let list = $state<Enterable[]>([]);
  let waiting = $state<Entry[]>([]);
  let results = $state<EntryResult[]>([]);
  let message = $state('');
  let busy = $state(false);

  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };
  const mineWaiting = $derived(who ? waiting.filter((e) => e.owner === who?.owner) : []);
  const open = $derived(
    run && who ? enterableNow(list, run.worldId, seasonCourses, mineWaiting, Date.now()) : []
  );

  /** Competitions where one of this entrant's runs is being checked after its rerun (CP-5a). */
  let checking = $state<{ competition_id: string; name: string }[]>([]);

  async function refresh() {
    who = await whoEnters();
    waiting = waitingEntries(store());
    if (!who) return;
    list = keptList(store(), who.owner);
    try {
      const res = await fetch('/db/rest/v1/rpc/competitions_to_enter', {
        method: 'POST',
        headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (res.ok) {
        list = (await res.json()) as Enterable[];
        keepList(store(), who.owner, list);
      }
      const asked = await fetch('/db/rest/v1/rpc/my_runs_being_checked', {
        method: 'POST',
        headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' },
        body: '{}'
      });
      if (asked.ok) {
        const rows: unknown = await asked.json();
        checking = Array.isArray(rows) ? (rows as typeof checking) : [];
      }
    } catch {
      // Offline: the kept list is used.
    }
    await send();
  }

  async function send() {
    if (!who || busy) return;
    busy = true;
    try {
      const out = await sendEntries(store(), who.owner, who.token, fetch);
      results = [...out.results, ...results].slice(0, 5);
      if (out.signedOut) message = t('comp_enter_sign_in');
      waiting = waitingEntries(store());
      if (out.results.length > 0) {
        // Attempts changed: ask again for the list.
        const res = await fetch('/db/rest/v1/rpc/competitions_to_enter', {
          method: 'POST',
          headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' },
          body: '{}'
        }).catch(() => null);
        if (res?.ok) {
          list = (await res.json()) as Enterable[];
          keepList(store(), who.owner, list);
        }
      }
    } finally {
      busy = false;
    }
  }

  function enter(c: Enterable) {
    if (!run || !who) return;
    const entry: Entry = {
      id: newEntryId(),
      owner: who.owner,
      competition: c.id,
      name: c.name,
      world: run.worldId,
      saved_at: new Date().toISOString(),
      program: run.program,
      calls: run.calls,
      ...(run.endMs === undefined ? {} : { end_ms: run.endMs }),
      ...(run.seed === undefined ? {} : { seed: run.seed }),
      ...(run.inputs === undefined ? {} : { inputs: run.inputs })
    };
    if (!keepEntry(store(), entry)) {
      message = t('comp_enter_full');
      return;
    }
    waiting = waitingEntries(store());
    message = navigator.onLine === false ? t('comp_enter_saved') : '';
    void send();
  }

  const mazeOff = (c: Enterable) =>
    run?.mazeNumber !== null && c.maze_number !== null && run?.mazeNumber !== c.maze_number;

  const online = () => void send();
  onMount(() => {
    void refresh();
    window.addEventListener('online', online);
  });
  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('online', online);
  });
</script>

{#if who && (open.length > 0 || mineWaiting.length > 0 || results.length > 0 || checking.length > 0)}
  <section class="enter-run" aria-labelledby="enter-run-title">
    <h3 id="enter-run-title">{t('comp_enter_title')}</h3>
    {#if open.length > 0}
      <p>{t('comp_enter_intro')}</p>
      <ul role="list">
        {#each open as c (c.id)}
          <li>
            <strong>{c.name}</strong>
            <span class="muted">{t('comp_enter_attempts')} {c.attempts}/{c.max_attempts}</span>
            {#if mazeOff(c)}
              <span class="muted">{t('comp_enter_maze')} {c.maze_number}</span>
            {:else}
              <button type="button" disabled={busy} onclick={() => enter(c)}>
                {t('comp_enter_button')}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if mineWaiting.length > 0}
      <p class="muted">{t('comp_enter_waiting')} {mineWaiting.length}</p>
    {/if}
    {#each results as r (r.id)}
      <p role="status">
        <strong>{r.name}:</strong>
        {#if r.ok}
          {t('comp_enter_sent')}
          {#if r.report?.score !== undefined}{t('comp_enter_score')} {r.report.score} ·{/if}
          {t('comp_enter_time')}
          {((r.report?.timeMs ?? 0) / 1000).toFixed(1)} s
          {#if r.best}· {t('comp_enter_best')}{/if}
        {:else}
          {t('comp_enter_refused')} {r.message}
        {/if}
      </p>
    {/each}
    {#each checking as c (c.competition_id)}
      <p><strong>{c.name}:</strong> {t('comp_enter_checking')}</p>
    {/each}
    {#if message}<p role="status">{message}</p>{/if}
  </section>
{/if}

<style>
  .enter-run {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-4);
    margin-block: var(--space-2);
  }
  .enter-run h3 {
    margin-block: var(--space-2);
  }
  .enter-run ul {
    list-style: none;
    padding: 0;
  }
  .enter-run li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .enter-run button {
    min-height: 44px;
  }
</style>
