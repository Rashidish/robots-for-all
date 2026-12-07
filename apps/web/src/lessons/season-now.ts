// Which season the learner's home shows under "This season" (brand §5b): the one running today,
// else the next to start; none once every season is over. "New" marks its first 30 days.

export interface SeasonDates {
  from: string;
  to: string;
}

const DAY = 24 * 60 * 60 * 1000;
/** A date-only "2027-01-13" as that day in the phone's own time zone. */
const day = (d: string) => {
  const [y, mo, da] = d.split('-').map(Number);
  return new Date(y ?? 0, (mo ?? 1) - 1, da ?? 1).getTime();
};

export function pickSeason<S extends SeasonDates>(
  seasons: S[],
  today: Date
): { season: S; state: 'current' | 'upcoming'; isNew: boolean } | null {
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const current = seasons.find((s) => day(s.from) <= now && now <= day(s.to));
  if (current)
    return { season: current, state: 'current', isNew: now - day(current.from) < 30 * DAY };
  const next = seasons
    .filter((s) => day(s.from) > now)
    .sort((a, b) => day(a.from) - day(b.from))[0];
  return next ? { season: next, state: 'upcoming', isNew: false } : null;
}
