<script lang="ts">
  // Competitions CPT-3 (spec §3): one competition's leaderboard. Asked for with the session of
  // whoever uses the phone (a learner's own, else the adult's, else none for public boards); the
  // database decides who may see it and which names show. The last board seen stays on the
  // phone for looking at offline. Children's names (event names EN-b): for a signed-in adult, the
  // certificate service gives the names of children whose parent said Yes, while the event shows
  // names; they replace the nickname on screen only and are never kept on the phone.
  import { onMount } from 'svelte';
  import { countView } from '../competitions/views';
  import {
    type BoardRow,
    bracketKey,
    byBracket,
    keepBoard,
    keptBoard,
    runText,
    shownName
  } from '../competitions/board';
  import type { Bracket as BracketData } from '../competitions/bracket';
  import { whoEnters } from '../competitions/entrant';
  import Bracket from './Bracket.svelte';
  import CompetitionExtras from './CompetitionExtras.svelte';

  interface Props {
    id: string;
    labels: Record<string, string>;
    language: string;
    /** Site switches for the sponsor and prizes (CPT-7); both off unless given. */
    switches?: { sponsors: boolean; prizes: boolean };
  }
  let { id, labels, language, switches = { sponsors: false, prizes: false } }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let rows = $state<BoardRow[] | null>(null);
  // Match play (CPT-4c): the group tables and knockout, beside the places.
  let bracket = $state<BracketData | null>(null);
  let keptAt = $state('');
  let refused = $state(false);
  let failed = $state(false);
  // Nickname to name, in memory only (never in the kept board).
  let realNames = $state<Map<string, string>>(new Map());
  const groups = $derived(byBracket(rows ?? []));
  const nameOf = (r: BoardRow) =>
    (r.kind === 'learner' && r.name && realNames.get(r.name)) || shownName(r, t);

  async function loadNames(token: string) {
    try {
      const res = await fetch('/cert/event-names', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ competition: id, place: 'results' })
      });
      if (!res.ok) return;
      const body = (await res.json()) as { names?: { nickname: string; name: string }[] };
      realNames = new Map((body.names ?? []).map((n) => [n.nickname, n.name]));
    } catch {
      // Offline or the service is down: nicknames stay.
    }
  }
  const provisional = $derived((rows ?? []).some((r) => r.provisional));

  const store = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  onMount(async () => {
    const who = await whoEnters();
    try {
      const res = await fetch('/db/rest/v1/rpc/competition_leaderboard', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(who ? { authorization: `Bearer ${who.token}` } : {})
        },
        body: JSON.stringify({ p_id: id })
      });
      if (res.status === 401 || res.status === 403) {
        refused = true;
        return;
      }
      if (!res.ok) throw new Error(res.statusText);
      rows = (await res.json()) as BoardRow[];
      // Results once confirmed (no provisional rows), otherwise the leaderboard (CPT-6).
      void countView(
        id,
        rows.length > 0 && !rows.some((r) => r.provisional) ? 'results' : 'leaderboard'
      );
      keepBoard(store(), id, rows, new Date());
      if (who?.owner === 'adult') void loadNames(who.token);
      const b = await fetch('/db/rest/v1/rpc/competition_bracket', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(who ? { authorization: `Bearer ${who.token}` } : {})
        },
        body: JSON.stringify({ p_id: id })
      }).catch(() => null);
      if (b?.ok) {
        const j = (await b.json()) as BracketData | null;
        bracket = j && Array.isArray(j.tables) ? j : null;
      }
    } catch {
      const kept = keptBoard(store(), id);
      if (kept) {
        rows = kept.rows;
        keptAt = new Date(kept.at).toLocaleString(`${language}-ZA`, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        });
      } else failed = true;
    }
  });
</script>

<section class="board" aria-label={t('comp_board_title')}>
  {#if switches.sponsors || switches.prizes}<CompetitionExtras {id} {labels} {switches} />{/if}
  {#if refused}
    <p class="muted">{t('comp_board_refused')}</p>
  {:else if failed}
    <p class="muted">{t('comp_board_offline')}</p>
  {:else if rows === null}
    <p class="muted">{t('comp_loading')}</p>
  {:else if rows.length === 0}
    <p class="muted">{t('comp_board_none')}</p>
  {:else}
    {#if keptAt}<p class="muted">{t('comp_board_kept')} {keptAt}</p>{/if}
    {#if provisional}<p><strong>{t('comp_board_provisional')}</strong></p>{/if}
    {#each groups as g (g.bracket)}
      <h4>{t(bracketKey(g.bracket))}</h4>
      <ol class="rows" role="list">
        {#each g.rows as r (`${r.place}-${r.kind}-${r.name}-${r.organisation}`)}
          <li class:mine={r.mine}>
            <span class="place">{r.place}</span>
            <span class="who">
              <strong>{nameOf(r)}</strong>
              {#if r.mine}<em>{t('comp_board_you')}</em>{/if}
              {#if r.name && r.organisation}<br /><small>{r.organisation}</small>{/if}
              {#if r.province}<small> · {r.province}</small>{/if}
              {#if r.no_fee}<small> · {t('comp_bracket_nofee')}</small>{/if}
            </span>
            <span class="run">
              {runText(r, t)}{#if r.flagged}<br /><small>{t('comp_board_flagged')}</small>{/if}
            </span>
          </li>
        {/each}
      </ol>
    {/each}
  {/if}
  {#if bracket}<Bracket {bracket} {labels} />{/if}
</section>

<style>
  .board h4 {
    margin-block: var(--space-2) 0;
  }
  .rows {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .rows li {
    display: grid;
    grid-template-columns: 2rem 1fr auto;
    gap: var(--space-2);
    align-items: baseline;
    padding-block: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }
  .rows li.mine {
    background: var(--color-surface);
    border-left: 4px solid var(--color-accent);
  }
  .place {
    font-weight: bold;
    text-align: right;
  }
  .who {
    overflow-wrap: anywhere;
  }
  .run {
    white-space: nowrap;
  }
</style>
