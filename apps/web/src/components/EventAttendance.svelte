<script lang="ts">
  // Event builder EV-36, EV-38 (migration 0283): the organiser's live attendance from the event
  // passes (by team and staff role: on site now, arrived today, not yet; arrivals per hour; passes
  // used twice), refreshed every 30 seconds, and the switch that makes the pass unlock the day's
  // roles (judges, referees and inspectors work only while checked in; the check-in desk never
  // locks).
  import { onDestroy, onMount } from 'svelte';
  import { browserClient } from '../account/client';

  interface Group {
    group: string;
    passes: number;
    here: number;
    arrived: number;
    not_yet: number;
  }
  interface Attendance {
    groups: Group[];
    hours: { hour: number; n: number }[];
    flagged: number;
    unlock: boolean;
  }
  interface Props {
    id: string;
    labels: Record<string, string>;
  }
  let { id, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const client = browserClient();
  let a = $state<Attendance | null>(null);
  let error = $state('');
  let timer: ReturnType<typeof setInterval> | null = null;

  async function load() {
    try {
      a = await client.rpc<Attendance>('event_attendance', { p_id: id });
      error = '';
    } catch {
      error = t('comp_event_need_connection');
    }
  }
  async function setUnlock(on: boolean) {
    try {
      await client.rpc('set_passes_unlock', { p_id: id, p_on: on });
      await load();
    } catch {
      error = t('comp_event_need_connection');
    }
  }
  const groupName = (g: string) =>
    g === 'team'
      ? t('comp_attend_teams')
      : g === 'ticket'
        ? t('comp_attend_tickets')
        : t(`comp_pass_role_${g}`);

  onMount(() => {
    void load();
    timer = setInterval(() => void load(), 30_000);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
  });
</script>

<section aria-labelledby="attend-title" data-testid="attendance">
  <h3 id="attend-title">{t('comp_attend_title')}</h3>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if a}
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">{t('comp_attend_group')}</th>
            <th scope="col">{t('comp_attend_here')}</th>
            <th scope="col">{t('comp_attend_arrived')}</th>
            <th scope="col">{t('comp_attend_not_yet')}</th>
          </tr>
        </thead>
        <tbody>
          {#each a.groups as g (g.group)}
            <tr>
              <th scope="row">{groupName(g.group)}</th>
              <td>{g.here}</td>
              <td>{g.arrived} / {g.passes}</td>
              <td>{g.not_yet}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if a.hours.length}
      <p>
        {t('comp_attend_hours')}
        {a.hours.map((h) => `${String(h.hour).padStart(2, '0')}:00 ${h.n}`).join(' · ')}
      </p>
    {/if}
    {#if a.flagged}
      <p class="error" data-testid="attend-flagged">{t('comp_attend_flagged')}: {a.flagged}</p>
    {/if}
    <label class="check">
      <input
        type="checkbox"
        checked={a.unlock}
        onchange={(e) => setUnlock(e.currentTarget.checked)}
      />
      {t('comp_attend_unlock')}
    </label>
    <p class="muted">{t('comp_attend_unlock_about')}</p>
  {/if}
</section>

<style>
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
    padding: 0.25rem 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  input {
    min-height: 24px;
    min-width: 24px;
  }
</style>
