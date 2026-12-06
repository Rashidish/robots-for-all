<script lang="ts">
  // Event builder EV-15, EV-16: practice slots and the rounds' boards from the event's template,
  // worked out from the teams present and the competition's id, so every phone shows the same
  // plan and it can be shown again later (the draw is seeded). Absent teams' practice slots pass
  // to the next team. Printed with the page.
  import {
    emptyHistory,
    type Heat,
    pairRound,
    practiceSlots
  } from '../../../../packages/events/src/eventday';
  import { type EventDay, eventSeed } from '../competitions/eventday';

  interface Props {
    day: EventDay;
    labels: Record<string, string>;
  }
  let { day, labels }: Props = $props();
  const t = (key: string) => labels[key] ?? key;

  // Teams in a fixed order (by id) so the draw doesn't depend on how names sort on a phone.
  const playing = $derived(
    day.teams
      .filter((x) => x.checked_in !== 'absent' && x.inspection !== 'failed')
      .sort((a, b) => (a.id < b.id ? -1 : 1))
  );
  const name = (id: string | null) => day.teams.find((x) => x.id === id)?.name ?? '';
  const absent = $derived(
    new Set(day.teams.filter((x) => x.checked_in === 'absent').map((x) => x.id))
  );
  const slots = $derived(
    day.rules?.practice
      ? practiceSlots(
          day.teams.map((x) => x.id),
          absent,
          day.rules.practice
        )
      : []
  );
  const rounds = $derived.by((): Heat[][] => {
    const b = day.rules?.boards;
    if (!b) return [];
    const history = emptyHistory();
    const n = day.rules?.qualifying?.rounds ?? 3;
    return Array.from({ length: n }, (_, i) =>
      pairRound(
        playing.map((x) => x.id),
        b,
        eventSeed(day.id),
        i + 1,
        history
      )
    );
  });
  const clock = (minutes: number) =>
    `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
</script>

{#if slots.length > 0}
  <section class="plan">
    <h3>{t('comp_plan_practice')}</h3>
    <p class="muted">{t('comp_plan_practice_about')}</p>
    <table>
      <thead>
        <tr>
          <th scope="col">{t('comp_plan_starts')}</th>
          <th scope="col">{t('comp_plan_board')}</th>
          <th scope="col">{t('comp_sheet_team')}</th>
        </tr>
      </thead>
      <tbody>
        {#each slots as s, i (i)}
          <tr>
            <td>+{clock(s.start)}</td>
            <td>{s.board}</td>
            <td>{name(s.team)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{/if}

{#if rounds.length > 0}
  <section class="plan">
    <h3>{t('comp_plan_rounds')}</h3>
    <p class="muted">
      {day.rules?.boards?.per_board === 2 ? t('comp_plan_paired') : t('comp_plan_single')}
    </p>
    {#each rounds as heats, r (r)}
      <h4>{t('comp_sheet_round')} {r + 1}</h4>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('comp_plan_wave')}</th>
            <th scope="col">{t('comp_plan_board')}</th>
            <th scope="col">{t('comp_plan_teams')}</th>
          </tr>
        </thead>
        <tbody>
          {#each heats as h, i (i)}
            <tr>
              <td>{h.wave}</td>
              <td>{h.board}</td>
              <td>{name(h.a)}{h.b ? ` · ${name(h.b)}` : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/each}
  </section>
{/if}

<style>
  table {
    width: 100%;
    border-collapse: collapse;
    margin-block: var(--space-2);
  }
  th,
  td {
    border: 1px solid var(--color-border);
    padding: 0.35rem;
    text-align: start;
  }
</style>
