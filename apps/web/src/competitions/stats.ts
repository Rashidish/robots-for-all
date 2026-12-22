// Competitions CPT-6 (spec §4.5): shaping the organiser's statistics (competition_statistics,
// migration 0059). The database counts and hides small groups of people (null); this file only
// says what to show and how.

type Counts = Record<string, number | null>;

export interface CompetitionStatistics {
  min_group: number;
  format: string;
  cost_zar: number | null;
  participation: Counts;
  who: Record<'grade' | 'gender' | 'province' | 'quintile' | 'area', Counts>;
  activity: Counts;
  results: { times: Record<string, number> | null };
  judging: Counts;
  views: Counts & { by_day: { day: string; views: number }[] };
  outcomes: Counts;
}

type Group = 'participation' | 'activity' | 'judging' | 'views' | 'outcomes';

/** The headline numbers, in order (words: comp_stats_<group> and comp_stats_<item>). */
export const STAT_GROUPS: readonly { key: Group; items: readonly string[] }[] = [
  {
    key: 'participation',
    items: [
      'learners',
      'adults',
      'teams',
      'classes',
      'schools',
      'teachers',
      'first_time',
      'returning'
    ]
  },
  {
    key: 'activity',
    items: ['attempts', 'finished', 'runs', 'runs_finished', 'offline', 'first_entry_hours']
  },
  { key: 'judging', items: ['judges', 'scores', 'appeals', 'upheld', 'results_hours'] },
  { key: 'views', items: ['competition', 'leaderboard', 'results', 'signed_in', 'follow'] },
  { key: 'outcomes', items: ['certificates', 'learning_after'] }
];

/**
 * A number as shown: hidden groups (null from the database) as "fewer than 10", nothing yet as
 * "–".
 */
export function shown(v: unknown, minGroup: number, fewer: string): string {
  if (v === undefined) return '–';
  if (v === null) return `${fewer} ${minGroup}`;
  return typeof v === 'number' ? v.toLocaleString('en-ZA') : String(v);
}
