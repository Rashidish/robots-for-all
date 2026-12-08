<script lang="ts">
  // Event builder EV-21, EV-22: the qualifying ranking and the knockout, as the database works
  // them out (migration 0109), so every screen shows the same order. The head judge or organiser
  // records each knockout heat (and its replay after a tie). The last results seen on this phone
  // show offline, marked as saved.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    byCategory,
    type EventResults,
    heatNeeds,
    keep,
    kept,
    type KnockoutRow,
    RESULTS_STORE
  } from '../competitions/eventday';
  import { BRACKET_KEY, type Bracket } from '../competitions/forms';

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

  let results = $state<EventResults | null>(null);
  let saved = $state(false);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  // The heat being recorded: "stage-slot", and its four scores as typed (number inputs bind
  // numbers, or null or '' while empty).
  type Typed = number | string | null;
  let editing = $state('');
  let scores = $state<{ a: Typed; b: Typed; ra: Typed; rb: Typed }>({
    a: '',
    b: '',
    ra: '',
    rb: ''
  });

  async function load() {
    try {
      results = await client.rpc<EventResults>('competition_event_results', { p_id: id });
      saved = false;
      keep(store(), RESULTS_STORE, id, results);
    } catch (err) {
      const old = kept<EventResults>(store(), RESULTS_STORE, id);
      if (old) {
        results = old.value;
        saved = true;
      } else
        error = err instanceof AccountError && err.message ? err.message : t('comp_event_offline');
    }
  }
  onMount(() => void load());

  const STAGES: Record<number, string> = {
    16: 'comp_ko_stage_sixteen',
    8: 'comp_ko_stage_quarter',
    4: 'comp_ko_stage_semi',
    2: 'comp_ko_stage_final',
    3: 'comp_ko_stage_third'
  };
  const stageName = (stage: number) => t(STAGES[stage] ?? 'comp_ko_title');
  const key = (h: KnockoutRow) => `${h.category ?? ''}-${h.stage}-${h.slot}`;
  // Each category is ranked and knocked out on its own (EV-11); its name shows when there are two
  // or more: a grade band's, or an outside event's category (Junior, Senior…).
  const categoryName = (c: string) => t(BRACKET_KEY[c as Bracket] ?? `guest_category_${c}`);
  const rankGroups = $derived(results ? byCategory(results.ranking) : []);
  const heatGroups = $derived(results ? byCategory(results.heats) : []);
  const startEdit = (h: KnockoutRow) => {
    editing = key(h);
    const s = (n: number | null) => (n === null ? '' : String(n));
    scores = { a: s(h.score_a), b: s(h.score_b), ra: s(h.replay_a), rb: s(h.replay_b) };
  };
  const num = (v: Typed) =>
    v === null || String(v).trim() === '' || !Number.isFinite(Number(v))
      ? null
      : Math.round(Number(v));
  const tied = $derived(num(scores.a) !== null && num(scores.a) === num(scores.b));

  async function record(h: KnockoutRow) {
    busy = true;
    error = '';
    message = '';
    try {
      await client.rpc('record_knockout_heat', {
        p_id: id,
        p_category: h.category ?? '',
        p_stage: h.stage,
        p_slot: h.slot,
        p_score_a: num(scores.a),
        p_score_b: num(scores.b),
        p_replay_a: tied ? num(scores.ra) : null,
        p_replay_b: tied ? num(scores.rb) : null
      });
      editing = '';
      message = t('comp_ko_saved');
      await load();
    } catch (err) {
      error =
        err instanceof AccountError && err.message ? err.message : t('comp_event_need_connection');
    } finally {
      busy = false;
    }
  }
