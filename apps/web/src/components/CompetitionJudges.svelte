<script lang="ts">
  // Competitions CPT-4 (spec CP-7, CP-8): for a real-robot event's organisers: choose judges from
  // their staff (and head judges), ask for a second judge per run (one judge is enough), open the judge app, and see every
  // judge's scores with the runs flagged for the head judge. The database checks every rule.
  import { onMount } from 'svelte';
  import { featureOn } from '../site';
  // Modules MOD-g4aa: the big screen is a sub-switch of competitions.
  const bigScreen = featureOn('big_screen') || __RFA_SHOW_DRAFTS__;
  import { AccountError, type AccountClient } from '../account/client';
  import { clock } from '../competitions/judging';
  import { ROLES } from '../competitions/training';

  interface Props {
    id: string;
    labels: Record<string, string>;
    client: AccountClient;
    /** A remote build challenge (SUB-4d) has no event day. */
    eventDays?: boolean;
  }
  let { id, labels, client, eventDays = true }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  interface Choice {
    user_id: string;
    display_name: string;
    judge: boolean;
    head: boolean;
  }
  interface ScoreRow {
    team: string;
    run: number;
    judge: string;
    head: boolean;
    time_ms: number | null;
    penalties: number;
    did_not_finish: boolean;
    points: number | null;
    flagged: boolean | null;
  }
  // Volunteer roles and training (CPT-4d part 2, CP-28).
  interface Volunteer {
    user_id: string;
    display_name: string;
    roles: string[];
    trained: string[];
  }
  let volunteers = $state<Volunteer[]>([]);
  let choices = $state<Choice[]>([]);
  let two = $state(false);
  // Event day (CPT-4b): check-in, inspection, schedule and the big screen.
  let eventDay = $state(false);
  let scores = $state<ScoreRow[] | null>(null);
  let busy = $state(false);
  let error = $state('');

  async function load() {
    choices = await client.rpc<Choice[]>('competition_judge_choices', { p_id: id });
    const v = await client.rpc<Volunteer[] | null>('competition_volunteers', { p_id: id });
    volunteers = Array.isArray(v) ? v : [];
    const [event] = await client.rpc<{ two_judges: boolean; event_day: boolean }[]>(
      'judge_competition',
      { p_id: id }
    );
    two = event?.two_judges ?? false;
    eventDay = event?.event_day ?? false;
  }
  async function run(work: () => Promise<void>) {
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
  const setJudge = (c: Choice, on: boolean, head: boolean) =>
    run(() =>
      client.rpc('set_competition_judge', { p_id: id, p_user: c.user_id, p_on: on, p_head: head })
    );
  const setRole = (v: Volunteer, role: string, on: boolean) =>
    run(() =>
      client.rpc('set_volunteer_roles', {
        p_id: id,
        p_user: v.user_id,
        p_roles: on ? [...v.roles, role] : v.roles.filter((r) => r !== role)
      })
    );
  const setTwo = (on: boolean) =>
    run(() => client.rpc('set_competition_two_judges', { p_id: id, p_on: on }));
  const showScores = () =>
    run(async () => {
      scores = await client.rpc<ScoreRow[]>('judge_scores_list', { p_id: id });
    });

  onMount(() => {
    load().catch(() => (error = t('comp_error')));
  });
</script>

<div class="judges">
  <h4>{t('comp_judges_title')}</h4>
  <p class="muted">{t('comp_judges_intro')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <ul role="list">
    {#each choices as c (c.user_id)}
      <li>
        <span>{c.display_name}</span>
        <label class="check">
          <input
            type="checkbox"
            checked={c.judge}
            disabled={busy}
            onchange={(e) => setJudge(c, e.currentTarget.checked, false)}
          />
          {t('comp_judges_judge')}
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={c.head}
            disabled={busy || !c.judge}
            onchange={(e) => setJudge(c, true, e.currentTarget.checked)}
          />
          {t('comp_judges_head')}
        </label>
      </li>
    {/each}
  </ul>
  {#if volunteers.length > 0}
    <h5>{t('comp_train_roles_title')}</h5>
    <p class="muted">{t('comp_train_roles_about')}</p>
    {#each volunteers as v (v.user_id)}
      <fieldset>
        <legend>{v.display_name}</legend>
        {#each ROLES as r (r)}
          <label class="check">
            <input
              type="checkbox"
              checked={v.roles.includes(r)}
              disabled={busy || (v.roles.length === 1 && v.roles.includes(r))}
              onchange={(e) => setRole(v, r, e.currentTarget.checked)}
            />
            {t(`comp_train_role_${r}`)}
            {#if v.roles.includes(r)}
              <small>
                ({v.trained.includes(r) ? t('comp_train_done') : t('comp_train_not_yet')})
              </small>
            {/if}
          </label>
        {/each}
      </fieldset>
    {/each}
  {/if}
  <label class="check">
    <input
      type="checkbox"
      checked={two}
      disabled={busy}
      onchange={(e) => setTwo(e.currentTarget.checked)}
    />
    {t('comp_judges_two')}
  </label>
  {#if eventDays}<label class="check">
      <input
        type="checkbox"
        checked={eventDay}
        disabled={busy}
        onchange={(e) =>
          run(() =>
            client.rpc('set_event_day', {
              p_id: id,
              p_on: e.currentTarget.checked,
              p_walk_ins: null,
              p_tables: null,
              p_cycle_seconds: null
            })
          )}
      />
      {t('comp_event_day_on')}
    </label>{/if}
  {#if eventDay}
    <p>
      <a href={`event/?c=${id}`}>{t('comp_event_link')}</a>
      {#if bigScreen}
        · <a href={`screen/?c=${id}`}>{t('comp_screen_link')}</a>
      {/if}
    </p>
  {/if}
  <p>
    <a href={`judge/?c=${id}`}>{t('comp_judge_open')}</a> ·
    <a href="pack/">{t('comp_pack_link')}</a>
  </p>
  <button type="button" disabled={busy} onclick={showScores}>{t('comp_scores_show')}</button>
  {#if scores}
    {#if scores.length === 0}
      <p class="muted">{t('comp_board_none')}</p>
    {:else}
      <ul role="list" class="scores">
        {#each scores as s, i (i)}
          <li>
            <strong>{s.team}</strong> · {t('comp_judge_run')}
            {s.run} · {s.judge}{#if s.head}
              ({t('comp_judges_head')}){/if}:
            {#if s.points !== null}{s.points} / 20
            {:else if s.did_not_finish}{t('comp_board_not_finished')}
            {:else}{clock((s.time_ms ?? 0) + s.penalties * 5000)}{/if}
            {#if s.flagged}· <strong>{t('comp_scores_flagged')}</strong>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .judges ul {
    padding: 0;
    list-style: none;
  }
  .judges li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  button {
    min-height: 44px;
  }
</style>
