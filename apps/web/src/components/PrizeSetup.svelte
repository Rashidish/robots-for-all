<script lang="ts">
  // Competitions CPT-7 (spec CP-33): the organiser lists prizes for 1st to 3rd place (in every
  // grade group): what, a value band and who provides it. Prizes go through the winners' school or
  // club. They can't change once results are confirmed; the database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import {
    groupPrizes,
    type Prize,
    PRIZE_VALUES,
    prizeFor,
    type PrizeRow,
    VALUE_KEY
  } from '../competitions/prizes';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let prizes = $state<Prize[]>([]);
  let place = $state(1);
  let what = $state('');
  let value = $state<(typeof PRIZE_VALUES)[number]>('under_100');
  let providedBy = $state('');
  let busy = $state(false);
  let error = $state('');

  async function load() {
    const rows = await client.rpc<PrizeRow[] | null>('prizes_for', { p_id: id }).catch(() => null);
    prizes = Array.isArray(rows) ? groupPrizes(rows) : [];
  }
  onMount(() => void load());

  async function run(work: () => Promise<unknown>) {
    busy = true;
    error = '';
    try {
      await work();
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  function add(e: SubmitEvent) {
    e.preventDefault();
    void run(async () => {
      await client.rpc('save_prize', {
        p_id: null,
        p_competition: id,
        p_place: place,
        p_award: null,
        p_what: what.trim(),
        p_value: value,
        p_provided_by: providedBy.trim()
      });
      what = '';
    });
  }
  const forLabel = (p: Prize) => {
    const key = prizeFor(p);
    return key.startsWith('comp_') ? t(key) : key;
  };
</script>

<details class="prize-setup">
  <summary>{t('comp_prizes_title')} ({prizes.length})</summary>
  <p class="muted">{t('comp_prize_through')}</p>
  <ul role="list">
    {#each prizes as p (p.id)}
      <li>
        <strong>{forLabel(p)}</strong>: {p.what} <small>({t(VALUE_KEY[p.value])})</small>
        {#if p.winners.every((w) => !w.handed_over_at)}
          <button
            type="button"
            disabled={busy}
            onclick={() => void run(() => client.rpc('remove_prize', { p_id: p.id }))}
          >
            {t('comp_prize_remove')}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  <form onsubmit={add}>
    <label for={`prize-place-${id}`}>{t('comp_prize_for')}</label>
    <select id={`prize-place-${id}`} bind:value={place}>
      <option value={1}>{t('comp_prize_place_first')}</option>
      <option value={2}>{t('comp_prize_place_second')}</option>
      <option value={3}>{t('comp_prize_place_third')}</option>
    </select>
    <label for={`prize-what-${id}`}>{t('comp_prize_what')}</label>
    <input id={`prize-what-${id}`} bind:value={what} required minlength="2" maxlength="120" />
    <label for={`prize-value-${id}`}>{t('comp_prize_value')}</label>
    <select id={`prize-value-${id}`} bind:value>
      {#each PRIZE_VALUES as v (v)}
        <option value={v}>{t(VALUE_KEY[v])}</option>
      {/each}
    </select>
    <label for={`prize-by-${id}`}>{t('comp_prize_by')}</label>
    <input id={`prize-by-${id}`} bind:value={providedBy} required minlength="2" maxlength="80" />
    {#if error}<p role="alert" class="error">{error}</p>{/if}
    <button type="submit" disabled={busy}>{t('comp_prize_add')}</button>
  </form>
</details>
