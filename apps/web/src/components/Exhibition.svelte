<script lang="ts">
  // Event builder EV-58 (EV-k3a; migration 0296): an event's exhibition on
  // /competitions/exhibition/?c=<id>. Anyone who can see the event sees its stands; the results
  // once the organiser publishes them. Adults vote for the people's choice with a pass checked in
  // at the event (one vote per pass, never for their own team's stand); judges score each stand
  // with the organiser's rubric; the organiser adds stands and criteria, opens the vote and
  // publishes. The database checks every change.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    bandLabel,
    type BandRow,
    bandRows,
    bandsPayload,
    byBand,
    DEFAULT_MEDAL_BANDS,
    type Exhibition,
    MEDAL_KINDS,
    MEDAL_LIMITS,
    maxMark,
    mayVoteFor,
    peoplesChoice,
    ranked,
    scoreForm,
    scorePayload,
    type Stand,
    type VotingPass
  } from '../competitions/exhibition';
  import { dbCall } from '../competitions/tickets';

  interface Props {
    labels: Record<string, string>;
  }
  let { labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();

  let id = $state('');
  let ex = $state<Exhibition | null>(null);
  let passes = $state<VotingPass[]>([]);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let scores = $state<Record<string, Record<string, string>>>({});
  let standForm = $state({ name: '', place: '', about: '', team: '' });
  let crit = $state({ name: '', max: '5' });
  let bands = $state<BandRow[]>([]);
  let bandsOnly = $state(false);

  const top = $derived(ranked(ex?.stands ?? []));
  const choice = $derived(peoplesChoice(ex?.stands ?? []));
  const showResults = $derived(!!ex && (ex.published || ex.can_edit));
  const medals = $derived(ex?.medals ?? null);
  // With bands only, everyone but the organiser gets no marks, so the bands are the results.
  const groups = $derived(medals && !top.length ? byBand(ex?.stands ?? [], medals.bands) : []);
  const bandOf = (s: Stand) =>
    medals && s.band !== null && s.band !== undefined && medals.bands[s.band]
      ? bandLabel(t, medals.bands[s.band])
      : null;

  async function load() {
    try {
      const signedIn = (await client.session().catch(() => null)) !== null;
      ex = signedIn
        ? await client.rpc<Exhibition | null>('exhibition', { p_comp: id })
        : await dbCall<Exhibition | null>('exhibition', { p_comp: id });
      if (!ex) {
        error = t('comp_prog_not_found');
        return;
      }
      const e = ex;
      scores = Object.fromEntries(e.stands.map((s) => [s.id, scoreForm(s, e.criteria)]));
      if (e.medals) {
        bands = bandRows(e.medals.bands);
        bandsOnly = e.medals.bands_only;
      }
      passes =
        signedIn && e.voting_open
          ? ((await client.rpc<VotingPass[] | null>('my_stand_votes', { p_comp: id })) ?? [])
          : [];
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

  async function saveScores(e: SubmitEvent, s: Stand) {
    e.preventDefault();
    if (!ex) return;
    const p = scorePayload(scores[s.id] ?? {}, ex.criteria);
    if (!p) {
      error = t('comp_exh_score_bad');
      return;
    }
    await run(
      () => client.rpc('score_stand', { p_stand: s.id, p_scores: p }),
      t('comp_exh_scored')
    );
  }

  async function addStand(e: SubmitEvent) {
    e.preventDefault();
    const ok = await run(
      () =>
        client.rpc('save_event_stand', {
          p_comp: id,
          p_id: null,
          p: { ...standForm, team: standForm.team || null }
        }),
      t('comp_exh_stand_saved')
    );
    if (ok) standForm = { name: '', place: '', about: '', team: '' };
  }

  async function addCriterion(e: SubmitEvent) {
    e.preventDefault();
    const ok = await run(
      () =>
        client.rpc('save_stand_criterion', {
          p_comp: id,
          p_id: null,
          p_name: crit.name,
          p_max: Number(crit.max)
        }),
      t('comp_exh_criterion_saved')
    );
    if (ok) crit = { name: '', max: '5' };
  }

  async function saveBands(e: SubmitEvent) {
    e.preventDefault();
    const p = bandsPayload(bands);
    if ('error' in p) {
      error = t(p.error);
      return;
    }
    await run(
      () => client.rpc('set_medal_bands', { p_comp: id, p_bands: p, p_bands_only: bandsOnly }),
      t('comp_medal_saved')
    );
  }

  onMount(() => {
    const asked = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(asked)) {
      error = t('comp_tkt_no_event');
      return;
    }
    id = asked;
    void load();
  });
</script>

<div class="exhibition">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if ex}
    <h2>{ex.name}</h2>
    {#if !ex.on}
      <p class="muted">{t('comp_exh_off')}</p>
    {:else}
      {#if ex.voting_open}<p class="card">{t('comp_exh_voting_open')}</p>{/if}

      {#if showResults && (top.length || groups.length || choice.length)}
        <section class="card" aria-labelledby="exh-results-title" data-testid="exh-results">
          <h3 id="exh-results-title">{t('comp_exh_results')}</h3>
          {#if !ex.published}<p class="muted">{t('comp_exh_not_published')}</p>{/if}
          {#if top.length}
            <ol class="plain">
              {#each top as r (r.stand.id)}
                <li>
                  {r.place}. {r.stand.name} · {r.stand.mark} / {maxMark(ex.criteria)}
                  {#if medals && r.stand.percent !== null && r.stand.percent !== undefined}
                    ({r.stand.percent}%){/if}
                  {#if bandOf(r.stand)}· <strong>{bandOf(r.stand)}</strong>{/if}
                </li>
              {/each}
            </ol>
          {:else if groups.length}
            <ul class="plain" data-testid="exh-bands">
              {#each groups as g, i (i)}
                <li>
                  <strong>{g.band ? bandLabel(t, g.band) : t('comp_medal_none')}:</strong>
                  {g.stands.map((s) => s.name).join(', ')}
                </li>
              {/each}
            </ul>
          {/if}
          {#if choice.length}
            <p>
              <strong>{t('comp_exh_peoples_choice')}:</strong>
              {choice.map((s) => s.name).join(', ')} ({choice[0]?.votes})
            </p>
          {/if}
        </section>
      {/if}

      {#if ex.stands.length === 0}
        <p class="muted">{t('comp_exh_none')}</p>
      {:else}
        <ul class="plain stands" data-testid="stands">
          {#each ex.stands as s (s.id)}
            <li class="card">
              <h3>{s.name}</h3>
              {#if s.place || s.team}
                <p class="muted">{[s.place, s.team].filter(Boolean).join(' · ')}</p>
              {/if}
              {#if s.about}<p>{s.about}</p>{/if}

              {#if ex.voting_open && passes.length}
                <div class="actions">
                  {#each passes.filter((p) => mayVoteFor(p, s)) as p (p.pass)}
                    <button
                      type="button"
                      disabled={busy || p.stand === s.id}
                      aria-pressed={p.stand === s.id}
                      onclick={() =>
                        run(
                          () => client.rpc('vote_stand', { p_stand: s.id, p_pass: p.pass }),
                          t('comp_exh_voted')
                        )}
                    >
                      {p.stand === s.id ? t('comp_exh_your_vote') : t('comp_exh_vote')} ({p.label})
                    </button>
                  {/each}
                </div>
              {/if}

              {#if ex.can_judge && ex.criteria.length && !ex.published && scores[s.id]}
                <form class="scores" onsubmit={(e) => saveScores(e, s)}>
                  <fieldset>
                    <legend>{t('comp_exh_your_scores')}</legend>
                    {#each ex.criteria as c (c.id)}
                      <label class="field">
                        {c.name} (0–{c.max_points})
                        <input
                          type="number"
                          min="0"
                          max={c.max_points}
                          inputmode="numeric"
                          bind:value={scores[s.id][c.id]}
                        />
                      </label>
                    {/each}
                  </fieldset>
                  <button type="submit" disabled={busy}>{t('comp_exh_score_save')}</button>
                </form>
              {/if}

              {#if ex.can_edit}
                <button
                  type="button"
                  disabled={busy}
                  onclick={() =>
                    run(
                      () => client.rpc('delete_event_stand', { p_comp: id, p_id: s.id }),
                      t('comp_prog_deleted')
                    )}
                >
                  {t('comp_prog_delete')}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if ex.voting_open && !passes.length}
        <p class="muted">{t('comp_exh_vote_how')}</p>
      {/if}

      {#if ex.can_edit}
        <section class="card" aria-labelledby="exh-run-title">
          <h3 id="exh-run-title">{t('comp_exh_run')}</h3>
          <div class="actions">
            {#if !ex.published}
              <button
                type="button"
                disabled={busy}
                onclick={() =>
                  run(
                    () =>
                      client.rpc('set_peoples_choice', { p_comp: id, p_open: !ex?.voting_open }),
                    ex?.voting_open ? t('comp_exh_vote_closed') : t('comp_exh_vote_opened')
                  )}
              >
                {ex.voting_open ? t('comp_exh_vote_close') : t('comp_exh_vote_open')}
              </button>
            {/if}
            <button
              type="button"
              disabled={busy}
              onclick={() =>
                run(
                  () => client.rpc('publish_stand_results', { p_comp: id, p_on: !ex?.published }),
                  ex?.published ? t('comp_exh_unpublished') : t('comp_exh_published')
                )}
            >
              {ex.published ? t('comp_exh_unpublish') : t('comp_exh_publish')}
            </button>
          </div>
        </section>

        {#if medals}
          <form class="card" onsubmit={saveBands} aria-labelledby="exh-medal-title">
            <h3 id="exh-medal-title">{t('comp_medal_title')}</h3>
            <p class="muted">{t('comp_medal_about')}</p>
            {#each bands as b, i (i)}
              <fieldset>
                <legend>{t('comp_medal_band')} {i + 1}</legend>
                <label class="field">
                  {t('comp_medal_kind')}
                  <select bind:value={b.kind}>
                    {#each MEDAL_KINDS as k (k)}<option value={k}>
                        {t(`comp_medal_${k}`)}
                      </option>{/each}
                  </select>
                </label>
                {#if b.kind === 'own'}
                  <label class="field">
                    {t('comp_medal_name')}
                    <input bind:value={b.name} maxlength={MEDAL_LIMITS.name} required />
                  </label>
                {/if}
                <label class="field">
                  {t('comp_medal_min')}
                  <input type="number" min="0" max="100" inputmode="numeric" bind:value={b.min} />
                </label>
                <button
                  type="button"
                  disabled={busy || bands.length <= 1}
                  onclick={() => (bands = bands.filter((_, j) => j !== i))}
                >
                  {t('comp_medal_remove')}
                </button>
              </fieldset>
            {/each}
            <div class="actions">
              <button
                type="button"
                disabled={busy || bands.length >= MEDAL_LIMITS.bands}
                onclick={() => (bands = [...bands, { kind: 'own', name: '', min: '' }])}
              >
                {t('comp_medal_add')}
              </button>
              <button
                type="button"
                disabled={busy}
                onclick={() => (bands = bandRows(DEFAULT_MEDAL_BANDS))}
              >
                {t('comp_medal_defaults')}
              </button>
            </div>
            <label class="check">
              <input type="checkbox" bind:checked={bandsOnly} />
              {t('comp_medal_bands_only')}
            </label>
            <button type="submit" disabled={busy}>{t('comp_medal_save')}</button>
          </form>
        {/if}

        <form class="card" onsubmit={addStand} aria-labelledby="exh-stand-title">
          <h3 id="exh-stand-title">{t('comp_exh_add_stand')}</h3>
          <label class="field">
            {t('comp_exh_stand_name')}
            <input bind:value={standForm.name} maxlength="80" required />
          </label>
          <label class="field">
            {t('comp_exh_stand_place')}
            <input bind:value={standForm.place} maxlength="30" />
          </label>
          {#if ex.teams.length}
            <label class="field">
              {t('comp_exh_stand_team')}
              <select bind:value={standForm.team}>
                <option value="">{t('comp_exh_no_team')}</option>
                {#each ex.teams as tm (tm.id)}<option value={tm.id}>{tm.name}</option>{/each}
              </select>
            </label>
          {/if}
          <label class="field">
            {t('comp_exh_stand_about')}
            <textarea bind:value={standForm.about} maxlength="300" rows="2"></textarea>
          </label>
          <button type="submit" disabled={busy}>{t('comp_exh_stand_add')}</button>
        </form>

        <section class="card" aria-labelledby="exh-rubric-title">
          <h3 id="exh-rubric-title">{t('comp_exh_rubric')}</h3>
          {#if ex.criteria.length}
            <ul class="plain">
              {#each ex.criteria as c (c.id)}
                <li class="row-item">
                  {c.name} (0–{c.max_points})
                  <button
                    type="button"
                    disabled={busy}
                    onclick={() =>
                      run(
                        () => client.rpc('delete_stand_criterion', { p_comp: id, p_id: c.id }),
                        t('comp_prog_deleted')
                      )}
                  >
                    {t('comp_prog_delete')}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <form onsubmit={addCriterion}>
            <label class="field">
              {t('comp_exh_criterion_name')}
              <input bind:value={crit.name} maxlength="60" required />
            </label>
            <label class="field">
              {t('comp_exh_criterion_max')}
              <input type="number" min="1" max="20" inputmode="numeric" bind:value={crit.max} />
            </label>
            <button type="submit" disabled={busy}>{t('comp_exh_criterion_add')}</button>
          </form>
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
  .stands {
    display: grid;
    gap: var(--space-2);
  }
  .stands h3 {
    margin-block: 0 0.25rem;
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
  }
  input,
  select,
  textarea,
  button {
    min-height: 44px;
    max-width: 100%;
    box-sizing: border-box;
  }
  input,
  select,
  textarea {
    width: 100%;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    margin-block: var(--space-2);
  }
  .check input {
    width: auto;
  }
  .row-item {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
