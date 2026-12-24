<script lang="ts">
  // Event builder EV-88 (EV-SF-b2): project judging in the offline judge app. A judge of an event
  // with an exhibition picks a project and scores it with the event's rubric. The projects and
  // rubric are kept on the phone and each project's scores wait there until the database has them
  // (score_stand), so a hall without internet works. The database checks every rule again: the
  // judge, the ranges, and that results are neither locked nor published. With the document
  // checklist (EV-89, EV-SF-c1) the judge sees which documents the project brought, as ticked at
  // project approval, and which it handed in before the event with its abstract (EV-SF-c2).
  import { onMount } from 'svelte';
  import { browserClient } from '../account/client';
  import {
    documentName,
    documentSummary,
    type Exhibition,
    maxMark
  } from '../competitions/exhibition';
  import {
    dropStandScore,
    judgeable,
    judgeForm,
    keepExhibition,
    keepStandScore,
    keptExhibition,
    sendStandScores,
    type StandScore,
    standScore,
    standState,
    waitingStandScores
  } from '../competitions/project-judging';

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

  let ex = $state<Exhibition | null>(null);
  let fromPhone = $state(false);
  let waiting = $state<StandScore[]>([]);
  let stand = $state('');
  let form = $state<Record<string, string>>({});
  let message = $state('');
  let error = $state('');
  let busy = $state(false);

  const chosen = $derived(ex?.stands.find((s) => s.id === stand) ?? null);
  const docs = $derived(
    ex?.docs_on && ex.documents?.length && chosen?.docs
      ? documentSummary(ex.documents, chosen.docs)
      : null
  );
  // EV-SF-c2: the documents the project handed in before the event (pages are opened on the
  // exhibition; the abstract is read here).
  const handedDocs = $derived(
    ex?.docs_on && chosen?.handed ? (ex.documents ?? []).filter((d) => chosen.handed?.[d.id]) : []
  );
  const total = $derived(
    ex
      ? ex.criteria.reduce((n, c) => {
          const v = Number(String(form[c.id] ?? '').trim());
          return n + (Number.isFinite(v) ? v : 0);
        }, 0)
      : 0
  );
  const nameOf = (sid: string) => ex?.stands.find((s) => s.id === sid)?.name ?? '';

  function refresh() {
    waiting = waitingStandScores(store(), id);
    const kept = keptExhibition(store(), id);
    if (fromPhone && kept) ex = kept;
  }

  function pick(sid: string) {
    stand = sid;
    const s = ex?.stands.find((x) => x.id === sid);
    form = s && ex ? judgeForm(s, ex.criteria, waiting) : {};
  }

  async function send() {
    const s = await client.session().catch(() => null);
    if (!s) {
      message = t('comp_judge_sign_in');
      return;
    }
    busy = true;
    const r = await sendStandScores(store(), id, s.accessToken, fetch);
    busy = false;
    if (ex && r.sent > 0) {
      // The sent scores are now the judge's own (kept on the phone by sendStandScores).
      const kept = keptExhibition(store(), id);
      if (kept) {
        const mine = Object.fromEntries(kept.stands.map((x) => [x.id, x.my_scores]));
        ex = { ...ex, stands: ex.stands.map((x) => ({ ...x, my_scores: mine[x.id] ?? null })) };
      }
    }
    refresh();
    if (r.signedOut) message = t('comp_judge_sign_in');
    else if (r.sent > 0) message = `${t('comp_judge_sent')} ${r.sent}`;
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (!ex || !chosen) return;
    const score = standScore(id, chosen.id, form, ex.criteria);
    if (!score) {
      error = t('comp_pj_bad');
      return;
    }
    if (!keepStandScore(store(), score)) {
      error = t('comp_judge_full');
      return;
    }
    message = `${t('comp_judge_saved')} ${chosen.name}`;
    stand = '';
    form = {};
    refresh();
    void send();
  }

  function remove(sid: string) {
    dropStandScore(store(), sid);
    refresh();
  }

  onMount(() => {
    void (async () => {
      try {
        const row = await client.rpc<Exhibition | null>('exhibition', { p_comp: id });
        ex = row;
        if (row && judgeable(row)) keepExhibition(store(), row);
      } catch {
        ex = keptExhibition(store(), id);
        fromPhone = ex !== null;
      }
      refresh();
      void send();
    })();
    const online = () => void send();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

{#if ex && ex.on && ex.can_judge && ex.criteria.length > 0}
  <section class="projects" aria-labelledby="pj-title">
    <h3 id="pj-title">{t('comp_pj_title')}</h3>
    {#if fromPhone}<p class="muted">{t('comp_pj_offline')}</p>{/if}
    {#if message}<p role="status">{message}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if !judgeable(ex)}
      <p>{t('comp_pj_closed')}</p>
    {:else}
      <p>{t('comp_pj_intro')}</p>
      <ul role="list" class="list">
        {#each ex.stands as s (s.id)}
          {@const state = standState(s, waiting)}
          <li>
            <button
              type="button"
              class="pick"
              aria-pressed={stand === s.id}
              onclick={() => pick(s.id)}
            >
              <span>{s.name}{s.place ? ` · ${s.place}` : ''}</span>
              <span class={state === 'problem' ? 'error' : 'muted'}>
                {t(`comp_pj_state_${state}`)}
              </span>
            </button>
          </li>
        {/each}
      </ul>

      {#if chosen}
        <form onsubmit={save}>
          <h4>{chosen.name}</h4>
          {#if chosen.about}<p>{chosen.about}</p>{/if}
          {#if docs}
            <p data-testid="pj-docs">
              {[
                `${t('comp_doc_summary')}: ${docs.present} / ${docs.needed}`,
                docs.missing.length
                  ? `${t('comp_doc_missing_list')}: ${docs.missing.map((d) => documentName(t, d)).join(', ')}`
                  : '',
                docs.unchecked ? `${docs.unchecked} ${t('comp_doc_waiting')}` : ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          {/if}
          {#if handedDocs.length}
            <p data-testid="pj-handed">
              {t('comp_doc_handed_count')}: {handedDocs.map((d) => documentName(t, d)).join(', ')}
            </p>
            {#each handedDocs as d (d.id)}
              {@const abstract = chosen.handed?.[d.id]?.abstract}
              {#if abstract}<blockquote class="abstract">{abstract}</blockquote>{/if}
            {/each}
          {/if}
          {#each ex.criteria as c (c.id)}
            <label for={`pj-${c.id}`}>{c.name} (0–{c.max_points})</label>
            <input
              id={`pj-${c.id}`}
              type="number"
              inputmode="numeric"
              min="0"
              max={c.max_points}
              step="1"
              bind:value={form[c.id]}
            />
          {/each}
          <p>{t('comp_judge_total')} <strong>{total} / {maxMark(ex.criteria)}</strong></p>
          <button type="submit" class="big">{t('comp_pj_save')}</button>
        </form>
      {/if}
    {/if}

    {#if waiting.length > 0}
      <h4>{t('comp_judge_waiting')}: {waiting.length}</h4>
      <button type="button" disabled={busy} onclick={() => void send()}>
        {t('comp_judge_send')}
      </button>
      <ul role="list">
        {#each waiting.filter((w) => w.problem) as w (w.stand)}
          <li class="error">
            {nameOf(w.stand)}: {w.problem}
            <button type="button" onclick={() => remove(w.stand)}>{t('comp_team_remove')}</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .projects {
    display: grid;
    gap: var(--space-2);
    max-width: 28rem;
    margin-block: var(--space-3);
  }
  .list {
    display: grid;
    gap: var(--space-1);
    padding: 0;
    margin: 0;
    list-style: none;
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
    width: 100%;
    text-align: start;
  }
  .pick[aria-pressed='true'] {
    outline: 3px solid var(--color-focus);
  }
  form {
    display: grid;
    gap: var(--space-2);
  }
  input {
    font: inherit;
    padding: 0.6rem;
    min-height: 44px;
    border: 1px solid var(--color-control);
    border-radius: var(--radius);
  }
  button {
    min-height: 44px;
    min-width: 44px;
  }
  .big {
    font-size: 1.25rem;
    min-height: 64px;
  }
  .abstract {
    margin: 0.5rem 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
