<script lang="ts">
  // Competitions CPT-4d (spec CP-24 to CP-27) in the judge app: a judge's interview slots, the
  // rubric for each team with private notes (head judges only see them) and feedback the team's
  // teachers get after results (strengths and one next step). Notes wait on the phone until the
  // database has them. Head judges also see the deliberation: every judge's scores side by side,
  // teams far apart flagged, ranked for each award, and choose each award's winner.
  import { onMount } from 'svelte';
  import { AccountError, browserClient } from '../account/client';
  import { hasCardNumber } from '../security/card-numbers';
  import {
    awardLabel,
    CRITERIA,
    type DeliberationRow,
    dropNote,
    type Judging,
    keepNote,
    myInterviews,
    type Note,
    rankFor,
    type Rubric,
    summarise,
    waitingNotes
  } from '../competitions/awards';
  import { venueTime } from '../competitions/eventday';
  import RoleGate from './RoleGate.svelte';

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

  let judging = $state<Judging | null>(null);
  let team = $state('');
  let rubric = $state<Rubric>({ works: 0, design: 0, explain: 0, teamwork: 0 });
  let notes = $state('');
  let strengths = $state('');
  let next = $state('');
  let waiting = $state<Note[]>([]);
  let problems = $state<Record<string, string>>({});
  let message = $state('');
  let busy = $state(false);
  let rows = $state<DeliberationRow[] | null>(null);
  let awardFor = $state('');

  const interviews = $derived(judging ? myInterviews(judging) : []);
  const teams = $derived(judging?.teams ?? []);
  const nameOf = (tid: string) => teams.find((x) => x.id === tid)?.name ?? '';
  const summary = $derived(summarise(rows ?? []));
  const award = $derived(judging?.awards.find((a) => a.id === awardFor) ?? null);
  const ranked = $derived(award ? rankFor(summary, award.criteria) : summary);

  async function load() {
    try {
      const j = await client.rpc<Judging | null>('competition_judging', { p_id: id });
      judging = j && Array.isArray(j.panels) ? j : null;
    } catch {
      judging = null;
    }
    waiting = waitingNotes(store(), id);
  }
  function pick(tid: string) {
    team = tid;
    const n =
      waiting.find((x) => x.team === tid) ?? judging?.mine.find((x) => x.team === tid) ?? null;
    rubric = n ? { ...n.rubric } : { works: 0, design: 0, explain: 0, teamwork: 0 };
    notes = n?.notes ?? '';
    strengths = n?.strengths ?? '';
    next = n?.next_step ?? '';
  }
  async function send() {
    busy = true;
    for (const n of waitingNotes(store(), id)) {
      try {
        await client.rpc('save_judge_note', {
          p_id: id,
          p_team: n.team,
          p_rubric: n.rubric,
          p_notes: n.notes,
          p_strengths: n.strengths,
          p_next: n.next_step
        });
        dropNote(store(), id, n.team);
        problems = Object.fromEntries(Object.entries(problems).filter(([k]) => k !== n.team));
      } catch (err) {
        if (
          err instanceof AccountError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 401
        )
          problems = { ...problems, [n.team]: err.message || t('comp_error') };
        else break; // offline: try again later
      }
    }
    busy = false;
    await load();
  }
  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!team) return;
    const n: Note = {
      team,
      rubric: { ...rubric },
      notes: notes.trim() || null,
      strengths: strengths.trim() || null,
      next_step: next.trim() || null
    };
    // No card numbers in free text (EV-PAY-e1); the database refuses them too.
    if ([n.notes, n.strengths, n.next_step].some(hasCardNumber)) {
      message = t('card_number_refused');
      return;
    }
    if (!keepNote(store(), id, n)) {
      message = t('comp_judge_full');
      return;
    }
    message = `${t('comp_judge_saved')} ${nameOf(team)}`;
    team = '';
    waiting = waitingNotes(store(), id);
    void send();
  }
  const deliberate = async () => {
    busy = true;
    try {
      rows = await client.rpc<DeliberationRow[]>('competition_deliberation', { p_id: id });
    } catch (err) {
      message = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  };
  const decide = async (awardId: string, tid: string) => {
    busy = true;
    try {
      await client.rpc('decide_special_award', { p_award: awardId, p_team: tid || null });
      await load();
    } catch (err) {
      message = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  };

  onMount(() => {
    void load().then(() => (waitingNotes(store(), id).length ? send() : undefined));
    const online = () => void send();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  });
</script>

{#if judging && (judging.panels.length > 0 || judging.awards.length > 0 || judging.interviews.length > 0)}
  <section class="interviews" aria-labelledby="interviews-title">
    <h3 id="interviews-title">{t('comp_notes_title')}</h3>
    {#if message}<p role="status">{message}</p>{/if}
    {#if interviews.length > 0}
      <ol role="list" class="slots">
        {#each interviews as i (`${i.panel}-${i.slot}`)}
          <li>
            <span>{venueTime(i.starts_at)} · {i.name}</span>
            <button type="button" onclick={() => pick(i.team)}>{t('comp_notes_open')}</button>
          </li>
        {/each}
      </ol>
    {/if}
    {#if !judging.confirmed}
      <RoleGate {id} roles={['judge']} {labels}>
        <form onsubmit={save}>
          <label for="notes-team">{t('comp_judge_team')}</label>
          <select
            id="notes-team"
            value={team}
            onchange={(e) => pick(e.currentTarget.value)}
            required
          >
            <option value="">{t('comp_choose')}</option>
            {#each teams as x (x.id)}
              <option value={x.id}>{x.name}</option>
            {/each}
          </select>
          {#if team}
            {#each CRITERIA as k (k)}
              <fieldset>
                <legend>{t(`comp_judge_${k}`)}</legend>
                <div class="points">
                  {#each [0, 1, 2, 3, 4, 5] as p (p)}
                    <label>
                      <input type="radio" name={`note-${k}`} value={p} bind:group={rubric[k]} />
                      {p}
                    </label>
                  {/each}
                </div>
              </fieldset>
            {/each}
            <label for="notes-private">{t('comp_notes_private')}</label>
            <textarea id="notes-private" bind:value={notes} maxlength="1000"></textarea>
            <label for="notes-strengths">{t('comp_notes_strengths')}</label>
            <textarea id="notes-strengths" bind:value={strengths} maxlength="300"></textarea>
            <label for="notes-next">{t('comp_notes_next')}</label>
            <textarea id="notes-next" bind:value={next} maxlength="300"></textarea>
            <p class="muted">{t('comp_notes_help')}</p>
            <button type="submit" class="big">{t('comp_notes_save')}</button>
          {/if}
        </form>
      </RoleGate>
    {/if}
    {#if waiting.length > 0}
      <p>
        {t('comp_judge_waiting')}: {waiting.length}
        <button type="button" disabled={busy} onclick={() => void send()}>
          {t('comp_judge_send')}
        </button>
      </p>
      <ul role="list">
        {#each waiting.filter((n) => problems[n.team]) as n (n.team)}
          <li class="error">
            {nameOf(n.team)}: {problems[n.team]}
            <button
              type="button"
              onclick={() => {
                dropNote(store(), id, n.team);
                waiting = waitingNotes(store(), id);
              }}
            >
              {t('comp_team_remove')}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if judging.head}
      <h3>{t('comp_delib_title')}</h3>
      <button type="button" disabled={busy} onclick={() => void deliberate()}>
        {rows ? t('comp_delib_refresh') : t('comp_delib_open')}
      </button>
      {#if rows}
        {#if judging.awards.length > 0}
          <label for="delib-award">{t('comp_delib_rank_for')}</label>
          <select id="delib-award" bind:value={awardFor}>
            <option value="">{t('comp_delib_all')}</option>
            {#each judging.awards as a (a.id)}
              <option value={a.id}>{awardLabel(t, a.kind, a.name)}</option>
            {/each}
          </select>
        {/if}
        <div class="table-wrap" tabindex="0" role="region" aria-label={t('comp_delib_title')}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('comp_board_team')}</th>
                {#each CRITERIA as k (k)}
                  <th scope="col">{t(`comp_pack_short_${k}`)}</th>
                {/each}
                <th scope="col">{t('comp_delib_judges')}</th>
              </tr>
            </thead>
            <tbody>
              {#each ranked as s (s.team_id)}
                <tr class:flagged={s.flagged}>
                  <th scope="row">
                    {s.team}{#if s.flagged}<br /><small>
                        {t('comp_delib_flag')} ({s.spread})
                      </small>{/if}
                  </th>
                  {#each CRITERIA as k (k)}
                    <td>{s.average[k]}</td>
                  {/each}
                  <td>{s.judges}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <details>
          <summary>{t('comp_delib_each')}</summary>
          <ul role="list">
            {#each rows as r, i (i)}
              <li class="judge-row">
                <strong>{r.team}</strong> · {r.judge}{#if r.panel}&nbsp;({r.panel}){/if}:
                {r.works}/{r.design}/{r.explain}/{r.teamwork} = {r.total}
                {#if r.notes}<br /><small>{t('comp_notes_private')}: {r.notes}</small>{/if}
                {#if r.strengths}<br /><small>
                    {t('comp_notes_strengths')}: {r.strengths}
                  </small>{/if}
                {#if r.next_step}<br /><small>{t('comp_notes_next')}: {r.next_step}</small>{/if}
              </li>
            {/each}
          </ul>
        </details>
      {/if}
      {#if judging.awards.length > 0 && !judging.confirmed}
        <h4>{t('comp_delib_winners')}</h4>
        {#each judging.awards as a (a.id)}
          <label class="winner">
            <span>{awardLabel(t, a.kind, a.name)}</span>
            <select
              value={a.team ?? ''}
              disabled={busy}
              onchange={(e) => void decide(a.id, e.currentTarget.value)}
            >
              <option value="">{t('comp_judging_no_winner')}</option>
              {#each teams as x (x.id)}
                <option value={x.id}>{x.name}</option>
              {/each}
            </select>
          </label>
        {/each}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .interviews {
    margin-block: var(--space-4);
  }
  form {
    display: grid;
    gap: var(--space-2);
  }
  .slots,
  ul {
    padding: 0;
    list-style: none;
  }
  .slots li,
  .winner {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .points {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .points label {
    min-width: 44px;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  textarea {
    font: inherit;
    min-height: 4rem;
  }
  select,
  button {
    min-height: 44px;
  }
  .big {
    font-size: 1.2rem;
    min-height: 56px;
  }
  .table-wrap {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    padding: 0.25rem;
    border-bottom: 1px solid var(--color-border);
  }
  .flagged {
    background: var(--color-surface);
    border-left: 4px solid var(--color-accent);
  }
  .judge-row {
    padding-block: var(--space-1);
    border-bottom: 1px solid var(--color-border);
    overflow-wrap: anywhere;
  }
</style>
