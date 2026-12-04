<script lang="ts">
  // Competitions CPT-4d (spec CP-24, CP-27): judging for its organiser. Make judging panels (a
  // name and a room or table) and put judges on them; build the interview slots, which never
  // overlap a team's runs; choose awards beyond placings, each with the rubric criteria it's
  // judged on. Head judges choose the winners in the judge app. The database checks every rule.
  import { onMount } from 'svelte';
  import { AccountError, type AccountClient } from '../account/client';
  import {
    AWARD_CRITERIA,
    AWARD_KINDS,
    type AwardKind,
    awardLabel,
    CRITERIA,
    type Criterion,
    type Judging
  } from '../competitions/awards';
  import { venueTime } from '../competitions/eventday';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
  }
  let { id, labels, client }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  let judging = $state<Judging | null>(null);
  let panelName = $state('');
  let panelRoom = $state('');
  let start = $state('');
  let minutes = $state(10);
  let kind = $state<AwardKind>('teamwork');
  let ownName = $state('');
  let criteria = $state<Criterion[]>([...AWARD_CRITERIA.teamwork]);
  let busy = $state(false);
  let error = $state('');
  let note = $state('');
  const teamName = (team: string | null) =>
    judging?.teams.find((x) => x.id === team)?.name ?? t('comp_judging_no_winner');
  const panelOf = (panel: string) => judging?.panels.find((p) => p.id === panel);

  async function load() {
    const j = await client.rpc<Judging | null>('competition_judging', { p_id: id });
    judging = j && Array.isArray(j.panels) ? j : null;
    if (judging) minutes = judging.minutes;
  }
  async function run(work: () => Promise<unknown>) {
    busy = true;
    error = '';
    note = '';
    try {
      const done = await work();
      note = typeof done === 'string' ? done : '';
      await load();
    } catch (err) {
      error = err instanceof AccountError && err.message ? err.message : t('comp_error');
    } finally {
      busy = false;
    }
  }
  const addPanel = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      await client.rpc('save_judging_panel', {
        p_id: id,
        p_panel: null,
        p_name: panelName,
        p_room: panelRoom
      });
      panelName = '';
      panelRoom = '';
    });
  };
  const removePanel = (panel: string) =>
    run(() => client.rpc('remove_judging_panel', { p_panel: panel }));
  const setPanel = (user: string, panel: string) =>
    run(() => client.rpc('set_judge_panel', { p_id: id, p_user: user, p_panel: panel || null }));
  const build = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      const n = await client.rpc<number>('build_judging_sessions', {
        p_id: id,
        p_start: new Date(start).toISOString(),
        p_minutes: minutes
      });
      return `${t('comp_judging_built')} ${n}`;
    });
  };
  const addAward = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      await client.rpc('save_special_award', {
        p_id: id,
        p_kind: kind,
        p_name: kind === 'own' ? ownName : null,
        p_criteria: criteria
      });
      ownName = '';
    });
  };
  const removeAward = (award: string) =>
    run(() => client.rpc('remove_special_award', { p_award: award }));
  const pickKind = (k: AwardKind) => {
    kind = k;
    criteria = [...AWARD_CRITERIA[k]];
  };
  const toggle = (k: Criterion, on: boolean) =>
    (criteria = on ? [...criteria, k] : criteria.filter((x) => x !== k));

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

