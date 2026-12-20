<script lang="ts">
  // Competitions CPT-4c (spec CP-22): match play on screen and on paper. The group tables (played,
  // won, drawn, lost, scored, conceded, points) and the knockout rounds with each match's score;
  // a team waiting for a moderator's check shows as "a team". Prints on A4.
  // Big screen CI v1.1 §2.2: on the big screen each knockout match is a card of two rows, the
  // winner in petrol, the champion's path in gold, and a Champions card after the final.
  import { iconSvg } from '../brand-icons';
  import {
    type Bracket,
    champion,
    groupTables,
    knockoutRounds,
    type Match,
    roundKey,
    scoreLine,
    winnerOf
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
  const champ = $derived(champion(bracket));
  const onPath = (m: Match) => champ !== null && winnerOf(m) === champ;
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
            {#if big}
              <ul class="cards">
                {#each r.matches as m (m.id)}
                  <li class="match" class:path={onPath(m)}>
                    {#each [{ side: 'a', n: m.a, has: m.has_a }, { side: 'b', n: m.b, has: m.has_b }] as row (row.side)}
                      {#if m.result !== 'bye' || row.n !== null}
                        <span
                          class="side"
                          class:win={m.result === row.side ||
                            (m.result === 'bye' && row.n !== null)}
                        >
                          {name(row.n, row.has)}
                          {#if m.result === 'bye'}<em>{t('comp_match_bye')}</em>{/if}
                        </span>
                      {/if}
                    {/each}
                    {#if m.result !== 'bye' && m.result !== null}<span class="score">
                        {scoreLine(m)}
                      </span>{/if}
                  </li>
                {/each}
              </ul>
            {:else}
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
            {/if}
          </div>
        {/each}
        {#if big && champ !== null}
          <div class="round">
            <h5>{t('comp_screen_champions')}</h5>
            <p class="champions" data-testid="screen-champions">
              <span class="trophy" aria-hidden="true">
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own icon files -->
                {@html iconSvg('compete')}
              </span>
              {champ}
            </p>
          </div>
        {/if}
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
  .big h4 {
    color: var(--color-screen-text);
  }
  .big h5 {
    color: var(--color-screen-accent);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .big th,
  .big td {
    border-bottom-color: var(--color-screen-edge);
  }
  .big .rounds {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    align-items: center;
  }
  .cards {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.6em;
  }
  /* Petrol connector lines into the next round, gold on the champion's path. */
  .match {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.2em 0.5em;
    padding: 0.4em 0.6em;
    background: var(--color-screen-card);
    border: 2px solid var(--color-screen-edge);
    border-right: 4px solid var(--color-brand);
    border-radius: 0.6em;
  }
  .match.path {
    border-right-color: var(--color-gold);
  }
  .side {
    grid-column: 1;
    padding: 0.1em 0.4em;
    border-radius: 0.4em;
    overflow-wrap: anywhere;
  }
  .side.win {
    background: var(--color-brand);
    color: var(--color-on-banner);
  }
  .path .side.win {
    background: var(--color-gold);
    color: var(--color-on-gold);
  }
  .match .score {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
  }
  .champions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3em;
    margin: 0;
    padding: 1em;
    border-radius: var(--radius-banner);
    background: var(--color-gold);
    color: var(--color-on-gold);
    font-size: 1.4em;
    font-weight: 800;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .trophy {
    display: inline-flex;
    width: 2.5em;
    height: 2.5em;
  }
  .trophy :global(svg) {
    width: 100%;
    height: 100%;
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
