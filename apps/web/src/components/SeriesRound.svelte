<script lang="ts">
  // Event builder EV-90 (EV-SF-d1; migration 0432): an event as a round of a series on
  // /competitions/series/?c=<id>, for its organiser only. The organiser chooses the round (school,
  // district, regional, provincial or national), shares a code with the rounds before it, enters
  // the next round's code, and chooses who goes through (from a medal band up, or the top N in
  // each category). The next round sees only how many projects each earlier round sends; inviting
  // them and carrying their work forward with the families' consent is EV-SF-d2.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    ADVANCE_TOP_MAX,
    byCategory,
    cleanCode,
    goingCount,
    ruleForm,
    rulePayload,
    SERIES_ROUNDS,
    type SeriesRoundView
  } from '../competitions/series';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  const BANDS = ['gold', 'silver', 'bronze', 'commended'] as const;

  let id = $state('');
  let view = $state<SeriesRoundView | null>(null);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let round = $state('');
  let code = $state('');
  let rule = $state(ruleForm(null));

  const groups = $derived(byCategory(view?.projects ?? []));
  const going = $derived(goingCount(view?.projects ?? []));
  const roundName = (r: string | null | undefined) => (r ? t(`comp_series_round_${r}`) : '');
  const percent = (n: number | null) => (n === null ? '–' : `${Math.round(Number(n))}%`);

  async function load() {
    try {
      view = await client.rpc<SeriesRoundView | null>('series_round', { p_comp: id });
      if (!view) {
        error = t('comp_series_not_yours');
        return;
      }
      round = view.round ?? '';
      rule = ruleForm(view.rule);
    } catch {
      error = t('comp_event_need_connection');
    }
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
      return true;
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
      return false;
    } finally {
      busy = false;
    }
  }

  const saveRound = (e: SubmitEvent) => {
    e.preventDefault();
    void run(
      () => client.rpc('save_series_round', { p_comp: id, p_round: round || null }),
      t('comp_series_round_saved')
    );
  };
  const setCode = (open: boolean) =>
    run(
      () => client.rpc('set_round_code', { p_comp: id, p_open: open }),
      t(open ? 'comp_series_code_opened' : 'comp_series_code_closed')
    );
  async function feed(e: SubmitEvent) {
    e.preventDefault();
    const typed = cleanCode(code);
    if (!typed) return;
    const ok = await run(
      () => client.rpc('feed_next_round', { p_comp: id, p_code: typed }),
      t('comp_series_linked')
    );
    if (ok) code = '';
  }
  const unlink = () =>
    run(
      () => client.rpc('feed_next_round', { p_comp: id, p_code: null }),
      t('comp_series_unlinked')
    );
  function saveRule(e: SubmitEvent) {
    e.preventDefault();
    const p = rulePayload(rule);
    if (p === undefined) {
      error = t('comp_series_rule_bad').replace('{max}', String(ADVANCE_TOP_MAX));
      return;
    }
    void run(
      () => client.rpc('save_advance_rule', { p_comp: id, p_rule: p }),
      t('comp_series_rule_saved')
    );
  }

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_prog_not_found');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="rounds">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if view}
    <h2>{view.name}</h2>
    {#if !view.on}
      <p class="muted">{t('comp_series_off')}</p>
    {:else}
      <form class="card" onsubmit={saveRound} aria-labelledby="series-round-title">
        <h3 id="series-round-title">{t('comp_series_round')}</h3>
        <label class="field">
          {t('comp_series_round_label')}
          <select bind:value={round} data-testid="series-round">
            <option value="">{t('comp_series_round_none')}</option>
            {#each SERIES_ROUNDS as r (r)}
              <option value={r}>{roundName(r)}</option>
            {/each}
          </select>
        </label>
        <button type="submit" disabled={busy}>{t('comp_series_round_save')}</button>
      </form>

      {#if view.round}
        <section class="card" aria-labelledby="series-code-title" data-testid="series-code">
          <h3 id="series-code-title">{t('comp_series_code_title')}</h3>
          <p class="muted">{t('comp_series_code_about')}</p>
          {#if view.code}
            <p>
              {t('comp_series_code_is')}
              <strong class="code" data-testid="series-code-value">{view.code}</strong>
            </p>
          {/if}
          <div class="actions">
            <button type="button" disabled={busy} onclick={() => setCode(true)}>
              {t(view.code ? 'comp_series_code_change' : 'comp_series_code_open')}
            </button>
            {#if view.code}
              <button type="button" disabled={busy} onclick={() => setCode(false)}>
                {t('comp_series_code_close')}
              </button>
            {/if}
          </div>
          {#if view.fed_by.length}
            <h4>{t('comp_series_fed_by')}</h4>
            <ul class="plain" data-testid="series-fed-by">
              {#each view.fed_by as f, i (i)}
                <li>
                  {f.name} ({roundName(f.round)}):
                  {t('comp_series_sends').replace('{n}', String(f.going))}
                </li>
              {/each}
            </ul>
            <p class="muted">{t('comp_series_counts_only')}</p>
          {/if}
        </section>

        <section class="card" aria-labelledby="series-next-title">
          <h3 id="series-next-title">{t('comp_series_next')}</h3>
          {#if view.feeds}
            <p data-testid="series-feeds">
              {t('comp_series_feeds')}
              <strong>{view.feeds.name}</strong> ({roundName(view.feeds.round)})
            </p>
            <button type="button" disabled={busy} onclick={unlink}>
              {t('comp_series_unlink')}
            </button>
          {:else}
            <form onsubmit={feed}>
              <label class="field">
                {t('comp_series_next_code')}
                <input
                  bind:value={code}
                  autocomplete="off"
                  autocapitalize="characters"
                  maxlength="20"
                  data-testid="series-next-code"
                />
              </label>
              <button type="submit" disabled={busy || !cleanCode(code)}>
                {t('comp_series_link')}
              </button>
            </form>
          {/if}
        </section>

        <form class="card" novalidate onsubmit={saveRule} aria-labelledby="series-rule-title">
          <h3 id="series-rule-title">{t('comp_series_rule')}</h3>
          <fieldset>
            <legend>{t('comp_series_rule_by')}</legend>
            <label>
              <input type="radio" bind:group={rule.by} value="none" />
              {t('comp_series_rule_none')}
            </label>
            <label>
              <input type="radio" bind:group={rule.by} value="band" disabled={!view.bands_on} />
              {t('comp_series_rule_band')}
            </label>
            <label>
              <input type="radio" bind:group={rule.by} value="top" />
              {t('comp_series_rule_top')}
            </label>
          </fieldset>
          {#if !view.bands_on}<p class="muted">{t('comp_series_rule_no_bands')}</p>{/if}
          {#if rule.by === 'band'}
            <label class="field">
              {t('comp_series_rule_band_from')}
              <select bind:value={rule.band}>
                {#each BANDS as b (b)}
                  <option value={b}>{t(`comp_exh_band_${b}`)}</option>
                {/each}
              </select>
            </label>
          {:else if rule.by === 'top'}
            <label class="field">
              {t('comp_series_rule_top_n').replace('{max}', String(ADVANCE_TOP_MAX))}
              <input
                type="number"
                min="1"
                max={ADVANCE_TOP_MAX}
                inputmode="numeric"
                bind:value={rule.top}
                data-testid="series-top"
              />
            </label>
          {/if}
          <button type="submit" disabled={busy}>{t('comp_series_rule_save')}</button>
        </form>

        <section class="card" aria-labelledby="series-going-title" data-testid="series-going">
          <h3 id="series-going-title">{t('comp_series_going')}</h3>
          <p>{t('comp_series_going_count').replace('{n}', String(going))}</p>
          {#each groups as [category, list] (category)}
            <h4>
              {category ? t('comp_series_category').replace('{c}', category) : t('comp_series_all')}
            </h4>
            <ul class="plain">
              {#each list as p (p.id)}
                <li class:goes={p.goes}>
                  {p.name}: {percent(p.final)}{#if p.band}, {t(`comp_exh_band_${p.band}`)}{/if}
                  {#if p.goes}<strong> {t('comp_series_goes')}</strong>{/if}
                </li>
              {/each}
            </ul>
          {/each}
          <p class="muted">{t('comp_series_invite_later')}</p>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .plain {
    padding: 0;
    list-style: none;
  }
  .plain li {
    padding-block: 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.25rem;
    margin-block: var(--space-2);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2);
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin: var(--space-2) 0;
    display: grid;
    gap: var(--space-1);
  }
  input,
  select,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input:not([type='radio']),
  select {
    width: 100%;
  }
  .code {
    font-family: ui-monospace, monospace;
    letter-spacing: 0.1em;
    word-break: break-all;
  }
  .goes {
    font-weight: 700;
  }
</style>