<div class="judging">
  <h4>{t('comp_judging_title')}</h4>
  <p class="muted">{t('comp_judging_about')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if note}<p role="status">{note}</p>{/if}
  {#if judging}
    <h5>{t('comp_judging_panels')}</h5>
    <ul role="list">
      {#each judging.panels as p (p.id)}
        <li>
          <strong>{p.name}</strong>{#if p.room}&nbsp;· {p.room}{/if}
          <button type="button" disabled={busy} onclick={() => removePanel(p.id)}>
            {t('comp_team_remove')}
          </button>
        </li>
      {/each}
    </ul>
    <form class="row" onsubmit={addPanel}>
      <label>
        {t('comp_judging_panel_name')}
        <input bind:value={panelName} maxlength="40" required />
      </label>
      <label>
        {t('comp_judging_room')}
        <input bind:value={panelRoom} maxlength="40" />
      </label>
      <button type="submit" disabled={busy}>{t('comp_judging_add_panel')}</button>
    </form>
    {#if judging.panels.length > 0 && judging.judges.length > 0}
      <h5>{t('comp_judging_who')}</h5>
      {#each judging.judges as j (j.user)}
        <label class="row">
          <span>{j.name}</span>
          <select
            value={j.panel ?? ''}
            disabled={busy}
            onchange={(e) => setPanel(j.user, e.currentTarget.value)}
          >
            <option value="">{t('comp_judging_no_panel')}</option>
            {#each judging.panels as p (p.id)}
              <option value={p.id}>{p.name}</option>
            {/each}
          </select>
        </label>
      {/each}
    {/if}
    {#if judging.panels.length > 0}
      <h5>{t('comp_judging_sessions')}</h5>
      <form class="row" onsubmit={build}>
        <label>
          {t('comp_judging_start')}
          <input type="datetime-local" bind:value={start} required />
        </label>
        <label>
          {t('comp_judging_minutes')}
          <input type="number" min="3" max="30" bind:value={minutes} />
        </label>
        <button type="submit" disabled={busy}>{t('comp_judging_build')}</button>
      </form>
      <p class="muted">{t('comp_judging_build_help')}</p>
      {#if judging.interviews.length > 0}
        <table>
          <thead>
            <tr>
              <th scope="col">{t('comp_judging_time')}</th>
              <th scope="col">{t('comp_judging_panel')}</th>
              <th scope="col">{t('comp_board_team')}</th>
            </tr>
          </thead>
          <tbody>
            {#each judging.interviews as i (`${i.panel}-${i.slot}`)}
              <tr>
                <td>{venueTime(i.starts_at)}</td>
                <td>
                  {panelOf(i.panel)?.name}{#if panelOf(i.panel)?.room}&nbsp;({panelOf(i.panel)
                      ?.room}){/if}
                </td>
                <td>{i.name}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <button type="button" onclick={() => window.print()}>{t('comp_judging_print')}</button>
      {/if}
    {/if}

    <h5>{t('comp_judging_awards')}</h5>
    <ul role="list">
      {#each judging.awards as a (a.id)}
        <li>
          <span>
            <strong>{awardLabel(t, a.kind, a.name)}</strong>
            ({a.criteria.map((c) => t(`comp_pack_short_${c}`)).join(', ')}):
            {teamName(a.team)}
          </span>
          {#if !judging.confirmed}
            <button type="button" disabled={busy} onclick={() => removeAward(a.id)}>
              {t('comp_team_remove')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if !judging.confirmed}
      <form onsubmit={addAward}>
        <label>
          {t('comp_judging_award')}
          <select value={kind} onchange={(e) => pickKind(e.currentTarget.value as AwardKind)}>
            {#each AWARD_KINDS as k (k)}
              <option value={k}>{t(`comp_award_${k}`)}</option>
            {/each}
          </select>
        </label>
        {#if kind === 'own'}
          <label>
            {t('comp_judging_award_name')}
            <input bind:value={ownName} minlength="3" maxlength="60" required />
          </label>
        {/if}
        <fieldset>
          <legend>{t('comp_judging_criteria')}</legend>
          {#each CRITERIA as c (c)}
            <label class="check">
              <input
                type="checkbox"
                checked={criteria.includes(c)}
                onchange={(e) => toggle(c, e.currentTarget.checked)}
              />
              {t(`comp_judge_${c}`)}
            </label>
          {/each}
        </fieldset>
        <button type="submit" disabled={busy || criteria.length === 0}>
          {t('comp_judging_add_award')}
        </button>
      </form>
      <p class="muted">{t('comp_judging_awards_help')}</p>
    {/if}
  {/if}
</div>

<style>
  .judging {
    margin-block: var(--space-2);
  }
  ul {
    padding: 0;
    list-style: none;
  }
  li,
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  label {
    display: grid;
    gap: 0.25rem;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input,
  select,
  button {
    min-height: 44px;
  }
  input[type='number'] {
    width: 5em;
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
</style>
