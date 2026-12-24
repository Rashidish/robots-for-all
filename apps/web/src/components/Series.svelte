<script lang="ts">
  // Event builder EV-90 (EV-SF-d1; migration 0430): levels that feed the next one on
  // /competitions/rounds/?c=<id>, for the event's organiser. The event's level in a series; round
  // codes for earlier rounds to link with, each with its rule; the projects each earlier round's
  // published results choose, and inviting them; or linking this event to the next round with its
  // code. Only project names, categories and bands show: never marks, teams or learners. The
  // database checks every step.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    MEDAL_BANDS,
    SERIES_LEVELS,
    SERIES_LIMITS,
    bandName,
    byCategory,
    cleanCode,
    codePayload,
    ruleText,
    type RoundLink,
    type Series,
    type SeriesRule
  } from '../competitions/series';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let signedIn = $state(false);
  let s = $state<Series | null>(null);
  let level = $state('');
  let rule = $state<SeriesRule>('band');
  let band = $state('gold');
  let top = $state('3');
  let code = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  async function load() {
    s = await client.rpc<Series | null>('event_series', { p_comp: id });
    if (!s) error = t('comp_series_not_yours');
    else level = s.level ?? '';
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    busy = true;
    error = '';
    message = '';
    try {
      await fn();
      message = done;
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }

  function saveLevel(e: SubmitEvent) {
    e.preventDefault();
    void run(
      () => client.rpc('set_series_level', { p_comp: id, p_level: level || null }),
      t('comp_series_level_saved')
    );
  }

  function makeCode(e: SubmitEvent) {
    e.preventDefault();
    const p = codePayload(rule, band, top);
    if (typeof p === 'string') {
      error = t(p);
      return;
    }
    void run(
      () => client.rpc<string>('make_series_code', { p_comp: id, ...p }),
      t('comp_series_code_made')
    );
  }

  function join(e: SubmitEvent) {
    e.preventDefault();
    const c = cleanCode(code);
    if (!c) {
      error = t('comp_series_code_bad');
      return;
    }
    void run(
      () => client.rpc<string>('join_series', { p_code: c, p_comp: id }),
      t('comp_series_linked')
    ).then(() => {
      if (!error) code = '';
    });
  }

  const remove = (l: RoundLink) =>
    run(() => client.rpc('remove_series_link', { p_id: l.id }), t('comp_series_removed'));
  const invite = (l: RoundLink) =>
    run(
      () => client.rpc<number>('invite_series_projects', { p_id: l.id }),
      t('comp_series_invited_done')
    );

  const roundName = (l: RoundLink) =>
    l.official ? t('comp_series_official') : (l.organisation ?? '');

  onMount(async () => {
    id = new URLSearchParams(location.search).get('c') ?? '';
    const session = await client.session().catch(() => null);
    signedIn = session !== null;
    if (!signedIn || !id) return;
    try {
      await load();
    } catch {
      error = t('comp_event_need_connection');
    }
  });
</script>

{#snippet projects(l: RoundLink, ours: boolean)}
  {#if !l.published}
    <p class="muted">{t(ours ? 'comp_series_publish_first' : 'comp_series_not_published')}</p>
  {:else if l.chosen.length}
    {#each byCategory(l.chosen) as [category, list] (category)}
      <h3>{category || t('comp_series_no_category')}</h3>
      <ul class="plain">
        {#each list as p (p.stand)}
          <li>
            <strong>{p.name}</strong> · {bandName(t, p.band)}
            {#if p.invited}<span class="chip">{t('comp_series_invited')}</span>{/if}
          </li>
        {/each}
      </ul>
    {/each}
  {:else}
    <p class="muted">{t('comp_series_none_chosen')}</p>
  {/if}
{/snippet}

{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if message}<p class="notice" role="status">{message}</p>{/if}

{#if !signedIn}
  <p>{t('comp_series_sign_in')}</p>
{:else if s && !s.on}
  <p>{t('comp_series_off')}</p>
{:else if s && !s.may}
  <p>{t('comp_series_verified_only')}</p>
{:else if s}
  <section class="card" aria-labelledby="series-level">
    <h2 id="series-level">{t('comp_series_level')}</h2>
    <form onsubmit={saveLevel}>
      <label>
        {t('comp_series_level_label')}
        <select bind:value={level}>
          <option value="">{t('comp_series_level_none')}</option>
          {#each SERIES_LEVELS as l (l)}<option value={l}>
              {t(`comp_series_level_${l}`)}
            </option>{/each}
        </select>
      </label>
      <button type="submit" disabled={busy}>{t('comp_series_save')}</button>
    </form>
  </section>

  <section class="card" aria-labelledby="series-fed">
    <h2 id="series-fed">{t('comp_series_fed_by')}</h2>
    <p>{t('comp_series_fed_intro')}</p>
    {#if s.fed_by.length}
      <ul class="plain" data-testid="fed-by">
        {#each s.fed_by as l (l.id)}
          <li class="round">
            {#if l.code}
              {t('comp_series_waiting')} <strong class="code">{l.code}</strong> ·
              {ruleText(t, l)}
            {:else}
              <strong>{l.event}</strong> · {roundName(l)} · {ruleText(t, l)}
              {@render projects(l, false)}
              {#if l.published && l.chosen.some((p) => !p.invited)}
                <button type="button" disabled={busy} onclick={() => invite(l)}>
                  {t('comp_series_invite')}
                </button>
              {/if}
            {/if}
            <button type="button" class="secondary" disabled={busy} onclick={() => remove(l)}>
              {l.code ? t('comp_series_cancel') : t('comp_series_remove')}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('comp_series_fed_none')}</p>
    {/if}
    <form onsubmit={makeCode}>
      <fieldset>
        <legend>{t('comp_series_rule')}</legend>
        <label class="inline">
          <input type="radio" name="rule" value="band" bind:group={rule} />
          {t('comp_series_rule_by_band')}
        </label>
        <label class="inline">
          <input type="radio" name="rule" value="top" bind:group={rule} />
          {t('comp_series_rule_by_top')}
        </label>
      </fieldset>
      {#if rule === 'band'}
        <label>
          {t('comp_series_lowest_band')}
          <select bind:value={band}>
            {#each MEDAL_BANDS as b (b)}<option value={b}>{t(`comp_exh_band_${b}`)}</option>{/each}
          </select>
        </label>
      {:else}
        <label>
          {t('comp_series_top_n')}
          <input type="number" min="1" max={SERIES_LIMITS.topMax} step="1" bind:value={top} />
        </label>
      {/if}
      <button type="submit" disabled={busy}>{t('comp_series_make_code')}</button>
    </form>
  </section>

  <section class="card" aria-labelledby="series-feeds">
    <h2 id="series-feeds">{t('comp_series_feeds')}</h2>
    {#if s.feeds}
      <div data-testid="feeds">
        <p>
          <strong>{s.feeds.event}</strong> · {roundName(s.feeds)} · {ruleText(t, s.feeds)}
        </p>
        {@render projects(s.feeds, true)}
        <button
          type="button"
          class="secondary"
          disabled={busy}
          onclick={() => s?.feeds && remove(s.feeds)}
        >
          {t('comp_series_remove')}
        </button>
      </div>
    {:else if !s.exhibition}
      <p class="muted">{t('comp_series_needs_exhibition')}</p>
    {:else}
      <p>{t('comp_series_feeds_intro')}</p>
      <form onsubmit={join}>
        <label>
          {t('comp_series_code')}
          <input type="text" maxlength="8" autocomplete="off" bind:value={code} />
        </label>
        <button type="submit" disabled={busy}>{t('comp_series_link')}</button>
      </form>
    {/if}
  </section>
  <p class="muted">{t('comp_series_carry_later')}</p>
{/if}
<p><a href="../">{t('comp_svc_back_link')}</a></p>

<style>
  .code {
    letter-spacing: 0.1em;
  }
  .round {
    margin-block-end: 1rem;
  }
  .inline {
    display: inline-flex;
    gap: 0.25rem;
    margin-inline-end: 1rem;
  }
  .chip {
    margin-inline-start: 0.5rem;
    font-weight: 600;
  }
</style>
