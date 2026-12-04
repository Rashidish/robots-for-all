<script lang="ts">
  // Competitions CPT-4c (spec CP-20): match play for its organiser. Set the rules (groups, how
  // many go through, the third-place match, tie-breakers, points), draw the groups, then the
  // knockout, and see the bracket. New rules clear a draw nobody has played; the database checks
  // every rule and keeps a random lot for seeding and the last tie-breaker.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import type { Bracket as BracketData } from '../competitions/bracket';
  import Bracket from './Bracket.svelte';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const TIEBREAKS = ['points', 'difference', 'scored', 'penalties'] as const;

  let groups = $state(0);
  let advance = $state(2);
  let third = $state(true);
  let tiebreak = $state<string[]>(['points', 'difference', 'scored']);
  let win = $state(3);
  let draw = $state(1);
  let bracket = $state<BracketData | null>(null);
  let busy = $state(false);
  let error = $state('');
  let note = $state('');

  async function load() {
    bracket = await client.rpc<BracketData | null>('competition_bracket', { p_id: id });
    if (bracket) {
      groups = bracket.groups;
      third = bracket.third_place;
      tiebreak = [...bracket.tiebreak];
    }
  }
  async function run(work: () => Promise<string>) {
    busy = true;
    error = '';
    note = '';
    try {
      note = await work();
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const saveRules = () =>
    run(async () => {
      await client.rpc('set_match_rules', {
        p_id: id,
        p_groups: groups,
        p_advance: advance,
        p_third: third,
        p_tiebreak: TIEBREAKS.filter((k) => tiebreak.includes(k)),
        p_win: win,
        p_draw: draw
      });
      return t('comp_match_rules_saved');
    });
  const drawGroups = () =>
    run(async () => {
      const n = await client.rpc<number>('draw_match_groups', { p_id: id });
      return `${t('comp_match_drawn_groups')} ${n}`;
    });
  const drawKnockout = () =>
    run(async () => {
      const n = await client.rpc<number>('draw_knockout', { p_id: id });
      return `${t('comp_match_drawn_knockout')} ${n}`;
    });
  const toggle = (k: string, on: boolean) =>
    (tiebreak = on ? [...tiebreak, k] : tiebreak.filter((x) => x !== k));

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

<div class="match">
  <h4>{t('comp_match_title')}</h4>
  <p class="muted">{t('comp_match_about')}</p>
  <fieldset disabled={busy}>
    <legend>{t('comp_match_rules')}</legend>
    <label>
      {t('comp_match_groups')}
      <input type="number" min="0" max="16" bind:value={groups} />
    </label>
    <p class="muted">{t('comp_match_groups_help')}</p>
    {#if groups > 0}
      <label>
        {t('comp_match_advance')}
        <input type="number" min="1" max="8" bind:value={advance} />
      </label>
      <label>
        {t('comp_match_win_points')}
        <input type="number" min="1" max="10" bind:value={win} />
      </label>
      <label>
        {t('comp_match_draw_points')}
        <input type="number" min="0" max="10" bind:value={draw} />
      </label>
      <fieldset>
        <legend>{t('comp_match_tiebreak')}</legend>
        {#each TIEBREAKS as k (k)}
          <label class="check">
            <input
              type="checkbox"
              checked={tiebreak.includes(k)}
              onchange={(e) => toggle(k, e.currentTarget.checked)}
            />
            {t(`comp_match_tb_${k}`)}
          </label>
        {/each}
      </fieldset>
    {/if}
    <label class="check">
      <input type="checkbox" bind:checked={third} />
      {t('comp_match_third_place')}
    </label>
    <button type="button" onclick={saveRules} disabled={tiebreak.length === 0}>
      {t('comp_match_save_rules')}
    </button>
  </fieldset>
  <div class="actions">
    {#if groups > 0}
      <button type="button" onclick={drawGroups} disabled={busy}>
        {t('comp_match_draw_groups')}
      </button>
    {/if}
    <button type="button" onclick={drawKnockout} disabled={busy}>
      {t('comp_match_draw_knockout')}
    </button>
    <button type="button" onclick={() => window.print()}>{t('comp_match_print')}</button>
  </div>
  <p class="muted">{t('comp_match_draw_help')}</p>
  {#if note}<p role="status">{note}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if bracket}<Bracket {bracket} {labels} />{/if}
</div>

<style>
  .match {
    margin-block: var(--space-2);
  }
  label {
    display: block;
    margin-block: var(--space-1);
  }
  input[type='number'] {
    width: 5em;
    min-height: 44px;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  button {
    min-height: 44px;
  }
</style>
