<script lang="ts">
  // Competitions CPT-4c (spec CP-22): match play on screen and on paper. The group tables (played,
  // won, drawn, lost, scored, conceded, points) and the knockout rounds with each match's score;
  // a team waiting for a moderator's check shows as "a team". Prints on A4.
  import {
    type Bracket,
    groupTables,
    knockoutRounds,
    roundKey,
    scoreLine
  } from '../competitions/bracket';

  interface Props {
    bracket: Bracket;
    labels: Record<string, string>;
    /** Big screen: larger, fewer columns. */
    big?: boolean;
  }
  let { bracket, labels, big = false }: Props = $props();
  const t = (key: string) => labels[key] ?? key;
  const name = (n: string | null, has: boolean) =>
    has ? (n ?? t('comp_board_team')) : t('comp_match_tbc');
  const roundName = (round: number, rounds: number) => {
    const r = roundKey(round, rounds);
    return r.n ? `${t(r.key)} ${r.n}` : t(r.key);
  };
  const tables = $derived(groupTables(bracket));
  const rounds = $derived(knockoutRounds(bracket));
  const third = $derived(bracket.matches.find((m) => m.stage === 'third'));
  const groupMatches = (g: number) =>
    bracket.matches.filter((m) => m.stage === 'group' && m.group === g);
</script>

<div class="bracket" class:big>
  {#each tables as g (g.group)}
    <section class="group" aria-label={`${t('comp_match_group')} ${g.group}`}>
      <h4>{t('comp_match_group')} {g.group}</h4>
      <table>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{t('comp_board_team')}</th>
            <th scope="col" title={t('comp_match_played')}>{t('comp_match_p')}</th>
            <th scope="col" title={t('comp_match_won')}>{t('comp_match_w')}</th>
            <th scope="col" title={t('comp_match_drawn')}>{t('comp_match_d')}</th>
            <th scope="col" title={t('comp_match_lost')}>{t('comp_match_l')}</th>
            {#if !big}
              <th scope="col" title={t('comp_match_scored')}>{t('comp_match_f')}</th>
              <th scope="col" title={t('comp_match_conceded')}>{t('comp_match_a')}</th>
            {/if}
            <th scope="col" title={t('comp_match_points')}>{t('comp_match_pts')}</th>
          </tr>
        </thead>
        <tbody>
          {#each g.rows as r (`${r.place}-${r.team}`)}
            <tr>
              <td>{r.place}</td>
              <th scope="row">{r.team ?? t('comp_board_team')}</th>
              <td>{r.played}</td>
              <td>{r.won}</td>
              <td>{r.drawn}</td>
              <td>{r.lost}</td>
              {#if !big}
                <td>{r.scored}</td>
                <td>{r.conceded}</td>
              {/if}
              <td><strong>{r.points}</strong></td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if !big}
        <ul class="matches">
          {#each groupMatches(g.group) as m (m.id)}
            <li>
              {name(m.a, m.has_a)} <span class="score">{scoreLine(m)}</span>
              {name(m.b, m.has_b)}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
  {#if rounds.length > 0}
    <section class="knockout" aria-label={t('comp_match_knockout')}>
      <h4>{t('comp_match_knockout')}</h4>
      <div class="rounds">
        {#each rounds as r (r.round)}
          <div class="round">
            <h5>{roundName(r.round, rounds.length)}</h5>
            <ul class="matches">
              {#each r.matches as m (m.id)}
                <li class:done={m.result !== null}>
                  {#if m.result === 'bye'}
                    {name(m.a ?? m.b, true)} <em>{t('comp_match_bye')}</em>
                  {:else}
                    <span class:win={m.result === 'a'}>{name(m.a, m.has_a)}</span>
                    <span class="score">{scoreLine(m)}</span>
                    <span class:win={m.result === 'b'}>{name(m.b, m.has_b)}</span>
                  {/if}
                </li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
      {#if third}
        <h5>{t('comp_match_third')}</h5>
        <p>
          <span class:win={third.result === 'a'}>{name(third.a, third.has_a)}</span>
          <span class="score">{scoreLine(third)}</span>
          <span class:win={third.result === 'b'}>{name(third.b, third.has_b)}</span>
        </p>
      {/if}
    </section>
  {/if}
  {#if tables.length === 0 && rounds.length === 0}
    <p class="muted">{t('comp_match_no_draw')}</p>
  {/if}
</div>

<style>
  .bracket h4,
  .bracket h5 {
    margin-block: var(--space-2) var(--space-1);
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.15em 0.3em;
    border-bottom: 1px solid var(--color-border);
    text-align: center;
  }
  tbody th {
    text-align: left;
    font-weight: normal;
    overflow-wrap: anywhere;
  }
  .matches {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .matches li {
    padding-block: 0.2em;
    border-bottom: 1px dashed var(--color-border);
    overflow-wrap: anywhere;
  }
  .score {
    font-weight: 700;
    white-space: nowrap;
    padding-inline: 0.3em;
  }
  .win {
    font-weight: 700;
  }
  .rounds {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-2);
  }
  .big table {
    font-size: 1em;
  }
  @media print {
    .bracket {
      font-size: 11pt;
    }
    .group,
    .round {
      break-inside: avoid;
    }
  }
</style>