</script>

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p role="status">{message}</p>{/if}
{#if saved}<p class="muted">{t('comp_ko_saved_copy')}</p>{/if}
{#if results}
  {#if results.qualifying}
    <section>
      <h3>{t('comp_rank_title')}</h3>
      <p class="muted">{t(`comp_rank_by_${results.qualifying.rank_by}`)}</p>
      {#if results.ranking.length === 0}
        <p>{t('comp_rank_none')}</p>
      {/if}
      {#each rankGroups as g (g.category)}
        {#if rankGroups.length > 1}<h4>{categoryName(g.category)}</h4>{/if}
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{t('comp_sheet_team')}</th>
                {#each [...(g.rows[0]?.rounds ?? []).keys()] as r (r)}
                  <th scope="col">{t('comp_sheet_round')} {r + 1}</th>
                {/each}
                <th scope="col">{t('comp_rank_value')}</th>
              </tr>
            </thead>
            <tbody>
              {#each g.rows as row (row.team)}
                <tr>
                  <td>{row.place}</td>
                  <td>
                    {row.name ?? t('comp_rank_unnamed')}
                    {#if row.decided_by}
                      <small class="muted">({t(`comp_rank_tie_${row.decided_by}`)})</small>
                    {/if}
                  </td>
                  {#each row.rounds as points, r (r)}
                    <td>{points ?? '–'}</td>
                  {/each}
                  <td><strong>{row.value}</strong></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/each}
    </section>
  {/if}

  {#if results.heats.length > 0}
    <section>
      <h3>{t('comp_ko_title')}</h3>
      {#each heatGroups as g (g.category)}
        {#if heatGroups.length > 1}<h4>{categoryName(g.category)}</h4>{/if}
        <ul role="list" class="heats">
          {#each g.rows as h (key(h))}
            {@const needs = heatNeeds(h)}
            <li>
              <strong>
                {stageName(h.stage)}{h.stage !== 2 && h.stage !== 3 ? ` ${h.slot}` : ''}
              </strong>
              <span>
                {h.a ? (h.a_name ?? t('comp_rank_unnamed')) : t('comp_ko_to_come')} –
                {h.b ? (h.b_name ?? t('comp_rank_unnamed')) : t('comp_ko_to_come')}
              </span>
              {#if h.score_a !== null}
                <span>
                  {h.score_a} : {h.score_b}{#if h.replay_a !== null}
                    · {t('comp_ko_replay')} {h.replay_a} : {h.replay_b}{/if}
                </span>
              {/if}
              {#if h.winner}
                <span>
                  {t('comp_ko_winner')}:
                  <strong>{h.winner === h.a ? h.a_name : h.b_name}</strong>
                  {#if h.decided_by === 'rank'}<small>({t('comp_ko_by_rank')})</small>{/if}
                </span>
              {:else if needs === 'replay'}
                <span class="muted">{t('comp_ko_needs_replay')}</span>
              {/if}
              {#if results.records && needs !== 'teams' && !saved}
                {#if editing === key(h)}
                  <form
                    class="record"
                    onsubmit={(e) => {
                      e.preventDefault();
                      void record(h);
                    }}
                  >
                    <label>
                      {h.a_name}
                      <input type="number" inputmode="numeric" bind:value={scores.a} required />
                    </label>
                    <label>
                      {h.b_name}
                      <input type="number" inputmode="numeric" bind:value={scores.b} required />
                    </label>
                    {#if tied}
                      <p class="muted">{t('comp_ko_tie_replay')}</p>
                      <label>
                        {t('comp_ko_replay')}: {h.a_name}
                        <input type="number" inputmode="numeric" bind:value={scores.ra} />
                      </label>
                      <label>
                        {t('comp_ko_replay')}: {h.b_name}
                        <input type="number" inputmode="numeric" bind:value={scores.rb} />
                      </label>
                    {/if}
                    <button type="submit" disabled={busy}>{t('comp_ko_save')}</button>
                    <button type="button" onclick={() => (editing = '')}>
                      {t('comp_ko_cancel')}
                    </button>
                  </form>
                {:else}
                  <button type="button" onclick={() => startEdit(h)}>
                    {needs === null ? t('comp_ko_correct') : t('comp_ko_record')}
                  </button>
                {/if}
              {/if}
            </li>
          {/each}
        </ul>
      {/each}
    </section>
  {/if}
{/if}

<style>
  .scroll {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    border: 1px solid var(--color-border);
    padding: 0.35rem;
    text-align: start;
  }
  .heats {
    display: grid;
    gap: var(--space-2);
    padding: 0;
  }
  .heats li {
    display: grid;
    gap: 0.25rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-2);
  }
  .record {
    display: grid;
    gap: var(--space-2);
  }
  input {
    font: inherit;
    padding: 0.5rem;
    min-height: 44px;
    max-width: 8rem;
  }
  button {
    min-height: 44px;
  }
</style>
