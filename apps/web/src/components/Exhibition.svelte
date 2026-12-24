<script lang="ts">
  // Event builder EV-58 (EV-k3a; migration 0296): an event's exhibition on
  // /competitions/exhibition/?c=<id>. Anyone who can see the event sees its stands; the results
  // once the organiser publishes them. Adults vote for the people's choice with a pass checked in
  // at the event (one vote per pass, never for their own team's stand); judges score each stand
  // with the organiser's rubric; the organiser adds stands and criteria, opens the vote and
  // publishes. The database checks every change. Medal bands (EV-87, EV-SF-a; migration 0411):
  // the organiser sets the bands on the final mark and whether results show bands only. The
  // project rubric (EV-88, EV-SF-b1; migration 0412): the organiser starts from the template or
  // their own criteria and weighs them, and chooses the judges' average or moderated marks; the
  // head judge moderates and locks. The document checklist (EV-89, EV-SF-c1; migration 0421):
  // the organiser picks the documents each project brings; the organiser and judges tick each
  // present, missing or not needed at project approval, beside what each project handed in before
  // the event (EV-SF-c2; migration 0425). Levels that feed the next one (EV-90, EV-SF-d1;
  // migration 0426): the organiser marks the round and how projects go through, and may choose
  // by hand; who goes through shows with the results.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import {
    bandForm,
    bandsPayload,
    byBand,
    documentForm,
    documentName,
    documentsPayload,
    ROUND_LEVELS,
    roundForm,
    roundPayload,
    type EventDocument,
    type Exhibition,
    maxMark,
    mayVoteFor,
    moderationPayload,
    peoplesChoice,
    percent,
    ranked,
    rubricTemplate,
    scoreForm,
    scorePayload,
    type Stand,
    type VotingPass,
    weighted,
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
  let mode = $state<'average' | 'moderated'>('average');
  let moderation = $state<Record<string, string>>({});
  let docForm = $state(documentForm([]));
  let round = $state(roundForm(null, null));
  let ownDoc = $state('');

  const top = $derived(ranked(ex?.stands ?? []));
  const choice = $derived(peoplesChoice(ex?.stands ?? []));
  const showResults = $derived(!!ex && (ex.published || ex.can_edit));
  const banded = $derived(byBand(ex?.stands ?? [], ex?.bands ?? []));
  const bandName = (kind: string | null) => (kind ? t(`comp_exh_band_${kind}`) : '');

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
      weights = Object.fromEntries(
        e.criteria.map((c) => [
          c.id,
          c.weight === null || c.weight === undefined ? '' : String(c.weight)
        ])
      );
      mode = e.rubric_mode ?? 'average';
      docForm = documentForm(e.documents ?? []);
      round = roundForm(e.round_level, e.go_through);
      moderation = Object.fromEntries(
        e.stands.map((s) => [
          s.id,
          s.moderated === null || s.moderated === undefined ? '' : String(Number(s.moderated))
        ])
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
      error = t('comp_rub_weight_bad');
      return;
    }
    await run(
      () => client.rpc('save_criterion_weight', { p_comp: id, p_id: criterion, p_weight: w }),
      t('comp_rub_weight_saved')
    );
  }

  async function moderate(stand: string, clear: boolean) {
    const p = clear ? null : moderationPayload(moderation[stand] ?? '');
    if (!clear && p === null) {
      error = t('comp_rub_moderate_bad');
      return;
    }
    await run(
      () => client.rpc('moderate_stand', { p_stand: stand, p_percent: p }),
      t('comp_rub_moderated_saved')
    );
  }

  async function saveDocs() {
    const p = documentsPayload(docForm);
    if (!p) {
      error = t('comp_doc_bad');
      return;
    }
    await run(
      () => client.rpc('save_document_checklist', { p_comp: id, p_items: p }),
      t('comp_doc_saved')
    );
  }

  function addOwnDoc(e: SubmitEvent) {
    e.preventDefault();
    const name = ownDoc.trim();
    if (!name) return;
    docForm = [...docForm, { kind: null, name, on: true, where_needed: false }];
    ownDoc = '';
  }

  // EV-SF-c2: the pages handed in, through the files service (signed links for 10 minutes, only
  // for the event's organiser and judges, sees_submission).
  let links = $state<Record<string, string>>({});
  async function showPages(keys: string[]) {
    const s = await client.session().catch(() => null);
    if (!s) return;
    try {
      const res = await fetch('/files/links', {
        method: 'POST',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ keys })
      });
      const body = (await res.json()) as { links?: Record<string, string> };
      links = { ...links, ...(body.links ?? {}) };
    } catch {
      error = t('comp_doc_pages_offline');
    }
  }

  // EV-SF-d1: the round and who goes through to the next one.
  async function saveRound(e: SubmitEvent) {
    e.preventDefault();
    const p = roundPayload(round);
    if (!p) {
      error = t('comp_round_bad');
      return;
    }
    await run(
      () => client.rpc('save_event_round', { p_comp: id, p_level: p.level, p_rule: p.rule }),
      t('comp_round_saved')
    );
  }

  async function setGoes(stand: string, value: string) {
    await run(
      () =>
        client.rpc('set_stand_goes_through', {
          p_stand: stand,
          p_goes: value === '' ? null : value === 'yes'
        }),
      t('comp_round_hand_saved')
    );
  }

  async function tickDoc(stand: string, d: EventDocument, state: string) {
    await run(
      () =>
        client.rpc('tick_stand_document', {
          p_stand: stand,
          p_document: d.id,
          p_state: state || null
        }),
      t('comp_doc_ticked')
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
      {#if ex.locked}<p class="card" data-testid="rub-locked">{t('comp_rub_locked')}</p>{/if}

      {#if showResults && (top.length || choice.length || banded.length)}
        <section class="card" aria-labelledby="exh-results-title" data-testid="exh-results">
          <h3 id="exh-results-title">{t('comp_exh_results')}</h3>
          {#if !ex.published}<p class="muted">{t('comp_exh_not_published')}</p>{/if}
          {#if top.length}
            <ol class="plain">
              {#each top as r (r.stand.id)}
                <li>
                  {r.place}. {r.stand.name} ·
                  {#if ex.rubric_on && r.stand.final !== null && r.stand.final !== undefined}
                    {percent(r.stand.final)}
                  {:else}
                    {r.stand.mark} / {maxMark(ex.criteria)}
                  {/if}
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

      {#if ex.can_judge && ex.criteria.length && ex.stands.length && !ex.published && !ex.locked}
        <!-- Judging in a hall without internet: the judge app keeps the projects (EV-SF-b2). -->
        <p><a href={`../judge/?c=${id}`}>{t('comp_pj_open')}</a></p>
      {/if}

      {#if ex.docs_on && ex.documents?.length}
        <section class="card" aria-labelledby="doc-list-title" data-testid="doc-list">
          <h3 id="doc-list-title">{t('comp_doc_list')}</h3>
          <ul>
            {#each ex.documents as d (d.id)}
              <li>
                {d.where_needed
                  ? `${documentName(t, d)} (${t('comp_doc_where_needed').toLowerCase()})`
                  : documentName(t, d)}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if ex.round_on && ex.round_level}
        <p class="muted" data-testid="round-level">{t(`comp_round_level_${ex.round_level}`)}</p>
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
              {#if ex.round_on && s.goes}
                <p class="goes" data-testid="goes-through">{t('comp_round_goes')}</p>
              {/if}
              {#if ex.round_on && ex.can_edit && ex.go_through}
                <label class="row-item">
                  <span>{t('comp_round_hand')}</span>
                  <select
                    value={s.goes_set ? (s.goes ? 'yes' : 'no') : ''}
                    disabled={busy}
                    onchange={(e) => setGoes(s.id, e.currentTarget.value)}
                  >
                    <option value="">{t('comp_round_hand_rule')}</option>
                    <option value="yes">{t('comp_round_hand_yes')}</option>
                    <option value="no">{t('comp_round_hand_no')}</option>
                  </select>
                </label>
              {/if}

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

              {#if ex.docs_on && ex.documents?.length && s.docs}
                <fieldset class="docs" data-testid="doc-ticks">
                  <legend>{t('comp_doc_approval')}</legend>
                  {#each ex.documents as d (d.id)}
                    <label class="row-item">
                      <span>{documentName(t, d)}</span>
                      <select
                        value={s.docs[d.id] ?? ''}
                        disabled={busy}
                        onchange={(e) => tickDoc(s.id, d, e.currentTarget.value)}
                      >
                        <option value="">{t('comp_doc_s_none')}</option>
                        <option value="present">{t('comp_doc_s_present')}</option>
                        <option value="missing">{t('comp_doc_s_missing')}</option>
                        {#if d.where_needed}
                          <option value="not_needed">{t('comp_doc_s_not_needed')}</option>
                        {/if}
                      </select>
                    </label>
                    {@const h = s.handed?.[d.id]}
                    {#if h}
                      <div class="handed" data-testid="doc-handed">
                        <p class="muted">
                          {t('comp_doc_handed')}: {t('comp_doc_handed_v')}
                          {h.version} · {new Date(h.at).toLocaleString()}
                          {#if h.expected > 0}
                            · {t('comp_doc_pages')}: {h.pages.length}{/if}
                          {#if h.words}
                            · {t('comp_doc_abstract_words')}: {h.words}{/if}
                          {#if h.declared}
                            · {t('comp_doc_declared')}{/if}
                        </p>
                        {#if h.abstract}<blockquote>{h.abstract}</blockquote>{/if}
                        {#if h.pages.length}
                          {#if h.pages.every((k) => links[k])}
                            {#each h.pages as k, n (k)}
                              <img src={links[k]} alt={`${documentName(t, d)} ${n + 1}`} />
                            {/each}
                          {:else}
                            <button type="button" onclick={() => showPages(h.pages)}>
                              {t('comp_doc_show_pages')}
                            </button>
                          {/if}
                        {/if}
                      </div>
                    {/if}
                  {/each}
                </fieldset>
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

      {#if ex.can_moderate && ex.stands.length}
        <section class="card" aria-labelledby="rub-head-title" data-testid="rub-head">
          <h3 id="rub-head-title">{t('comp_rub_head')}</h3>
          <p class="muted">{t('comp_rub_head_about')}</p>
          <ul class="plain">
            {#each ex.stands as s (s.id)}
              <li class="moderate">
                <p>
                  <strong>{s.name}</strong> · {t('comp_rub_computed')}:
                  {s.computed === null || s.computed === undefined ? '–' : percent(s.computed)}
                  ({s.judges ?? 0}
                  {t('comp_rub_judges')}) · {t('comp_rub_final')}: {percent(s.final) || '–'}
                </p>
                {#if ex.rubric_mode === 'moderated' && !ex.locked && (s.judges ?? 0) > 0}
                  <form
                    onsubmit={(e) => {
                      e.preventDefault();
                      void moderate(s.id, false);
                    }}
                  >
                    <label class="field">
                      {t('comp_rub_moderated')}
                      <input inputmode="decimal" maxlength="6" bind:value={moderation[s.id]} />
                    </label>
                    <div class="actions">
                      <button type="submit" disabled={busy}>{t('comp_rub_moderate_save')}</button>
                      {#if s.moderated !== null && s.moderated !== undefined}
                        <button type="button" disabled={busy} onclick={() => moderate(s.id, true)}>
                          {t('comp_rub_moderate_clear')}
                        </button>
                      {/if}
                    </div>
                  </form>
                {/if}
              </li>
            {/each}
          </ul>
          <button
            type="button"
            disabled={busy}
            onclick={() =>
              run(
                () => client.rpc('lock_stand_results', { p_comp: id, p_on: !ex?.locked }),
                ex?.locked ? t('comp_rub_unlocked_done') : t('comp_rub_locked_done')
              )}
          >
            {ex.locked ? t('comp_rub_unlock') : t('comp_rub_lock')}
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
                  {c.name} (0–{c.max_points})
                  {#if ex.rubric_on && !ex.locked}
                    <label class="weight">
                      {t('comp_rub_weight')}
                      <input
                        type="number"
                        min="1"
                        max="100"
                        inputmode="numeric"
                        bind:value={weights[c.id]}
                      />
                    </label>
                    <button type="button" disabled={busy} onclick={() => saveWeight(c.id)}>
                      {t('comp_rub_weight_save')}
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
          {#if ex.rubric_on}
            {#if ex.criteria.length && !weighted(ex.criteria)}
              <p class="muted">{t('comp_rub_weights_missing')}</p>
            {/if}
            {#if !ex.criteria.length}
              <p class="muted">{t('comp_rub_template_about')}</p>
              <button
                type="button"
                disabled={busy}
                data-testid="rub-template"
                onclick={() =>
                  run(
                    () =>
                      client.rpc('save_project_rubric', {
                        p_comp: id,
                        p_criteria: rubricTemplate(t)
                      }),
                    t('comp_rub_template_saved')
                  )}
              >
                {t('comp_rub_use_template')}
              </button>
            {/if}
            {#if !ex.locked}
              <form
                onsubmit={(e) => {
                  e.preventDefault();
                  void run(
                    () => client.rpc('set_rubric_mode', { p_comp: id, p_mode: mode }),
                    t('comp_rub_mode_saved')
                  );
                }}
              >
                <label class="field">
                  {t('comp_rub_mode')}
                  <select bind:value={mode}>
                    <option value="average">{t('comp_rub_mode_average')}</option>
                    <option value="moderated">{t('comp_rub_mode_moderated')}</option>
                  </select>
                </label>
                <button type="submit" disabled={busy}>{t('comp_rub_mode_save')}</button>
              </form>
            {/if}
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

        {#if ex.round_on}
          <form
            class="card"
            onsubmit={saveRound}
            aria-labelledby="round-title"
            data-testid="round-form"
          >
            <h3 id="round-title">{t('comp_round_title')}</h3>
            <p class="muted">{t('comp_round_about')}</p>
            <label class="field">
              {t('comp_round_level')}
              <select bind:value={round.level}>
                <option value="">{t('comp_round_level_none')}</option>
                {#each ROUND_LEVELS as l (l)}
                  <option value={l}>{t(`comp_round_level_${l}`)}</option>
                {/each}
              </select>
            </label>
            <fieldset>
              <legend>{t('comp_round_by')}</legend>
              {#each ['none', 'band', 'top'] as const as by (by)}
                <label>
                  <input type="radio" name="round-by" value={by} bind:group={round.by} />
                  {t(`comp_round_by_${by}`)}
                </label>
              {/each}
            </fieldset>
            {#if round.by === 'band'}
              {#each Object.keys(round.bands) as b (b)}
                <label>
                  <input
                    type="checkbox"
                    bind:checked={round.bands[b as keyof typeof round.bands]}
                  />
                  {bandName(b)}
                </label>
              {/each}
            {:else if round.by === 'top'}
              <label class="field">
                {t('comp_round_top')}
                <input type="number" min="1" max="100" inputmode="numeric" bind:value={round.top} />
              </label>
            {/if}
            <button type="submit" disabled={busy}>{t('comp_round_save')}</button>
          </form>
        {/if}

        {#if ex.docs_on}
          <section class="card" aria-labelledby="doc-title" data-testid="doc-form">
            <h3 id="doc-title">{t('comp_doc_title')}</h3>
            <p class="muted">{t('comp_doc_about')}</p>
            {#each docForm as row, i (row.kind ?? `own-${i}`)}
              <div class="row-item">
                <label>
                  <input type="checkbox" bind:checked={row.on} />
                  {row.kind ? t(`comp_doc_k_${row.kind}`) : row.name}
                </label>
                <label>
                  <input type="checkbox" bind:checked={row.where_needed} disabled={!row.on} />
                  {t('comp_doc_where_needed')}
                </label>
                {#if !row.kind}
                  <button
                    type="button"
                    disabled={busy}
                    onclick={() => (docForm = docForm.filter((_, j) => j !== i))}
                  >
                    {t('comp_doc_remove')}
                  </button>
                {/if}
              </div>
            {/each}
            <form onsubmit={addOwnDoc}>
              <label class="field">
                {t('comp_doc_own')}
                <input bind:value={ownDoc} maxlength="60" />
              </label>
              <button type="submit" disabled={busy}>{t('comp_doc_own_add')}</button>
            </form>
            <button type="button" disabled={busy} onclick={saveDocs}>{t('comp_doc_save')}</button>
          </section>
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
  .weight input {
    width: 6rem;
  }
  .moderate {
    border-block-end: 1px solid var(--color-border);
    padding-block: var(--space-2);
  }
  .docs select {
    width: auto;
  }
  .goes {
    font-weight: 700;
  }
  .handed {
    margin-block-end: var(--space-2);
  }
  .handed img {
    max-width: 100%;
    height: auto;
    display: block;
    margin-block: var(--space-2);
  }
  .handed blockquote {
    margin: var(--space-2) 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .row-item {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
