// The season ticket on top of Compete (all pages revamp APR-16): the season on now, else the next
// one to start; none once every season has ended. Seasons are content/seasons/<id>.json (M4 FR-20).

export interface SeasonFacts {
  id: string;
  number: number;
  from: string;
  to: string;
}

/** The season on `today` (ISO date), else the soonest upcoming one, else null. */
export function pickSeason(seasons: readonly SeasonFacts[], today: string): SeasonFacts | null {
  const live = seasons
    .filter((s) => s.to >= today)
    .sort((a, b) => a.from.localeCompare(b.from) || a.number - b.number);
  return live.find((s) => s.from <= today) ?? live[0] ?? null;
}

const files = import.meta.glob<unknown>('../../../../content/seasons/*.json', {
  eager: true,
  import: 'default'
});

export function seasonTicket(today: string): SeasonFacts | null {
  const seasons = Object.values(files)
    .map((raw) => raw as Partial<SeasonFacts>)
    .filter(
      (s): s is SeasonFacts =>
        typeof s.id === 'string' &&
        typeof s.number === 'number' &&
        typeof s.from === 'string' &&
        typeof s.to === 'string'
    );
  return pickSeason(seasons, today);
}
