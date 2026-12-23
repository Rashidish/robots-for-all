<script lang="ts">
  // Event builder EV-58 (EV-k3a; migration 0296): an event's exhibition on
  // /competitions/exhibition/?c=<id>. Anyone who can see the event sees its stands; the results
  // once the organiser publishes them. Adults vote for the people's choice with a pass checked in
  // at the event (one vote per pass, never for their own team's stand); judges score each stand
  // with the organiser's rubric; the organiser adds stands and criteria, opens the vote and
  // publishes. The database checks every change. Medal bands (EV-87, EV-SF-a; migration 0410):
  // the organiser sets the bands on the final mark and whether results show bands only. The
  // project judging rubric (EV-88, EV-SF-b1; migration 0411): the organiser puts the reviewed
  // rubric in place and weighs each criterion; the chief judge moderates marks and locks results.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    bandForm,
    bandsPayload,
    byBand,
    type Exhibition,
    maxMark,
    mayVoteFor,
    moderationPayload,
    peoplesChoice,
    projectRubric,
    ranked,
    scoreForm,
    scorePayload,
    type Stand,
    type VotingPass,
    weightPayload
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
  let bands = $state(bandForm([]));
  let bandsOnly = $state(false);
  let weights = $state<Record<string, string>>({});
  let moderated = $state<Record<string, string>>({});

  const top = $derived(ranked(ex?.stands ?? []));
  const choice = $derived(peoplesChoice(ex?.stands ?? []));
  const showResults = $derived(!!ex && (ex.published || ex.can_edit));
  const banded = $derived(byBand(ex?.stands ?? [], ex?.bands ?? []));
  const bandName = (kind: string | null) => (kind ? t(`comp_exh_band_${kind}`) : '');
  /** A stand's mark as shown: its final percentage with the rubric on, else its points. */
  const markText = (s: Stand) =>
    ex?.rubric_on && s.percent != null
      ? `${s.percent}%`
      : `${s.mark} / ${maxMark(ex?.criteria ?? [])}`;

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
      bands = bandForm(e.bands ?? []);
      bandsOnly = e.bands_only ?? false;
      weights = Object.fromEntries(e.criteria.map((c) => [c.id, String(c.weight ?? '')]));
      moderated = Object.fromEntries(
        e.stands.map((s) => [s.id, s.moderated == null ? '' : String(s.moderated)])
      );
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

  async function saveBands(none: boolean) {
    const p = none ? [] : bandsPayload(bands);
    if (!p) {
      error = t('comp_exh_bands_bad');
      return;
    }
    await run(
      () =>
        client.rpc('save_medal_bands', {
          p_comp: id,
          p_bands: p,
          p_bands_only: bandsOnly && p.length > 0
        }),
      t('comp_exh_bands_saved')
    );
  }

  async function saveWeight(criterion: string) {
    const w = weightPayload(weights[criterion] ?? '');
    if (w === undefined) {
      error = t('comp_exh_weight_bad');
      return;
    }
    await run(
      () => client.rpc('set_criterion_weight', { p_comp: id, p_id: criterion, p_weight: w }),
      t('comp_exh_weight_saved')
    );
  }

  async function saveModerated(e: SubmitEvent, s: Stand) {
    e.preventDefault();
    const m = moderationPayload(moderated[s.id] ?? '');
    if (m === undefined) {
      error = t('comp_exh_moderate_bad');
      return;
    }
    await run(
      () => client.rpc('moderate_stand', { p_stand: s.id, p_percent: m }),
      t('comp_exh_moderated_saved')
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
      {#if ex.locked}<p class="card" data-testid="exh-locked">{t('comp_exh_locked_note')}</p>{/if}

      {#if showResults && (top.length || choice.length || banded.length)}
        <section class="card" aria-labelledby="exh-results-title" data-testid="exh-results">
          <h3 id="exh-results-title">{t('comp_exh_results')}</h3>
          {#if !ex.published}<p class="muted">{t('comp_exh_not_published')}</p>{/if}
          {#if top.length}
            <ol class="plain">
              {#each top as r (r.stand.id)}
                <li>
                  {r.place}. {r.stand.name} · {markText(r.stand)}
                  {#if r.stand.band}<span>· <strong>{bandName(r.stand.band)}</strong></span>{/if}
                </li>
              {/each}
            </ol>
          {:else if banded.length}
            <dl class="bands" data-testid="exh-bands">
              {#each banded as g (g.kind)}
                <dt>{bandName(g.kind)}</dt>
                <dd>{g.stands.map((s) => s.name).join(', ')}</dd>
              {/each}
            </dl>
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

              {#if ex.can_moderate && !ex.published}
                <form
                  class="scores"
                  onsubmit={(e) => saveModerated(e, s)}
                  data-testid="exh-moderate"
                >
                  <p>
                    {t('comp_exh_average')}: {s.average == null ? '–' : `${s.average}%`} ·
                    {t('comp_exh_final')}: {s.percent == null ? '–' : `${s.percent}%`}
                  </p>
                  {#if !ex.locked}
                    <label class="field">
                      {t('comp_exh_moderated')}
                      <input inputmode="decimal" bind:value={moderated[s.id]} />
                    </label>
                    <button type="submit" disabled={busy}>{t('comp_exh_moderate_save')}</button>
                  {/if}
                </form>
              {/if}

              {#if ex.can_judge && ex.criteria.length && !ex.published && !ex.locked && scores[s.id]}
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

      {#if ex.can_moderate}
        <section class="card" aria-labelledby="exh-chief-title" data-testid="exh-chief">
          <h3 id="exh-chief-title">{t('comp_exh_chief')}</h3>
          <p class="muted">{t('comp_exh_chief_about')}</p>
          <button
            type="button"
            disabled={busy}
            onclick={() =>
              run(
                () => client.rpc('lock_rubric_results', { p_comp: id, p_lock: !ex?.locked }),
                ex?.locked ? t('comp_exh_unlocked') : t('comp_exh_locked')
              )}
          >
            {ex.locked ? t('comp_exh_unlock') : t('comp_exh_lock')}
          </button>
        </section>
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
                  {c.name} (0–{c.max_points}{ex.rubric_on
                    ? `, ${t('comp_exh_weight_short')} ${c.weight ?? c.max_points}`
                    : ''})
                  {#if ex.rubric_on && !ex.locked}
                    <label class="field">
                      {t('comp_exh_weight')}
                      <input
                        type="number"
                        min="1"
                        max="100"
                        inputmode="numeric"
                        bind:value={weights[c.id]}
                      />
                    </label>
                    <button type="button" disabled={busy} onclick={() => saveWeight(c.id)}>
                      {t('comp_exh_weight_save')}
                    </button>
                  {/if}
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
          {#if ex.rubric_on && !ex.locked}
            <p class="muted">{t('comp_exh_rubric_use_about')}</p>
            <button
              type="button"
              disabled={busy}
              data-testid="exh-use-rubric"
              onclick={() =>
                run(
                  () =>
                    client.rpc('apply_project_rubric', {
                      p_comp: id,
                      p_criteria: projectRubric(t)
                    }),
                  t('comp_exh_rubric_used')
                )}
            >
              {t('comp_exh_rubric_use')}
            </button>
          {/if}
        </section>

        {#if ex.bands_on}
          <form
            class="card"
            onsubmit={(e) => {
              e.preventDefault();
              void saveBands(false);
            }}
            aria-labelledby="exh-bands-title"
            data-testid="exh-bands-form"
          >
            <h3 id="exh-bands-title">{t('comp_exh_bands')}</h3>
            <p class="muted">{t('comp_exh_bands_about')}</p>
            {#each bands as b (b.kind)}
              <div class="row-item">
                <label>
                  <input type="checkbox" bind:checked={b.on} />
                  {bandName(b.kind)}
                </label>
                <label class="field">
                  {bandName(b.kind)}
                  {t('comp_exh_band_from')}
                  <input
                    type="number"
                    min="1"
                    max="100"
                    inputmode="numeric"
                    disabled={!b.on}
                    bind:value={b.min}
                  />
                </label>
              </div>
            {/each}
            <label>
              <input type="checkbox" bind:checked={bandsOnly} />
              {t('comp_exh_bands_only')}
            </label>
            <div class="actions">
              <button type="submit" disabled={busy}>{t('comp_exh_bands_save')}</button>
              {#if ex.bands.length}
                <button type="button" disabled={busy} onclick={() => saveBands(true)}>
                  {t('comp_exh_bands_none')}
                </button>
              {/if}
            </div>
          </form>
        {/if}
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
  .bands dt {
    font-weight: 700;
  }
  .bands dd {
    margin: 0 0 var(--space-2);
  }
  .row-item {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
